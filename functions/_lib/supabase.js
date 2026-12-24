import { ApiError } from "./http.js";

function config(env) {
  const url = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || "";
  return { url, key };
}

export function supabaseConfigured(env) {
  const { url, key } = config(env);
  return Boolean(url && key);
}

async function supabaseFetch(env, table, params) {
  const { url, key } = config(env);
  if (!url || !key) {
    throw new ApiError(503, "SUPABASE_NOT_CONFIGURED", "Falta configurar Supabase en Cloudflare Pages.", {
      variables: ["SUPABASE_URL", "SUPABASE_ANON_KEY"],
    });
  }
  let base;
  try {
    base = new URL(url);
  } catch {
    throw new ApiError(503, "SUPABASE_INVALID_URL", "La URL de Supabase no es válida.");
  }
  const endpoint = new URL(`/rest/v1/${table}`, base);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") endpoint.searchParams.set(name, String(value));
  }
  const headers = { apikey: key, accept: "application/json" };
  // Las claves anon clásicas son JWT y van también como Bearer; las
  // publishable nuevas (sb_publishable_…) se envían solo en apikey.
  if (!key.startsWith("sb_")) headers.authorization = `Bearer ${key}`;

  let response;
  try {
    response = await fetch(endpoint, { headers, cf: { cacheTtl: 60, cacheEverything: true } });
  } catch {
    throw new ApiError(502, "SUPABASE_UNREACHABLE", "No se pudo conectar con Supabase.");
  }
  if (!response.ok) {
    const hint = response.status === 404
      ? "Revisa que ejecutaste supabase/schema.sql en tu proyecto."
      : response.status === 401 || response.status === 403
        ? "Revisa la clave anon/publishable y las políticas RLS."
        : "Supabase devolvió un error.";
    throw new ApiError(502, "SUPABASE_ERROR", hint);
  }
  return response.json();
}

const SOURCE_FIELDS = "id,tmdb_id,media_type,season_number,episode_number,server_name,language_code,language_label,quality,embed_url,source_type,priority,created_at,updated_at";

export async function getSources(env, { type, id, season, episode }) {
  const params = {
    select: SOURCE_FIELDS,
    tmdb_id: `eq.${id}`,
    media_type: `eq.${type}`,
    is_active: "eq.true",
    order: "priority.asc,created_at.asc",
  };
  if (type === "tv") {
    params.season_number = `eq.${season}`;
    params.episode_number = `eq.${episode}`;
  } else {
    params.season_number = "is.null";
    params.episode_number = "is.null";
  }
  const rows = await supabaseFetch(env, "playback_sources", params);
  return rows
    .filter((r) => /^https:\/\//i.test(r.embed_url || ""))
    .map((r) => ({
      id: r.id,
      server: r.server_name,
      languageCode: r.language_code,
      language: r.language_label || r.language_code,
      quality: r.quality || null,
      url: r.embed_url,
      sourceType: r.source_type || "embed",
      priority: r.priority ?? 100,
    }));
}

/** IDs con al menos una fuente activa, para marcar tarjetas como disponibles. */
export async function getAvailableKeys(env, titles) {
  if (!supabaseConfigured(env) || !titles.length) return new Set();
  const byType = { movie: [], tv: [] };
  for (const t of titles) if (byType[t.type]) byType[t.type].push(t.id);
  const keys = new Set();
  await Promise.all(Object.entries(byType).map(async ([type, ids]) => {
    if (!ids.length) return;
    try {
      const rows = await supabaseFetch(env, "playback_sources", {
        select: "tmdb_id",
        media_type: `eq.${type}`,
        tmdb_id: `in.(${[...new Set(ids)].join(",")})`,
        is_active: "eq.true",
        limit: 1000,
      });
      for (const row of rows) keys.add(`${type}:${row.tmdb_id}`);
    } catch { /* la insignia es opcional; no rompe el catálogo */ }
  }));
  return keys;
}

export function markAvailable(titles, keys) {
  for (const t of titles) t.hasSources = keys.has(`${t.type}:${t.id}`);
  return titles;
}

/** Títulos distintos con fuentes: son el único catálogo público del sitio. */
export async function getAvailableRefs(env, limit = 1000) {
  const seen = new Map();
  const batchSize = 1000;
  for (let offset = 0; seen.size < limit; offset += batchSize) {
    const rows = await supabaseFetch(env, "playback_sources", {
      select: "tmdb_id,media_type,updated_at",
      is_active: "eq.true",
      order: "updated_at.desc",
      limit: batchSize,
      offset,
    });
    for (const row of rows) {
      if (row.media_type !== "movie" && row.media_type !== "tv") continue;
      const key = `${row.media_type}:${row.tmdb_id}`;
      if (!seen.has(key)) seen.set(key, { type: row.media_type, id: row.tmdb_id, updatedAt: row.updated_at });
      if (seen.size >= limit) break;
    }
    if (rows.length < batchSize) break;
  }
  return [...seen.values()];
}

/** Un título solo existe en la web si tiene al menos una fuente activa. */
export async function isAvailable(env, type, id) {
  const rows = await supabaseFetch(env, "playback_sources", {
    select: "tmdb_id",
    media_type: `eq.${type}`,
    tmdb_id: `eq.${id}`,
    is_active: "eq.true",
    limit: 1,
  });
  return rows.length > 0;
}
