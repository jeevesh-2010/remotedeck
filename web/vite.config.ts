import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import crypto from "node:crypto";

const APP_VERSION = "2.0.0";
const UI_BUILD_ID = `${APP_VERSION}-${crypto.randomBytes(4).toString("hex")}`;

function injectBuildMeta() {
  return {
    name: "remotedeck-build-meta",
    transformIndexHtml(html: string) {
      return html.replace(
        "</head>",
        `    <meta name="remotedeck-build" content="${UI_BUILD_ID}" />\n  </head>`
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), injectBuildMeta()],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __UI_BUILD_ID__: JSON.stringify(UI_BUILD_ID),
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8765",
      "/ws": {
        target: "ws://127.0.0.1:8765",
        ws: true,
      },
    },
  },
});
