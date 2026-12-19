import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nodePolyfills } from "vite-plugin-node-polyfills";

// stellar-sdk and snarkjs expect Buffer/process globals in the browser.
export default defineConfig({
  base: "./",
  plugins: [react(), nodePolyfills({ include: ["buffer", "process", "util", "stream", "events", "crypto", "os", "path", "constants", "fs"], globals: { Buffer: true, process: true, global: true } })],
  build: { target: "es2022", chunkSizeWarningLimit: 8000 },
  optimizeDeps: { esbuildOptions: { target: "es2022" } },
  server: { port: 5173 },
});
