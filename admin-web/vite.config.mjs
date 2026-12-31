import { defineConfig } from "vite";
export default defineConfig({
  server: {
    host: "localhost",
    port: 5173,
    strictPort: true,
    cors: false,
    proxy: { "/api": "http://127.0.0.1:8080" },
  },
});
