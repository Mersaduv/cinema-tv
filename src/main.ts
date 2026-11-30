import "./style.css";
import { mountApp } from "./app";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) {
  throw new Error("#app missing");
}

void mountApp(app);
