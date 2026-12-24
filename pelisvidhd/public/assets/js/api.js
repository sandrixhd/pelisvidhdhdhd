/* Cliente de la API propia (/api/*). Las claves de TMDB y Supabase viven
   solo en las variables de entorno de Cloudflare Pages Functions. */

export class ApiClientError extends Error {
  constructor(message, { code = "UNKNOWN", status = 0, details = null } = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

const cache = new Map();

export async function api(path, { signal, ttl = 60_000 } = {}) {
  const cached = cache.get(path);
  if (cached && Date.now() - cached.at < ttl) return cached.data;
  let response;
  try {
    response = await fetch(path, { headers: { accept: "application/json" }, signal });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiClientError("Sin conexión con el servidor. Revisa tu internet.", { code: "NETWORK" });
  }
  let data = null;
  try { data = await response.json(); } catch { /* respuesta no JSON */ }
  if (!response.ok) {
    throw new ApiClientError(data?.error?.message || "Ocurrió un error inesperado.", {
      code: data?.error?.code || "UNKNOWN",
      status: response.status,
      details: data?.error?.details || null,
    });
  }
  cache.set(path, { at: Date.now(), data });
  return data;
}

export const getHome = (opts) => api("/api/home", opts);
export const getGenres = (type, opts) => api(`/api/genres?type=${type}`, { ttl: 3_600_000, ...opts });
export const getTitle = (type, id, opts) => api(`/api/title?type=${type}&id=${id}`, opts);
export const getSeason = (id, season, opts) => api(`/api/season?id=${id}&season=${season}`, opts);

export function getCatalog({ type, genre, year, rating, sort, page }, opts) {
  const params = new URLSearchParams({ type, page: String(page || 1) });
  if (genre) params.set("genre", genre);
  if (year) params.set("year", year);
  if (rating) params.set("rating", rating);
  if (sort) params.set("sort", sort);
  return api(`/api/catalog?${params}`, opts);
}

export function searchTitles({ q, type = "all", page = 1 }, opts) {
  const params = new URLSearchParams({ q, type, page: String(page) });
  return api(`/api/search?${params}`, { ttl: 30_000, ...opts });
}

export function getSources({ type, id, season, episode }, opts) {
  const params = new URLSearchParams({ type, id: String(id) });
  if (type === "tv") {
    params.set("season", String(season || 1));
    params.set("episode", String(episode || 1));
  }
  return api(`/api/sources?${params}`, { ttl: 15_000, ...opts });
}
