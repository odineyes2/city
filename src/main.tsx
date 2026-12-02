/// <reference types="vite/client" />
import React, { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import StartRoot from "./start/StartRoot";
import "./style.css";
// 실험 화면(?lab=portrait): 게임과 분리, 이 주소로 열 때만 따로 불러온다
const PortraitLab = lazy(() => import("./lab/PortraitLab"));
const lab = new URLSearchParams(location.search).get("lab");
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {lab === "portrait" ? (
      <Suspense fallback={null}>
        <PortraitLab />
      </Suspense>
    ) : (
      <StartRoot />
    )}
  </React.StrictMode>,
);
// 앱 설치(PWA): 배포 빌드에서만 서비스 워커를 등록한다. 실패해도 게임은 그대로 돈다.
if (import.meta.env.PROD && "serviceWorker" in navigator)
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
