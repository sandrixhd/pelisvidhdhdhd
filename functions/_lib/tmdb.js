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
    logo: null,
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
  const certEntries = raw.release_dates?.results || raw.content_ratings?.results || [];
  const certOf = (entry) => entry?.release_dates?.find((d) => d.certification)?.certification
    || entry?.rating || "";
  const certification = certOf(certEntries.find((e) => e.iso_3166_1 === "AR"))
    || certOf(certEntries.find((e) => e.iso_3166_1 === "US")) || "";
  const providerRegion = raw["watch/providers"]?.results?.AR || raw["watch/providers"]?.results?.US || {};
  const providers = [...new Map(
    [...(providerRegion.flatrate || []), ...(providerRegion.rent || []), ...(providerRegion.buy || [])]
      .map((p) => [p.provider_id, p.provider_name]),
  ).values()];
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
    certification,
    countries: (raw.production_countries || []).map((c) => c.name),
    providers,
    reviews: (raw.reviews?.results || []).slice(0, 6).map((r) => ({
      id: r.id,
      author: r.author || "Anónimo",
      content: r.content || "",
      rating: r.author_details?.rating || null,
      date: r.created_at || null,
    })),
    recommendations: (raw.recommendations?.results || []).slice(0, 18).map((r) => normalizeTitle(r, type)),
    similar: (raw.similar?.results || []).slice(0, 18).map((r) => normalizeTitle(r, type)),
  };
}

export async function tmdbFetch(env, path, params = {}, { cacheTtl = 3600, omitLanguage = false } = {}) {
  if (!tmdbConfigured(env)) {
    throw new ApiError(503, "TMDB_NOT_CONFIGURED", "Falta configurar TMDB en Cloudflare Pages.", {
      variables: ["TMDB_ACCESS_TOKEN"],
    });
  }
  const url = new URL(`${API_BASE}${path}`);
  if (!omitLanguage) url.searchParams.set("language", env.TMDB_LANGUAGE || "es-ES");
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

export async function getTitle(env, type, id) {
  const raw = await tmdbFetch(env, `/${type}/${id}`, {
    append_to_response: "credits,videos,recommendations,similar,external_ids,release_dates,content_ratings,watch/providers,reviews",
    include_video_language: `${(env.TMDB_LANGUAGE || "es-ES").split("-")[0]},en,null`,
  });
  const detail = normalizeDetail(raw, type);
  try { detail.logo = await getTitleLogo(env, type, id); } catch { detail.logo = null; }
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

/**
 * Logo oficial del título desde TMDB Images.
 * Preferencia: idioma configurado (es), inglés, sin idioma y, si no hay
 * ninguno de esos, cualquier otro idioma disponible.
 */
export async function getTitleLogo(env, type, id) {
  const primary = (env.TMDB_LANGUAGE || "es-ES").split("-")[0].toLowerCase();
  let data = await tmdbFetch(env, `/${type}/${id}/images`, {
    include_image_language: `${primary},en,null`,
  }, { cacheTtl: 86400 });
  let logos = (data.logos || []).filter((logo) => logo.file_path);

  if (!logos.length) {
    data = await tmdbFetch(env, `/${type}/${id}/images`, {}, {
      cacheTtl: 86400,
      omitLanguage: true,
    });
    logos = (data.logos || []).filter((logo) => logo.file_path);
  }
  if (!logos.length) return null;

  const rank = (logo) => {
    const language = logo.iso_639_1?.toLowerCase() || null;
    if (language === primary) return 0;
    if (language === "en") return 1;
    if (!language) return 2;
    return 3;
  };
  const [chosen] = [...logos].sort((a, b) =>
    rank(a) - rank(b)
    || (b.vote_average || 0) - (a.vote_average || 0)
    || (b.vote_count || 0) - (a.vote_count || 0)
    || (b.width || 0) - (a.width || 0));
  const isSvg = chosen.file_path.toLowerCase().endsWith(".svg");
  return {
    url: image(chosen.file_path, isSvg ? "original" : "w500"),
    srcset: isSvg ? null : [
      `${image(chosen.file_path, "w300")} 300w`,
      `${image(chosen.file_path, "w500")} 500w`,
      `${image(chosen.file_path, "original")} ${chosen.width || 1000}w`,
    ].join(", "),
    language: chosen.iso_639_1 || null,
    width: chosen.width || null,
    height: chosen.height || null,
    aspectRatio: chosen.aspect_ratio || (chosen.width && chosen.height ? chosen.width / chosen.height : null),
  };
}

export async function getTitleSummary(env, type, id) {
  const raw = await tmdbFetch(env, `/${type}/${id}`);
  return { ...normalizeTitle(raw, type), hasSources: true };
}

export async function getTitlesByRefs(env, refs) {
  const titles = [];
  const batchSize = 12;
  for (let i = 0; i < refs.length; i += batchSize) {
    const batch = refs.slice(i, i + batchSize);
    const settled = await Promise.allSettled(batch.map(async (ref) => ({
      ...(await getTitleSummary(env, ref.type, ref.id)),
      updatedAt: ref.updatedAt || null,
    })));
    for (const result of settled) {
      if (result.status === "fulfilled") titles.push(result.value);
    }
  }
  return titles;
}
