import { ApiError, SECURITY_HEADERS, errorResponse, escapeHtml, intParam, json, siteOrigin } from "./_lib/http.js";
import {
  getSeason, getTitle, getTitleLogo, getTitlesByRefs, tmdbConfigured, titleUrl,
} from "./_lib/tmdb.js";
import {
  getAvailableKeys, getAvailableRefs, getSources, isAvailable, markAvailable,
  supabaseConfigured,
} from "./_lib/supabase.js";
import { seoTags, titleJsonLd, websiteJsonLd } from "./_lib/seo.js";

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https:",
  "frame-src https:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

function validType(value, { allowAll = false } = {}) {
  if (value === "movie" || value === "tv" || (allowAll && value === "all")) return value;
  throw new ApiError(400, "INVALID_TYPE", "El tipo debe ser movie o tv.");
}

async function mark(env, titles) {
  return markAvailable(titles, await getAvailableKeys(env, titles));
}

function assertCatalogConfigured(env) {
  const variables = [];
  if (!tmdbConfigured(env)) variables.push("TMDB_ACCESS_TOKEN");
  if (!supabaseConfigured(env)) variables.push("SUPABASE_URL", "SUPABASE_ANON_KEY");
  if (variables.length) {
    throw new ApiError(503, "CATALOG_NOT_CONFIGURED", "Falta terminar de configurar el catálogo en Cloudflare Pages.", {
      variables,
    });
  }
}

/**
 * El catálogo público está limitado a los títulos con fuentes activas en
 * Supabase. TMDB solo aporta los metadatos de esos títulos.
 */
async function availableCatalog(env, type = null) {
  assertCatalogConfigured(env);
  const refs = await getAvailableRefs(env, 1000);
  return getTitlesByRefs(env, type ? refs.filter((ref) => ref.type === type) : refs);
}

const byPopularity = (a, b) => (b.popularity || 0) - (a.popularity || 0);
const byRating = (a, b) => (b.rating || 0) - (a.rating || 0) || (b.voteCount || 0) - (a.voteCount || 0);
const byUpdatedAt = (a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
const sorted = (titles, compare) => [...titles].sort(compare);

function paginate(titles, page, pageSize = 24) {
  const totalResults = titles.length;
  const totalPages = Math.max(1, Math.ceil(totalResults / pageSize));
  const safePage = Math.min(page, totalPages);
  return {
    page: safePage,
    totalPages,
    totalResults,
    results: titles.slice((safePage - 1) * pageSize, safePage * pageSize),
  };
}

const normalizeSearch = (value = "") => String(value)
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .trim();

async function api(request, env, url) {
  const route = url.pathname.replace(/^\/api\/?/, "");
  if (request.method !== "GET") throw new ApiError(405, "METHOD_NOT_ALLOWED", "Método no permitido.");

  if (route === "health") {
    return json({
      ok: true,
      site: env.SITE_NAME || "PelisVidHD",
      tmdb: tmdbConfigured(env),
      supabase: supabaseConfigured(env),
      catalog: "supabase-only",
    }, { cache: "no-store" });
  }

  if (route === "home") {
    const titles = await availableCatalog(env);
    const today = new Date().toISOString().slice(0, 10);
    const featuredBase = sorted(titles.filter((t) => t.backdrop), byPopularity).slice(0, 6);
    const featuredTitles = featuredBase.length ? featuredBase : sorted(titles, byPopularity).slice(0, 6);
    const featured = await Promise.all(featuredTitles.map(async (title) => {
      try {
        return { ...title, logo: await getTitleLogo(env, title.type, title.id) };
      } catch {
        return title;
      }
    }));
    return json({
      featured,
      available: sorted(titles, byUpdatedAt).slice(0, 18),
      trending: sorted(titles, byPopularity).slice(0, 18),
      movies: sorted(titles.filter((t) => t.type === "movie"), byPopularity).slice(0, 18),
      series: sorted(titles.filter((t) => t.type === "tv"), byPopularity).slice(0, 18),
      topRated: sorted(titles, byRating).slice(0, 18),
      upcoming: sorted(
        titles.filter((t) => t.releaseDate && t.releaseDate > today),
        (a, b) => a.releaseDate.localeCompare(b.releaseDate),
      ).slice(0, 18),
    });
  }

  if (route === "catalog") {
    const type = validType(url.searchParams.get("type") || "movie");
    const genre = intParam(url, "genre", null, { max: 999999 });
    const year = intParam(url, "year", null, { min: 1900, max: 2100 });
    const ratingRaw = url.searchParams.get("rating");
    const rating = ratingRaw ? Number(ratingRaw) : null;
    if (ratingRaw && (!Number.isFinite(rating) || rating < 0 || rating > 10)) {
      throw new ApiError(400, "INVALID_PARAMETER", "La puntuación no es válida.");
    }
    const sort = url.searchParams.get("sort") || "popularity";
    let titles = await availableCatalog(env, type);
    if (genre) titles = titles.filter((t) => t.genreIds?.includes(genre));
    if (year) titles = titles.filter((t) => t.year === year);
    if (rating) titles = titles.filter((t) => (t.rating || 0) >= rating);

    const comparators = {
      popularity: byPopularity,
      rating: byRating,
      newest: (a, b) => String(b.releaseDate || "").localeCompare(String(a.releaseDate || "")),
      oldest: (a, b) => String(a.releaseDate || "9999").localeCompare(String(b.releaseDate || "9999")),
      title: (a, b) => a.title.localeCompare(b.title, "es", { sensitivity: "base" }),
    };
    titles = sorted(titles, comparators[sort] || byPopularity);
    return json(paginate(titles, intParam(url, "page", 1, { max: 500 })));
  }

  if (route === "search") {
    const query = (url.searchParams.get("q") || "").trim().slice(0, 120);
    if (query.length < 2) throw new ApiError(400, "QUERY_TOO_SHORT", "Escribe al menos 2 caracteres.");
    const type = validType(url.searchParams.get("type") || "all", { allowAll: true });
    const normalizedQuery = normalizeSearch(query);
    const titles = (await availableCatalog(env, type === "all" ? null : type))
      .filter((t) => normalizeSearch(t.title).includes(normalizedQuery)
        || normalizeSearch(t.originalTitle).includes(normalizedQuery))
      .sort((a, b) => {
        const aTitle = normalizeSearch(a.title);
        const bTitle = normalizeSearch(b.title);
        const aRank = aTitle === normalizedQuery ? 0 : aTitle.startsWith(normalizedQuery) ? 1 : 2;
        const bRank = bTitle === normalizedQuery ? 0 : bTitle.startsWith(normalizedQuery) ? 1 : 2;
        return aRank - bRank || byPopularity(a, b);
      });
    return json(paginate(titles, intParam(url, "page", 1, { max: 500 })), {
      cache: "public, max-age=60, s-maxage=600, stale-while-revalidate=3600",
    });
  }

  if (route === "genres") {
    const type = validType(url.searchParams.get("type") || "movie");
    const genres = new Map();
    for (const title of await availableCatalog(env, type)) {
      for (const genre of title.genres || []) {
        const current = genres.get(genre.id) || { id: genre.id, name: genre.name, count: 0 };
        current.count += 1;
        genres.set(genre.id, current);
      }
    }
    return json({
      genres: [...genres.values()]
        .sort((a, b) => a.name.localeCompare(b.name, "es")),
    }, { cache: "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" });
  }

  if (route === "title") {
    const type = validType(url.searchParams.get("type") || "");
    const id = intParam(url, "id", null, { max: 999999999 });
    if (!id) throw new ApiError(400, "INVALID_PARAMETER", "Falta el id del título.");
    assertCatalogConfigured(env);
    if (!await isAvailable(env, type, id)) {
      throw new ApiError(404, "TITLE_NOT_AVAILABLE", "Este título no está en el catálogo de PelisVidHD.");
    }
    const detail = await getTitle(env, type, id);
    detail.hasSources = true;
    await mark(env, [...detail.recommendations, ...detail.similar]);
    detail.recommendations = detail.recommendations.filter((t) => t.hasSources);
    detail.similar = detail.similar.filter((t) => t.hasSources);
    return json(detail);
  }

  if (route === "season") {
    const id = intParam(url, "id", null, { max: 999999999 });
    const season = intParam(url, "season", 1, { min: 0, max: 100 });
    if (!id) throw new ApiError(400, "INVALID_PARAMETER", "Falta el id de la serie.");
    assertCatalogConfigured(env);
    if (!await isAvailable(env, "tv", id)) {
      throw new ApiError(404, "TITLE_NOT_AVAILABLE", "Esta serie no está en el catálogo de PelisVidHD.");
    }
    return json(await getSeason(env, id, season));
  }

  if (route === "sources") {
    const type = validType(url.searchParams.get("type") || "");
    const id = intParam(url, "id", null, { max: 999999999 });
    if (!id) throw new ApiError(400, "INVALID_PARAMETER", "Falta el id del título.");
    const sources = await getSources(env, {
      type,
      id,
      season: intParam(url, "season", 1, { min: 0, max: 100 }),
      episode: intParam(url, "episode", 1, { max: 10000 }),
    });
    return json({ sources }, { cache: "public, max-age=30, s-maxage=120, stale-while-revalidate=600" });
  }

  throw new ApiError(404, "API_NOT_FOUND", "Esta ruta de la API no existe.");
}

async function shell(request, env, { status = 200, seo, fallback = "" }) {
  const assetUrl = new URL("/index.html", request.url);
  const asset = await env.ASSETS.fetch(new Request(assetUrl, { headers: request.headers }));
  let html = await asset.text();
  html = html.replace("<!--SEO-->", seo).replace("<!--APP_FALLBACK-->", fallback);
  return new Response(html, {
    status,
    headers: {
      ...SECURITY_HEADERS,
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": CSP,
      "cache-control": status === 200 ? "public, max-age=0, must-revalidate" : "no-store",
    },
  });
}

const STATIC_PAGES = {
  "/": {
    title: "PelisVidHD — Películas y series en HD",
    description: "Películas y series disponibles en PelisVidHD, con información de TMDB, tráilers y servidores por idioma.",
  },
  "/peliculas": {
    title: "Películas — PelisVidHD",
    description: "Películas disponibles en PelisVidHD, con filtros por género, año, popularidad y puntuación.",
  },
  "/series": {
    title: "Series — PelisVidHD",
    description: "Series disponibles en PelisVidHD, con temporadas, episodios y filtros por género, año, popularidad y puntuación.",
  },
  "/buscar": {
    title: "Buscar — PelisVidHD",
    description: "Busca películas y series en PelisVidHD.",
    robots: "noindex,follow",
  },
  "/mi-lista": {
    title: "Mi lista — PelisVidHD",
    description: "Tus películas y series guardadas en PelisVidHD.",
    robots: "noindex,follow",
  },
};

async function page(request, env, url) {
  const origin = siteOrigin(request, env);
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : "/";

  const watchMatch = path.match(/^\/ver\/(pelicula|serie)\/(\d+)(?:\/(\d+)\/(\d+))?$/);
  if (watchMatch) {
    return shell(request, env, {
      seo: seoTags({
        title: "Ver — PelisVidHD",
        description: "Reproductor de PelisVidHD.",
        canonical: `${origin}${path}`,
        image: `${origin}/assets/og-cover.svg`,
        robots: "noindex,nofollow",
      }),
    });
  }
  const detailMatch = path.match(/^\/(pelicula|serie)\/(\d+)(?:-[^/]*)?$/);
  if (detailMatch) {
    const type = detailMatch[1] === "serie" ? "tv" : "movie";
    const id = Number(detailMatch[2]);
    let detail = null;
    try {
      assertCatalogConfigured(env);
      if (!await isAvailable(env, type, id)) {
        return shell(request, env, {
          status: 404,
          seo: seoTags({ title: "No disponible — PelisVidHD", description: "Este título no está en el catálogo de PelisVidHD.", canonical: `${origin}${path}`, robots: "noindex,follow" }),
        });
      }
      detail = await getTitle(env, type, id);
      detail.hasSources = true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return shell(request, env, {
          status: 404,
          seo: seoTags({ title: "No encontrado — PelisVidHD", description: "Este título no existe.", canonical: `${origin}${path}`, robots: "noindex,follow" }),
        });
      }
      return shell(request, env, {
        status: 503,
        seo: seoTags({ title: "Catálogo no disponible — PelisVidHD", description: "El catálogo no está disponible temporalmente.", canonical: `${origin}${path}`, robots: "noindex,follow" }),
      });
    }
    const canonicalPath = detail ? detail.url : path;
    const canonical = `${origin}${canonicalPath}`;
    const label = type === "tv" ? "serie" : "película";
    const title = detail ? `${detail.title}${detail.year ? ` (${detail.year})` : ""} — Ver ${label} en PelisVidHD` : `Ver ${label} — PelisVidHD`;
    const description = detail?.overview || `Información, tráiler y servidores de reproducción en PelisVidHD.`;
    const fallback = detail
      ? `<article class="seo-fallback"><h1>${escapeHtml(detail.title)}</h1><p>${escapeHtml(detail.overview)}</p></article>`
      : "";
    return shell(request, env, {
      seo: seoTags({
        title, description, canonical,
        image: detail?.backdrop || detail?.poster || `${origin}/assets/og-cover.svg`,
        type: type === "tv" ? "video.tv_show" : "video.movie",
        jsonLd: detail ? titleJsonLd(detail, canonical, origin) : [],
      }),
      fallback,
    });
  }

  const known = STATIC_PAGES[path];
  if (known) {
    return shell(request, env, {
      seo: seoTags({
        ...known,
        canonical: `${origin}${path === "/" ? "/" : path}`,
        image: `${origin}/assets/og-cover.svg`,
        jsonLd: path === "/" ? websiteJsonLd(origin) : [],
      }),
    });
  }

  return shell(request, env, {
    status: 404,
    seo: seoTags({
      title: "Página no encontrada — PelisVidHD",
      description: "La página que buscas no existe en PelisVidHD.",
      canonical: `${origin}${path}`,
      robots: "noindex,follow",
    }),
  });
}

async function sitemap(request, env) {
  const origin = siteOrigin(request, env);
  const entries = [
    { loc: `${origin}/`, priority: "1.0", changefreq: "daily" },
    { loc: `${origin}/peliculas`, priority: "0.9", changefreq: "daily" },
    { loc: `${origin}/series`, priority: "0.9", changefreq: "daily" },
  ];
  const seen = new Set(entries.map((e) => e.loc));
  const addTitle = (type, id, title, lastmod) => {
    const loc = `${origin}${titleUrl(type, id, title || "titulo")}`;
    if (seen.has(loc)) return;
    seen.add(loc);
    entries.push({ loc, priority: "0.8", changefreq: "weekly", lastmod });
  };
  if (supabaseConfigured(env) && tmdbConfigured(env)) {
    try {
      const refs = await getAvailableRefs(env, 1000);
      const titles = await getTitlesByRefs(env, refs);
      const byKey = new Map(refs.map((r) => [`${r.type}:${r.id}`, r.updatedAt]));
      for (const t of titles) addTitle(t.type, t.id, t.title, byKey.get(`${t.type}:${t.id}`)?.slice(0, 10));
    } catch { /* el sitemap base sigue saliendo */ }
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries
    .map((e) => `  <url><loc>${escapeHtml(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ""}<changefreq>${e.changefreq}</changefreq><priority>${e.priority}</priority></url>`)
    .join("\n")}\n</urlset>\n`;
  return new Response(xml, {
    headers: {
      ...SECURITY_HEADERS,
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400",
    },
  });
}

function robots(request, env) {
  const origin = siteOrigin(request, env);
  const body = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /api/",
    "Disallow: /buscar",
    "Disallow: /mi-lista",
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    "",
  ].join("\n");
  return new Response(body, {
    headers: { ...SECURITY_HEADERS, "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=86400" },
  });
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  try {
    if (url.pathname === "/robots.txt") return robots(request, env);
    if (url.pathname === "/sitemap.xml") return sitemap(request, env);
    if (url.pathname.startsWith("/api/")) return await api(request, env, url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      throw new ApiError(405, "METHOD_NOT_ALLOWED", "Método no permitido.");
    }
    return await page(request, env, url);
  } catch (error) {
    if (url.pathname.startsWith("/api/")) return errorResponse(error);
    console.error(error);
    return new Response("Error interno", { status: 500, headers: { ...SECURITY_HEADERS, "content-type": "text/plain; charset=utf-8" } });
  }
}
