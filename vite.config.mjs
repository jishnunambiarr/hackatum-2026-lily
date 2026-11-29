import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  root: "worker/web",
  publicDir: false,
  plugins: [react()],
  build: { outDir: "../../dist", emptyOutDir: true },
});
