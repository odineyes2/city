// City 서버 계정(nightshift 회원 DB 공유)·계정별 저장 API. 쓰기 요청엔 X-City-Request 머리글을 붙인다.
import type { GameState } from "./model";
import { deserialize, serialize } from "./save";

export interface CityUser {
  id: number;
  username: string;
}
const WRITE = { "Content-Type": "application/json", "X-City-Request": "1" };

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { credentials: "same-origin", ...init });
  } catch {
    throw new Error("서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `요청이 실패했습니다(${response.status}).`);
  return data as T;
}

export const me = () => call<{ user: CityUser | null }>("/api/auth/me").then((d) => d.user);
export const login = (username: string, password: string) =>
  call<{ user: CityUser }>("/api/auth/login", {
    method: "POST",
    headers: WRITE,
    body: JSON.stringify({ username, password }),
  }).then((d) => d.user);
export const register = (username: string, email: string, password: string) =>
  call<{ message: string }>("/api/auth/register", {
    method: "POST",
    headers: WRITE,
    body: JSON.stringify({ username, email, password }),
  }).then((d) => d.message);
export const logout = () => call("/api/auth/logout", { method: "POST", headers: WRITE });

/** 서버에 있는 저장 원문(없으면 null) */
export const fetchSave = () => call<{ save: string | null }>("/api/save").then((d) => d.save);
/** 저장. keepalive는 창을 닫을 때(pagehide) 쓴다. */
export const putSave = (state: GameState, keepalive = false) =>
  call("/api/save", {
    method: "PUT",
    headers: WRITE,
    body: serialize(state),
    keepalive,
  });
export const deleteSave = () => call("/api/save", { method: "DELETE", headers: WRITE });
/** 서버 저장을 열어 부재 시간만큼 진행한 게임 */
export const openSave = (raw: string) => deserialize(raw);

/** 예전 브라우저 저장(10명 시작 게임)을 지운다. 사용자 결정: 기존 기록은 삭제해도 됨. */
export function clearLegacySaves(storage: Storage = localStorage) {
  try {
    for (const key of Object.keys(storage))
      if (/^ashen-city-(auto|save|resume|v1-backup)/.test(key)) storage.removeItem(key);
  } catch {
    // 저장 공간에 접근할 수 없으면 그냥 둔다
  }
}
