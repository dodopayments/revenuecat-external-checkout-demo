import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, host: "localhost" },
  preview: { port: 4173, host: "localhost" },
  // The RevenueCat Web SDK is about 1.2 MB minified; one chunk is fine for a demo.
  build: { chunkSizeWarningLimit: 1600 },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
