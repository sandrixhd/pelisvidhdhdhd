import { ApiError, slugify } from "./http.js";

const API_BASE = "https://api.themoviedb.org/3";
const IMAGE_BASE = "https://image.tmdb.org/t/p";

export function tmdbConfigured(env) {
  return Boolean(env.TMDB_ACCESS_TOKEN || env.TMDB_API_KEY);
}

function image(path, size) {
  return path ? `${IMAGE_BASE}/${size}${path}` : null;
}

export function titleUrl(type, id, title) {
  return `/${type === "tv" ? "serie" : "pelicula"}/${id}-${slugify(title)}`;
}

export function normalizeTitle(raw, forcedType) {
  const type = forcedType || raw.media_type || (raw.first_air_date || raw.name ? "tv" : "movie");
  const title = raw.title || raw.name || "Sin título";
  const date = raw.release_date || raw.first_air_date || null;
  return {
    id: raw.id,
    type,
    title,
    originalTitle: raw.original_title || raw.original_name || title,
    overview: raw.overview || "",
    poster: image(raw.poster_path, "w500"),
    posterSmall: image(raw.poster_path, "w342"),
    backdrop: image(raw.backdrop_path, "w1280"),
    backdropSmall: image(raw.backdrop_path, "w780"),
    releaseDate: date,
    year: date ? Number(date.slice(0, 4)) : null,
    rating: typeof raw.vote_average === "number" ? Math.round(raw.vote_average * 10) / 10 : null,
    voteCount: raw.vote_count || 0,
    popularity: raw.popularity || 0,
    genreIds: raw.genre_ids || (raw.genres || []).map((g) => g.id),
    genres: raw.genres || [],
    originalLanguage: raw.original_language || null,
    url: titleUrl(type, raw.id, title),
    hasSources: false,
  };
}

function normalizeDetail(raw, type) {
  const base = normalizeTitle(raw, type);
  const videos = raw.videos?.results || [];
  const trailer =
    videos.find((v) => v.site === "YouTube" && v.type === "Trailer" && v.official) ||
    videos.find((v) => v.site === "YouTube" && v.type === "Trailer") ||
    videos.find((v) => v.site === "YouTube" && v.type === "Teaser") ||
    null;
  const crew = raw.credits?.crew || [];
  return {
    ...base,
    tagline: raw.tagline || "",
    status: raw.status || "",
    runtime: raw.runtime || raw.episode_run_time?.[0] || null,
    seasonsCount: raw.number_of_seasons || null,
    episodesCount: raw.number_of_episodes || null,
    homepage: raw.homepage || null,
    imdbId: raw.imdb_id || raw.external_ids?.imdb_id || null,
    directors: crew.filter((p) => p.job === "Director").map((p) => p.name),
    creators: (raw.created_by || []).map((p) => p.name),
    cast: (raw.credits?.cast || []).slice(0, 24).map((p) => ({
      id: p.id,
      name: p.name,
      character: p.character || "",
      profile: image(p.profile_path, "w185"),
    })),
    trailer: trailer
      ? { key: trailer.key, name: trailer.name, site: trailer.site, type: trailer.type }
      : null,
    seasons: (raw.seasons || [])
      .filter((s) => s.season_number > 0 || (raw.seasons || []).length === 1)
      .map((s) => ({
        id: s.id,
        seasonNumber: s.season_number,
        name: s.name,
        overview: s.overview || "",
        poster: image(s.poster_path, "w342"),
        airDate: s.air_date || null,
        episodeCount: s.episode_count || 0,
      })),
    recommendations: (raw.recommendations?.results || []).slice(0, 18).map((r) => normalizeTitle(r, type)),
    similar: (raw.similar?.results || []).slice(0, 18).map((r) => normalizeTitle(r, type)),
  };
}

export async function tmdbFetch(env, path, params = {}, { cacheTtl = 3600 } = {}) {
  if (!tmdbConfigured(env)) {
    throw new ApiError(503, "TMDB_NOT_CONFIGURED", "Falta configurar TMDB en Cloudflare Pages.", {
      variables: ["TMDB_ACCESS_TOKEN"],
    });
  }
  const url = new URL(`${API_BASE}${path}`);
  url.searchParams.set("language", env.TMDB_LANGUAGE || "es-ES");
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  const headers = { accept: "application/json" };
  if (env.TMDB_ACCESS_TOKEN) headers.authorization = `Bearer ${env.TMDB_ACCESS_TOKEN}`;
  else url.searchParams.set("api_key", env.TMDB_API_KEY);

  let response;
  try {
    response = await fetch(url, { headers, cf: { cacheTtl, cacheEverything: true } });
  } catch {
    throw new ApiError(502, "TMDB_UNREACHABLE", "No se pudo conectar con TMDB.");
  }
  if (!response.ok) {
    const status = response.status === 404 ? 404 : response.status === 401 ? 503 : 502;
    const code = response.status === 404 ? "TITLE_NOT_FOUND" : response.status === 401 ? "TMDB_INVALID_CREDENTIALS" : "TMDB_ERROR";
    const message =
      response.status === 404
        ? "Este título no existe en TMDB."
        : response.status === 401
          ? "La credencial de TMDB no es válida."
          : "TMDB devolvió un error. Inténtalo de nuevo.";
    throw new ApiError(status, code, message);
  }
  return response.json();
}

function listResponse(data, type) {
  return {
    page: data.page || 1,
    totalPages: Math.min(data.total_pages || 1, 500),
    totalResults: data.total_results || 0,
    results: (data.results || [])
      .filter((r) => r.media_type !== "person")
      .map((r) => normalizeTitle(r, type || r.media_type)),
  };
}

export async function getHome(env) {
  const [trending, movies, series, topMovies, topSeries, upcoming] = await Promise.all([
    tmdbFetch(env, "/trending/all/week"),
    tmdbFetch(env, "/movie/popular", { region: env.TMDB_REGION || "AR" }),
    tmdbFetch(env, "/tv/popular"),
    tmdbFetch(env, "/movie/top_rated", { region: env.TMDB_REGION || "AR" }),
    tmdbFetch(env, "/tv/top_rated"),
    tmdbFetch(env, "/movie/upcoming", { region: env.TMDB_REGION || "AR" }),
  ]);
  return {
    featured: listResponse(trending).results.filter((t) => t.backdrop).slice(0, 6),
    trending: listResponse(trending).results.slice(0, 18),
    movies: listResponse(movies, "movie").results.slice(0, 18),
    series: listResponse(series, "tv").results.slice(0, 18),
    topRated: [...listResponse(topMovies, "movie").results.slice(0, 9), ...listResponse(topSeries, "tv").results.slice(0, 9)],
    upcoming: listResponse(upcoming, "movie").results.slice(0, 18),
    available: [],
  };
}

const SORTS = {
  popularity: "popularity.desc",
  rating: "vote_average.desc",
  newest: { movie: "primary_release_date.desc", tv: "first_air_date.desc" },
  oldest: { movie: "primary_release_date.asc", tv: "first_air_date.asc" },
  title: { movie: "original_title.asc", tv: "original_name.asc" },
};

export async function getCatalog(env, { type, genre, year, rating, sort, page }) {
  const sortValue = SORTS[sort] || SORTS.popularity;
  const params = {
    page,
    sort_by: typeof sortValue === "string" ? sortValue : sortValue[type],
    include_adult: "false",
    with_genres: genre || undefined,
    "vote_average.gte": rating || undefined,
    "vote_count.gte": sort === "rating" || rating ? 100 : undefined,
  };
  if (year) params[type === "movie" ? "primary_release_year" : "first_air_date_year"] = year;
  if (sort === "newest" && !year) {
    params[type === "movie" ? "primary_release_date.lte" : "first_air_date.lte"] = new Date().toISOString().slice(0, 10);
  }
  return listResponse(await tmdbFetch(env, `/discover/${type}`, params), type);
}

export async function searchTitles(env, { query, type, page }) {
  const path = type === "movie" ? "/search/movie" : type === "tv" ? "/search/tv" : "/search/multi";
  const data = await tmdbFetch(env, path, { query, page, include_adult: "false" }, { cacheTtl: 600 });
  return listResponse(data, type === "all" ? undefined : type);
}

export async function getGenres(env, type) {
  const data = await tmdbFetch(env, `/genre/${type}/list`, {}, { cacheTtl: 86400 });
  return data.genres || [];
}

export async function getTitle(env, type, id) {
  const raw = await tmdbFetch(env, `/${type}/${id}`, {
    append_to_response: "credits,videos,recommendations,similar,external_ids",
    include_video_language: `${(env.TMDB_LANGUAGE || "es-ES").split("-")[0]},en,null`,
  });
  const detail = normalizeDetail(raw, type);
  if (!detail.trailer) {
    try {
      const videos = await tmdbFetch(env, `/${type}/${id}/videos`, { language: "en-US" });
      const trailer = (videos.results || []).find((v) => v.site === "YouTube" && ["Trailer", "Teaser"].includes(v.type));
      if (trailer) detail.trailer = { key: trailer.key, name: trailer.name, site: trailer.site, type: trailer.type };
    } catch { /* el tráiler es opcional */ }
  }
  return detail;
}

export async function getSeason(env, id, season) {
  const raw = await tmdbFetch(env, `/tv/${id}/season/${season}`);
  return {
    id: raw.id,
    seasonNumber: raw.season_number,
    name: raw.name,
    overview: raw.overview || "",
    poster: image(raw.poster_path, "w342"),
    airDate: raw.air_date || null,
    episodes: (raw.episodes || []).map((e) => ({
      id: e.id,
      episodeNumber: e.episode_number,
      seasonNumber: e.season_number,
      name: e.name,
      overview: e.overview || "",
      still: image(e.still_path, "w500"),
      airDate: e.air_date || null,
      runtime: e.runtime || null,
      rating: typeof e.vote_average === "number" ? Math.round(e.vote_average * 10) / 10 : null,
    })),
  };
}

export async function getTitlesByRefs(env, refs) {
  const settled = await Promise.allSettled(refs.map((r) => getTitle(env, r.type, r.id)));
  return settled.filter((r) => r.status === "fulfilled").map((r) => {
    const { cast, recommendations, similar, seasons, ...summary } = r.value;
    return { ...summary, hasSources: true };
  });
}
