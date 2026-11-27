import React from "react";
import { createRoot } from "react-dom/client";
import StartRoot from "./start/StartRoot";
import "./style.css";
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <StartRoot />
  </React.StrictMode>,
);
