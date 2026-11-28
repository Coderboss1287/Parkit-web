import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

const cleanEnvVar = (value) =>
  typeof value === "string" ? value.trim().replace(/^(['"])(.*)\1$/, "$2").trim() : "";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  // Support both standard Vite prefixed vars and Supabase dashboard key names (excluding any secret keys)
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

  return {
    plugins: [react()],
    base: "/Parkit-web/",
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(resolvedSupabaseUrl),
      "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(resolvedSupabaseAnonKey)
    },
    server: {
      host: "0.0.0.0",
      port: 5173,
      cors: true,
      allowedHosts: true,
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
