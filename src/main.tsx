import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { trackViewport } from "./lib/viewport";
import "./styles/index.css";

// iPadOS reports a desktop ("Macintosh") user agent; multitouch is the tell.
const touchMac = navigator.maxTouchPoints > 1 && /Mac|iPad/.test(navigator.userAgent);
if (touchMac || /iPhone|iPad|iPod/.test(navigator.userAgent)) document.documentElement.classList.add("ios");
// The app never zooms as a whole.
document.addEventListener("gesturestart", (e) => e.preventDefault());
trackViewport();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
