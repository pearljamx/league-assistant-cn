import { createApp } from "vue";
import App from "./App.vue";
import CompanionApp from "./CompanionApp.vue";
import OverlayApp from "./OverlayApp.vue";
import "./style.css";
if (location.hash === "#overlay")
  document.documentElement.dataset.appearance = "overlay";
createApp(
  ["#champion-picker", "#champion-info"].includes(location.hash)
    ? CompanionApp
    : location.hash === "#overlay"
      ? OverlayApp
      : App,
).mount("#app");
