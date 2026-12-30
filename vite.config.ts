import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
    dedupe: ["react", "react-dom", "@tanstack/react-query", "@tanstack/react-router"],
  },
  plugins: [
    tailwindcss(),
    // src/server.ts wraps the default server entry with an error page.
    tanstackStart({ server: { entry: "server" } }),
    // Nitro picks the right output for the host it builds on, such as Vercel or Netlify.
    nitro(),
    react(),
  ],
});
