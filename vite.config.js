import { fileURLToPath, URL } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

const cleanEnvVar = (value) =>
  typeof value === "string" ? value.trim().replace(/^(['"])(.*)\1$/, "$2").trim() : "";

function parkitCspPlugin(mode, apiOrigin) {
  return {
    name: "parkit-csp-plugin",
    transformIndexHtml(html) {
      if (mode === "development") {
        // Allow local Vite React Refresh HMR inline preamble & loopback Worker/API during local development only
        return html.replace(
          /content="default-src 'self';[^"]*"/,
          `content="default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; font-src 'self' data:; img-src 'self' data: blob: http://127.0.0.1:* http://localhost:* https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://server.arcgisonline.com https://*.tile.opentopomap.org https://images.unsplash.com https://*.googleusercontent.com https://*.workers.dev${apiOrigin ? ` ${apiOrigin}` : ""}; connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:* http://localhost:* ws://localhost:* https://*.workers.dev https://accounts.google.com/gsi/ https://photon.komoot.io https://nominatim.openstreetmap.org https://router.project-osrm.org https://overpass-api.de https://overpass.kumi.systems https://maps.mail.ru https://ipapi.co https://ipwho.is https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://server.arcgisonline.com https://*.tile.opentopomap.org${apiOrigin ? ` ${apiOrigin}` : ""}; frame-src 'self' https://accounts.google.com/gsi/; object-src 'none'; base-uri 'self';"`
        );
      }

      if (apiOrigin) {
        return html
          .replace("connect-src 'self'", `connect-src 'self' ${apiOrigin}`)
          .replace("img-src 'self'", `img-src 'self' ${apiOrigin}`);
      }
      return html;
    }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  const rawApiUrl =
    cleanEnvVar(process.env.VITE_API_URL) ||
    cleanEnvVar(env.VITE_API_URL) ||
    cleanEnvVar(process.env.VITE_ATLAS_API_URL) ||
    cleanEnvVar(env.VITE_ATLAS_API_URL);

  let validatedApiOrigin = "";
  if (rawApiUrl) {
    try {
      const parsed = new URL(rawApiUrl);
      const isHttps = parsed.protocol === "https:" && !parsed.hostname.endsWith("github.io");
      const isLocalDev =
        mode === "development" &&
        parsed.protocol === "http:" &&
        (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
      if (isHttps || isLocalDev) {
        validatedApiOrigin = parsed.origin;
      }
    } catch {}
  }

  return {
    plugins: [react(), parkitCspPlugin(mode, validatedApiOrigin)],
    base: "/Parkit-web/",
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url))
      }
    },
    esbuild:
      mode === "production"
        ? {
            drop: ["console", "debugger"]
          }
        : undefined,
    build: {
      sourcemap: false,
      emptyOutDir: true,
      minify: "esbuild"
    },
    server: {
      host: "127.0.0.1",
      port: 5173,
      cors: false,
      proxy: {
        "/v1": {
          target: "http://127.0.0.1:8000",
          changeOrigin: true
        },
        "/health": {
          target: "http://127.0.0.1:8000",
          changeOrigin: true
        },
        "/ready": {
          target: "http://127.0.0.1:8000",
          changeOrigin: true
        }
      }
    }
  };
});
