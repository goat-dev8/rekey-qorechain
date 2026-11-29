import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// Since 28 November 2026 the public testnet endpoints send
// `Access-Control-Allow-Origin: *`, so the browser reads the chain directly
// (VITE_QORE_REST_URL points at https://api-testnet.qore.host). The dev (and
// preview) server still proxies /lcd/* to QORE_REST_PROXY_TARGET as a fallback
// for endpoints that do not allow the origin.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const target = env.QORE_REST_PROXY_TARGET || "http://localhost:1317";
  const proxy = {
    "/lcd": { target, changeOrigin: true, rewrite: (p: string) => p.replace(/^\/lcd/, "") },
  };
  return {
    plugins: [react()],
    server: { port: 5173, proxy },
    preview: { proxy },
  };
});
