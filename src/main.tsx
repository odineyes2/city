/// <reference types="vite/client" />
import React from "react";
import { createRoot } from "react-dom/client";
import StartRoot from "./start/StartRoot";
import "./style.css";
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <StartRoot />
  </React.StrictMode>,
);
// 앱 설치(PWA): 배포 빌드에서만 서비스 워커를 등록한다. 실패해도 게임은 그대로 돈다.
if (import.meta.env.PROD && "serviceWorker" in navigator)
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
