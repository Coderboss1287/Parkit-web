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
        // Allow local Vite React Refresh HMR inline preamble & loopback API during local development only
        return html.replace(
          /content="default-src 'self';[^"]*"/,
          `content="default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://server.arcgisonline.com https://*.tile.opentopomap.org https://images.unsplash.com https://*.googleusercontent.com https://*.supabase.co; connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:* http://localhost:* ws://localhost:* https://*.supabase.co wss://*.supabase.co https://accounts.google.com https://photon.komoot.io https://nominatim.openstreetmap.org https://router.project-osrm.org https://overpass-api.de https://overpass.kumi.systems https://maps.mail.ru https://ipapi.co https://ipwho.is https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://server.arcgisonline.com https://*.tile.opentopomap.org${apiOrigin ? ` ${apiOrigin}` : ""}; object-src 'none'; base-uri 'self';"`
        );
      }

      if (apiOrigin) {
        return html.replace(
          "connect-src 'self'",
          `connect-src 'self' ${apiOrigin}`
        );
      }
      return html;
    }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  // Support both Vite-prefixed and Supabase default public env names (strictly excluding secret keys)
  const resolvedSupabaseUrl =
    cleanEnvVar(process.env.VITE_SUPABASE_URL) ||
    cleanEnvVar(env.VITE_SUPABASE_URL) ||
    cleanEnvVar(process.env.SUPABASE_URL) ||
    cleanEnvVar(env.SUPABASE_URL);

  const resolvedSupabaseAnonKey =
    cleanEnvVar(process.env.VITE_SUPABASE_ANON_KEY) ||
    cleanEnvVar(env.VITE_SUPABASE_ANON_KEY) ||
    cleanEnvVar(process.env.VITE_SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnvVar(env.VITE_SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnvVar(process.env.SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnvVar(env.SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnvVar(process.env.SUPABASE_ANON_KEY) ||
    cleanEnvVar(env.SUPABASE_ANON_KEY);

  if (resolvedSupabaseAnonKey.startsWith("sb_secret_")) {
    throw new Error("Refusing to bundle SUPABASE_SECRET_KEY (sb_secret_*) into frontend assets.");
  }

  const rawApiUrl =
    cleanEnvVar(process.env.VITE_ATLAS_API_URL) ||
    cleanEnvVar(env.VITE_ATLAS_API_URL);

  let validatedHttpsApiOrigin = "";
  if (rawApiUrl) {
    try {
      const parsed = new URL(rawApiUrl);
      if (parsed.protocol === "https:" && !parsed.hostname.endsWith("github.io")) {
        validatedHttpsApiOrigin = parsed.origin;
      }
    } catch {}
  }

  return {
    plugins: [react(), parkitCspPlugin(mode, validatedHttpsApiOrigin)],
    base: "/Parkit-web/",
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url))
      }
    },
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(resolvedSupabaseUrl),
      "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(resolvedSupabaseAnonKey)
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
