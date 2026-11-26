import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import tailwindcss from "@tailwindcss/vite";

// https://vitejs.dev/config/
export default defineConfig({
  server: {
    proxy: {
      "/rpc": "http://localhost:3000",
      "/socket.io": { target: "http://localhost:3000", ws: true },
      "/media": "http://localhost:3000",
      "/api/auth": "http://localhost:3000",
    },
    allowedHosts: ["localhost", "guilty-spark", ".maethrillian.dev"],
  },
  plugins: [
    // Please make sure that '@tanstack/router-plugin' is passed before '@vitejs/plugin-react'
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
    }),
    tailwindcss(),
    react(),
    // ...
  ],
});
