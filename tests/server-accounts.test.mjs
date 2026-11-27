// 계정(nightshift 회원 DB 공유)·계정별 저장: 가짜 nightshift로 로그인·세션·저장·보안 경계를 확인한다.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer } from "node:http";
import { createAppServer } from "../server.mjs";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

let fake, fakeUrl, server, base, root, data;
const loggedOut = [];
const forwarded = [];
beforeAll(async () => {
  // 가짜 nightshift: haneul/pw는 승인된 회원(id 7), waiting/pw는 승인 대기
  fake = createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    const json = body ? JSON.parse(body) : {};
    forwarded.push(req.headers["x-forwarded-for"]);
    res.setHeader("Content-Type", "application/json");
    // 실제 nightshift처럼 쓰기 요청엔 X-Requested-With: nightshift가 있어야 한다
    if (req.headers["x-requested-with"] !== "nightshift") {
      res.statusCode = 403;
      return res.end(JSON.stringify({ detail: "요청이 올바르지 않아요(화면을 새로고침해 주세요)." }));
    }
    if (req.url === "/api/auth/login") {
      if (json.username === "haneul" && json.password === "pw") {
        res.setHeader("Set-Cookie", "ns_session=NSTOKEN; Path=/; HttpOnly");
        return res.end(JSON.stringify({ user: { id: 7, username: "haneul", role: "member", status: "active" } }));
      }
      if (json.username === "waiting") {
        res.statusCode = 403;
        return res.end(JSON.stringify({ detail: "관리자 승인을 기다리는 중이에요. 승인되면 로그인할 수 있어요." }));
      }
      res.statusCode = 401;
      return res.end(JSON.stringify({ detail: "아이디 또는 비밀번호가 올바르지 않아요." }));
    }
    if (req.url === "/api/auth/logout") {
      loggedOut.push(req.headers.cookie);
      return res.end(JSON.stringify({ ok: true }));
    }
    if (req.url === "/api/auth/register") {
      res.statusCode = 201;
      return res.end(JSON.stringify({ message: "가입 신청이 접수됐어요." }));
    }
    res.statusCode = 404;
    res.end("{}");
  });
  await new Promise((r) => fake.listen(0, "127.0.0.1", r));
  fakeUrl = `http://127.0.0.1:${fake.address().port}`;
  root = await mkdtemp(join(tmpdir(), "city-accounts-"));
  data = join(root, "data");
  await mkdir(join(root, "dist", "assets"), { recursive: true });
  await writeFile(join(root, "dist", "index.html"), '<script src="/assets/a.js"></script>');
  await writeFile(join(root, "dist", "assets", "a.js"), "1");
  server = createAppServer(join(root, "dist"), { dataDir: data, nightshiftUrl: fakeUrl });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await new Promise((r) => fake.close(r));
  if (!root.startsWith(join(tmpdir(), "city-accounts-"))) throw new Error("Unexpected cleanup directory");
  await rm(root, { recursive: true });
});
const post = (path, body, cookie, extra = {}) =>
  fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-City-Request": "1", ...(cookie ? { Cookie: cookie } : {}), ...extra },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const login = async () => {
  const r = await post("/api/auth/login", { username: "haneul", password: "pw" }, null, { "CF-Connecting-IP": "203.0.113.9" });
  return { r, cookie: r.headers.get("set-cookie").split(";")[0] };
};

describe("City 계정(nightshift 회원 DB 공유)", () => {
  it("nightshift 회원으로 로그인하면 City 전용 세션만 받고, nightshift 세션은 바로 지운다", async () => {
    expect((await (await fetch(base + "/api/auth/me")).json()).user).toBeNull();
    const { r, cookie } = await login();
    expect(r.status).toBe(200);
    expect((await r.json()).user).toEqual({ id: 7, username: "haneul" });
    const set = r.headers.get("set-cookie");
    expect(set).toMatch(/^city_session=/);
    expect(set).toContain("HttpOnly");
    expect(set).not.toContain("ns_session");
    expect(set).not.toMatch(/Domain=/i); // 이 사이트 전용
    await new Promise((x) => setTimeout(x, 50));
    expect(loggedOut).toContain("ns_session=NSTOKEN");
    expect(forwarded).toContain("203.0.113.9"); // 사람마다 로그인 시도 제한이 따로 걸리도록
    expect((await (await fetch(base + "/api/auth/me", { headers: { Cookie: cookie } })).json()).user.username).toBe("haneul");
  });

  it("틀린 비밀번호·승인 대기는 nightshift의 메시지를 그대로 전한다", async () => {
    const bad = await post("/api/auth/login", { username: "haneul", password: "x" });
    expect(bad.status).toBe(401);
    expect((await bad.json()).error).toContain("올바르지 않아요");
    const wait = await post("/api/auth/login", { username: "waiting", password: "pw" });
    expect(wait.status).toBe(403);
    expect((await wait.json()).error).toContain("승인");
    const reg = await post("/api/auth/register", { username: "new", email: "a@b.c", password: "pw" });
    expect(reg.status).toBe(201);
  });

  it("저장은 계정마다 따로 두고, 로그인 없이는 읽고 쓸 수 없다", async () => {
    const { cookie } = await login();
    expect((await fetch(base + "/api/save")).status).toBe(401);
    expect((await (await fetch(base + "/api/save", { headers: { Cookie: cookie } })).json()).save).toBeNull();
    const save = JSON.stringify({ version: 2, campaignId: "c1" });
    expect((await post("/api/save", save, cookie)).status).toBe(200);
    expect(await readFile(join(data, "saves", "7.json"), "utf8")).toBe(save);
    expect((await (await fetch(base + "/api/save", { headers: { Cookie: cookie } })).json()).save).toBe(save);
    expect((await post("/api/save", "not json", cookie)).status).toBe(400);
    expect((await post("/api/save", JSON.stringify({ version: 1 }), cookie)).status).toBe(400);
  });

  it("다른 사이트가 보낸 쓰기 요청은 막는다", async () => {
    const { cookie } = await login();
    const forged = await fetch(base + "/api/save", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ version: 2 }),
    });
    expect(forged.status).toBe(403);
    const otherSite = await post("/api/save", JSON.stringify({ version: 2 }), cookie, { Origin: "https://evil.example" });
    expect(otherSite.status).toBe(403);
  });

  it("로그아웃하면 세션이 사라지고, 서버를 다시 켜도 세션은 유지된다", async () => {
    const { cookie } = await login();
    const again = createAppServer(join(root, "dist"), { dataDir: data, nightshiftUrl: fakeUrl });
    await new Promise((r) => again.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${again.address().port}`;
    expect((await (await fetch(url + "/api/auth/me", { headers: { Cookie: cookie } })).json()).user.id).toBe(7);
    await new Promise((r) => again.close(r));
    const out = await post("/api/auth/logout", {}, cookie);
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await (await fetch(base + "/api/auth/me", { headers: { Cookie: cookie } })).json()).user).toBeNull();
  });
});
