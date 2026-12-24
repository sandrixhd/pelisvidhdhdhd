// Genera assets/js/config.js desde .env (local) o desde las variables
// de entorno del entorno de build (Cloudflare Pages: TMDB_ACCESS_TOKEN,
// SUPABASE_URL y SUPABASE_ANON_KEY en Settings → Variables and Secrets).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const values = {};

const envPath = join(root, ".env");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
}
for (const key of ["TMDB_ACCESS_TOKEN", "SUPABASE_URL", "SUPABASE_ANON_KEY"]) {
  if (process.env[key]) values[key] = process.env[key];
}

const missing = ["TMDB_ACCESS_TOKEN", "SUPABASE_URL", "SUPABASE_ANON_KEY"]
  .filter((key) => !values[key]);
if (missing.length) {
  console.error("Faltan variables de entorno: " + missing.join(", "));
  console.error("Copiá .env.example como .env y completalas, o cargalas en Cloudflare Pages.");
  process.exit(1);
}

const config = {
  TMDB_ACCESS_TOKEN: values.TMDB_ACCESS_TOKEN,
  SUPABASE_URL: values.SUPABASE_URL,
  SUPABASE_ANON_KEY: values.SUPABASE_ANON_KEY,
};
writeFileSync(
  join(root, "assets/js/config.js"),
  "/* Generado por scripts/build-config.mjs — no editar ni subir a Git. */\n" +
    "window.PELISVIDHD_CONFIG = " + JSON.stringify(config, null, 2) + ";\n"
);
console.log("assets/js/config.js generado.");
