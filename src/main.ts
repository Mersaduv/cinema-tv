import "./style.css";
import { mountApp } from "./app";
import { startTvUiScaleWatcher } from "./lib/uiScale";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) {
  throw new Error("#app missing");
}

startTvUiScaleWatcher();
void mountApp(app);
