// ASHEN CITY 서비스 워커: 앱 설치(PWA)용. 게임은 서버 저장을 쓰므로 화면·번들을 캐시하지 않는다.
// 페이지 이동이 네트워크 오류로 실패할 때만 미리 받아 둔 오프라인 안내를 보여 준다.
const CACHE = "ashen-city-offline-v1";
const OFFLINE = "/offline.html";
const PRECACHE = [OFFLINE, "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE)));
    return;
  }
  if (PRECACHE.includes(new URL(request.url).pathname))
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
});
