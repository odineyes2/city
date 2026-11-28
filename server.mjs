// 빌드된 게임을 제공하는 운영 HTTP 서버: 정적 파일, 상태 확인, 계정(nightshift 회원 DB 공유), 계정별 저장.
// 로그인은 nightshift /api/auth/login에 아이디·비밀번호를 그대로 넘겨 확인만 하고(그때 생긴 nightshift 세션은
// 바로 지운다), City 전용 세션 쿠키를 따로 준다 — nightshift·charchat에 로그인돼 있어도 City는 자동 로그인하지 않는다.
// 저장은 계정마다 data/saves/<회원 id>.json 한 파일이다(DB 없이 JSON 파일).
import { createServer } from "node:http";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const project = fileURLToPath(new URL(".", import.meta.url));
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};
const COOKIE = "city_session",
  SESSION_DAYS = 30,
  SAVE_LIMIT = 2_500_000,
  BODY_LIMIT = 2_600_000;
const hash = (token) => createHash("sha256").update(token).digest("hex");

export function createAppServer(
  root = resolve(project, "dist"),
  options = {},
) {
  const directory = resolve(root),
    dataDir = resolve(options.dataDir ?? process.env.CITY_DATA_DIR ?? resolve(project, "data")),
    nightshift = (options.nightshiftUrl ?? process.env.NIGHTSHIFT_INTERNAL_URL ?? "http://127.0.0.1:8000").replace(/\/+$/, ""),
    sessionsFile = resolve(dataDir, "sessions.json"),
    savesDir = resolve(dataDir, "saves");
  /** 세션: 토큰 해시 → { userId, username, expires } (재시작해도 로그인이 유지되도록 파일에 둔다) */
  let sessions = null;
  async function loadSessions() {
    if (sessions) return sessions;
    try {
      sessions = JSON.parse(await readFile(sessionsFile, "utf8"));
    } catch {
      sessions = {};
    }
    return sessions;
  }
  async function writeAtomic(file, text) {
    await mkdir(resolve(file, ".."), { recursive: true });
    const temp = `${file}.${randomBytes(4).toString("hex")}.tmp`;
    await writeFile(temp, text, "utf8");
    await rename(temp, file);
  }
  async function saveSessions() {
    const now = Date.now();
    for (const [k, v] of Object.entries(sessions)) if (v.expires < now) delete sessions[k];
    await writeAtomic(sessionsFile, JSON.stringify(sessions));
  }
  const cookies = (req) =>
    Object.fromEntries(
      (req.headers.cookie ?? "")
        .split(";")
        .map((c) => c.trim().split("="))
        .filter(([k, v]) => k && v)
        .map(([k, ...v]) => [k, decodeURIComponent(v.join("="))]),
    );
  async function currentUser(req) {
    const token = cookies(req)[COOKIE];
    if (!token) return null;
    const all = await loadSessions(),
      s = all[hash(token)];
    if (!s || s.expires < Date.now()) return null;
    return { id: s.userId, username: s.username };
  }
  const secure = (req) =>
    req.headers["x-forwarded-proto"] === "https" || req.headers["cf-visitor"]?.includes("https");
  const sessionCookie = (req, token, maxAge) =>
    `${COOKIE}=${token ? encodeURIComponent(token) : ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure(req) ? "; Secure" : ""}`;
  const clientIp = (req) =>
    req.headers["cf-connecting-ip"] ||
    String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim() ||
    req.socket.remoteAddress ||
    "";
  /** 같은 사이트에서 온 쓰기 요청만 받는다(다른 사이트가 몰래 보내는 요청 차단) */
  function sameOrigin(req) {
    if (req.headers["x-city-request"] !== "1") return false;
    const origin = req.headers.origin;
    if (!origin) return true;
    try {
      return new URL(origin).host === req.headers.host;
    } catch {
      return false;
    }
  }
  async function readBody(req) {
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > BODY_LIMIT) throw Object.assign(new Error("too large"), { status: 413 });
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString("utf8");
  }
  async function jsonBody(req) {
    try {
      const value = JSON.parse(await readBody(req));
      return value && typeof value === "object" ? value : {};
    } catch (e) {
      if (e.status) throw e;
      throw Object.assign(new Error("bad json"), { status: 400 });
    }
  }
  /** nightshift에 그대로 물어본다. 오류 메시지(승인 대기·정지·비밀번호 틀림)도 그대로 전한다. */
  async function askNightshift(path, body, req) {
    const response = await fetch(`${nightshift}${path}`, {
      method: "POST",
      // nightshift는 쓰기 요청에 X-Requested-With: nightshift 머리글을 요구한다
      headers: { "Content-Type": "application/json", "X-Requested-With": "nightshift", "X-Forwarded-For": clientIp(req) },
      body: JSON.stringify(body),
    });
    let data = {};
    try {
      data = await response.json();
    } catch {}
    return { response, data };
  }
  const saveFile = (userId) => resolve(savesDir, `${String(userId).replace(/[^0-9a-zA-Z_-]/g, "")}.json`);

  async function api(req, res, pathname) {
    const send = (status, body, headers = {}) => {
      res.writeHead(status, { "Content-Type": types[".json"], "Cache-Control": "no-store", ...headers });
      res.end(JSON.stringify(body));
    };
    const fail = (status, message) => send(status, { error: message });
    if (pathname === "/api/auth/me" && req.method === "GET")
      return send(200, { user: await currentUser(req) });
    if (req.method !== "GET" && !sameOrigin(req)) return fail(403, "요청을 확인할 수 없습니다.");
    if (pathname === "/api/auth/login" && req.method === "POST") {
      const { username, password } = await jsonBody(req);
      let result;
      try {
        result = await askNightshift("/api/auth/login", { username, password }, req);
      } catch {
        return fail(502, "계정 서버(nightshift)에 연결하지 못했습니다. 잠시 뒤 다시 시도하세요.");
      }
      const { response, data } = result;
      if (!response.ok || !data.user) return fail(response.status || 401, data.detail || "로그인하지 못했습니다.");
      // nightshift 쪽 세션은 확인용이었으니 바로 지운다(City 로그인이 다른 사이트 로그인이 되지 않게).
      const nsCookie = (response.headers.get("set-cookie") ?? "").match(/ns_session=([^;]+)/)?.[1];
      if (nsCookie)
        fetch(`${nightshift}/api/auth/logout`, { method: "POST", headers: { Cookie: `ns_session=${nsCookie}`, "X-Requested-With": "nightshift" } }).catch(() => {});
      const token = randomBytes(32).toString("base64url"),
        all = await loadSessions();
      all[hash(token)] = { userId: data.user.id, username: data.user.username, expires: Date.now() + SESSION_DAYS * 86400_000 };
      await saveSessions();
      return send(200, { user: { id: data.user.id, username: data.user.username } }, {
        "Set-Cookie": sessionCookie(req, token, SESSION_DAYS * 86400),
      });
    }
    if (pathname === "/api/auth/register" && req.method === "POST") {
      const { username, email, password } = await jsonBody(req);
      try {
        const { response, data } = await askNightshift("/api/auth/register", { username, email, password }, req);
        if (!response.ok) return fail(response.status, data.detail || "가입 신청을 보내지 못했습니다.");
        return send(201, { message: data.message || "가입 신청이 접수됐어요. 관리자가 승인하면 로그인할 수 있어요." });
      } catch {
        return fail(502, "계정 서버(nightshift)에 연결하지 못했습니다.");
      }
    }
    if (pathname === "/api/auth/logout" && req.method === "POST") {
      const token = cookies(req)[COOKIE];
      if (token) {
        const all = await loadSessions();
        delete all[hash(token)];
        await saveSessions();
      }
      return send(200, { ok: true }, { "Set-Cookie": sessionCookie(req, "", 0) });
    }
    if (pathname === "/api/save") {
      const user = await currentUser(req);
      if (!user) return fail(401, "로그인이 필요합니다.");
      const file = saveFile(user.id);
      if (req.method === "GET") {
        try {
          return send(200, { save: await readFile(file, "utf8") });
        } catch {
          return send(200, { save: null });
        }
      }
      if (req.method === "PUT" || req.method === "POST") {
        const text = await readBody(req);
        if (text.length > SAVE_LIMIT) return fail(413, "저장이 너무 큽니다.");
        try {
          const parsed = JSON.parse(text);
          if (!parsed || typeof parsed !== "object" || parsed.version !== 2) throw new Error();
        } catch {
          return fail(400, "저장 형식이 올바르지 않습니다.");
        }
        await writeAtomic(file, text);
        return send(200, { ok: true });
      }
      if (req.method === "DELETE") {
        await unlink(file).catch(() => {});
        return send(200, { ok: true });
      }
    }
    return fail(404, "Not found");
  }

  return createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    const respond = (
      status,
      body,
      contentType = "text/plain; charset=utf-8",
      cache = "no-store",
    ) => {
      res.writeHead(status, {
        "Content-Type": contentType,
        "Cache-Control": cache,
      });
      res.end(req.method === "HEAD" ? undefined : body);
    };
    let pathname = "";
    try {
      pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      if (pathname.startsWith("/api/") && pathname !== "/api/health") {
        await api(req, res, pathname);
        return;
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { Allow: "GET, HEAD" });
        res.end();
        return;
      }
      if (pathname === "/api/health") {
        // HTML만 있는 더미 health가 아니라 빌드 진입점과 실제 번들 존재를 확인한다.
        const html = await readFile(resolve(directory, "index.html"), "utf8");
        const assets = [
          ...html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g),
        ].map((match) => match[1]);
        if (!assets.length) throw new Error("Missing game assets");
        await Promise.all(
          assets.map((asset) => stat(resolve(directory, `.${asset}`))),
        );
        respond(
          200,
          JSON.stringify({
            ok: true,
            app: "city",
            version: "0.3.3",
            assets: assets.length,
          }),
          types[".json"],
        );
        return;
      }
      const relative = pathname === "/" ? "index.html" : pathname.slice(1);
      const file = resolve(directory, relative);
      if (
        !file.startsWith(directory + sep) ||
        relative.split(/[\\/]/).some((part) => part.startsWith("."))
      ) {
        respond(404, "Not found");
        return;
      }
      const body = await readFile(file);
      respond(
        200,
        body,
        types[extname(file)] || "application/octet-stream",
        pathname.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : "no-cache",
      );
    } catch (error) {
      if (pathname.startsWith("/api/") && pathname !== "/api/health") {
        if (!res.headersSent) {
          res.writeHead(error.status ?? 500, { "Content-Type": types[".json"] });
          res.end(JSON.stringify({ error: error.status === 413 ? "요청이 너무 큽니다." : error.status === 400 ? "요청 형식이 올바르지 않습니다." : "서버 오류" }));
        }
        return;
      }
      if (error instanceof URIError) respond(400, "Bad request");
      else if (req.url?.split("?")[0] === "/api/health")
        respond(
          503,
          JSON.stringify({
            ok: false,
            app: "city",
            error: "Game build is not ready",
          }),
          types[".json"],
        );
      else respond(404, "Not found");
    }
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const port = Number(process.env.PORT || 8402);
  const host = "127.0.0.1";
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid PORT");
  const server = createAppServer();
  server.listen(port, host, () =>
    console.log(`ASHEN CITY production: http://${host}:${port}`),
  );
  const close = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on("SIGINT", close);
  process.on("SIGTERM", close);
}
