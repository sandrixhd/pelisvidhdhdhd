import { ApiError, SECURITY_HEADERS, errorResponse, escapeHtml, intParam, json, siteOrigin } from "./_lib/http.js";
import {
  getCatalog, getGenres, getHome, getSeason, getTitle, getTitlesByRefs,
  searchTitles, tmdbConfigured, titleUrl,
} from "./_lib/tmdb.js";
import {
  getAvailableKeys, getAvailableRefs, getSources, markAvailable, supabaseConfigured,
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

async function api(request, env, url) {
  const route = url.pathname.replace(/^\/api\/?/, "");
  if (request.method !== "GET") throw new ApiError(405, "METHOD_NOT_ALLOWED", "Método no permitido.");

  if (route === "health") {
    return json({
      ok: true,
      site: env.SITE_NAME || "PelisVidHD",
      tmdb: tmdbConfigured(env),
      supabase: supabaseConfigured(env),
    }, { cache: "no-store" });
  }

  if (route === "home") {
    const home = await getHome(env);
    if (supabaseConfigured(env)) {
      try {
        const refs = await getAvailableRefs(env, 14);
        if (refs.length) home.available = await getTitlesByRefs(env, refs);
      } catch { /* Inicio sigue funcionando sin la fila de disponibles */ }
    }
    const all = [...home.featured, ...home.trending, ...home.movies, ...home.series, ...home.topRated, ...home.upcoming];
    await mark(env, all);
    for (const t of home.available) t.hasSources = true;
    return json(home);
  }

  if (route === "catalog") {
    const type = validType(url.searchParams.get("type") || "movie");
    const data = await getCatalog(env, {
      type,
      genre: intParam(url, "genre", null, { max: 999999 }),
      year: intParam(url, "year", null, { min: 1900, max: 2100 }),
      rating: (() => {
        const raw = url.searchParams.get("rating");
        if (!raw) return null;
        const value = Number(raw);
        if (!Number.isFinite(value) || value < 0 || value > 10) throw new ApiError(400, "INVALID_PARAMETER", "La puntuación no es válida.");
        return value;
      })(),
      sort: url.searchParams.get("sort") || "popularity",
      page: intParam(url, "page", 1, { max: 500 }),
    });
    await mark(env, data.results);
    return json(data);
  }

  if (route === "search") {
    const query = (url.searchParams.get("q") || "").trim().slice(0, 120);
    if (query.length < 2) throw new ApiError(400, "QUERY_TOO_SHORT", "Escribe al menos 2 caracteres.");
    const type = validType(url.searchParams.get("type") || "all", { allowAll: true });
    const data = await searchTitles(env, { query, type, page: intParam(url, "page", 1, { max: 500 }) });
    await mark(env, data.results);
    return json(data, { cache: "public, max-age=60, s-maxage=600, stale-while-revalidate=3600" });
  }

  if (route === "genres") {
    const type = validType(url.searchParams.get("type") || "movie");
    return json({ genres: await getGenres(env, type) }, { cache: "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" });
  }

  if (route === "title") {
    const type = validType(url.searchParams.get("type") || "");
    const id = intParam(url, "id", null, { max: 999999999 });
    if (!id) throw new ApiError(400, "INVALID_PARAMETER", "Falta el id del título.");
    const detail = await getTitle(env, type, id);
    await mark(env, [detail, ...detail.recommendations, ...detail.similar]);
    return json(detail);
  }

  if (route === "season") {
    const id = intParam(url, "id", null, { max: 999999999 });
    const season = intParam(url, "season", 1, { min: 0, max: 100 });
    if (!id) throw new ApiError(400, "INVALID_PARAMETER", "Falta el id de la serie.");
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
      "cache-control": status === 200 ? "public, max-age=0, s-maxage=300, stale-while-revalidate=86400" : "no-store",
    },
  });
}

const STATIC_PAGES = {
  "/": {
    title: "PelisVidHD — Películas y series en HD",
    description: "Descubre películas y series destacadas, explora por género y año, mira tráilers y reproduce desde tus servidores e idiomas favoritos.",
  },
  "/peliculas": {
    title: "Películas — PelisVidHD",
    description: "Catálogo de películas con filtros por género, año, popularidad y puntuación, con información actualizada de TMDB.",
  },
  "/series": {
    title: "Series — PelisVidHD",
    description: "Catálogo de series con temporadas y episodios, filtros por género, año, popularidad y puntuación.",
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

  const detailMatch = path.match(/^\/(pelicula|serie)\/(\d+)(?:-[^/]*)?$/);
  if (detailMatch) {
    const type = detailMatch[1] === "serie" ? "tv" : "movie";
    const id = Number(detailMatch[2]);
    let detail = null;
    if (tmdbConfigured(env)) {
      try { detail = await getTitle(env, type, id); } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return shell(request, env, {
            status: 404,
            seo: seoTags({ title: "No encontrado — PelisVidHD", description: "Este título no existe.", canonical: `${origin}${path}`, robots: "noindex,follow" }),
          });
        }
      }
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
  // Primero los títulos que realmente tienen servidores en Supabase…
  if (supabaseConfigured(env) && tmdbConfigured(env)) {
    try {
      const refs = await getAvailableRefs(env, 500);
      const titles = await getTitlesByRefs(env, refs);
      const byKey = new Map(refs.map((r) => [`${r.type}:${r.id}`, r.updatedAt]));
      for (const t of titles) addTitle(t.type, t.id, t.title, byKey.get(`${t.type}:${t.id}`)?.slice(0, 10));
    } catch { /* el sitemap base sigue saliendo */ }
  }
  // …y después las tendencias de TMDB.
  if (tmdbConfigured(env)) {
    try {
      const home = await getHome(env);
      for (const t of [...home.trending, ...home.movies, ...home.series]) addTitle(t.type, t.id, t.title);
    } catch { /* idem */ }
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
