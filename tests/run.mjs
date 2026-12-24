/* Pruebas de las Functions con TMDB y Supabase simulados.
   Ejecutar: npm test   (no necesita claves ni red) */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { onRequest } from "../functions/[[path]].js";

const movie = {
  id: 550, title: "El club de la pelea", original_title: "Fight Club",
  overview: "Un oficinista insomne forma un club clandestino.",
  poster_path: "/poster.jpg", backdrop_path: "/backdrop.jpg",
  release_date: "1999-10-15", vote_average: 8.4, vote_count: 29000,
  popularity: 90, genre_ids: [18], original_language: "en",
};
const series = {
  id: 1396, name: "Breaking Bad", original_name: "Breaking Bad",
  overview: "Un profesor de química se convierte en fabricante.",
  poster_path: "/bb.jpg", backdrop_path: "/bb-bg.jpg",
  first_air_date: "2008-01-20", vote_average: 8.9, vote_count: 15000,
  popularity: 120, genre_ids: [18, 80], original_language: "en",
};
const list = (results) => ({ page: 1, total_pages: 5, total_results: results.length, results });

const calls = [];
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  calls.push({ url: url.toString(), headers: init.headers || {} });
  const reply = (data, status = 200) => new Response(JSON.stringify(data), {
    status, headers: { "content-type": "application/json" },
  });

  if (url.hostname === "api.themoviedb.org") {
    assert.equal(init.headers.authorization, "Bearer test-tmdb-token", "TMDB debe ir con Bearer");
    const path = url.pathname.replace("/3", "");
    if (path === "/trending/all/week") return reply(list([{ ...movie, media_type: "movie" }, { ...series, media_type: "tv" }]));
    if (path === "/movie/popular" || path === "/movie/top_rated" || path === "/movie/upcoming") return reply(list([movie]));
    if (path === "/tv/popular" || path === "/tv/top_rated") return reply(list([series]));
    if (path === "/discover/movie") {
      assert.equal(url.searchParams.get("with_genres"), "18");
      assert.equal(url.searchParams.get("primary_release_year"), "1999");
      assert.equal(url.searchParams.get("vote_average.gte"), "7");
      return reply(list([movie]));
    }
    if (path === "/discover/tv") return reply(list([series]));
    if (path === "/search/multi") return reply(list([{ ...movie, media_type: "movie" }, { id: 1, media_type: "person", name: "Alguien" }]));
    if (path === "/genre/movie/list") return reply({ genres: [{ id: 18, name: "Drama" }] });
    if (path === "/movie/550/images") {
      assert.equal(url.searchParams.get("include_image_language"), "es,en,null");
      return reply({ logos: [
        { file_path: "/fight-club-en.png", iso_639_1: "en", width: 1200, height: 400, aspect_ratio: 3, vote_average: 9, vote_count: 20 },
        { file_path: "/fight-club-es.png", iso_639_1: "es", width: 1000, height: 350, aspect_ratio: 2.857, vote_average: 7, vote_count: 5 },
      ] });
    }
    if (path === "/tv/1396/images") {
      if (url.searchParams.has("include_image_language")) return reply({ logos: [] });
      assert.equal(url.searchParams.has("language"), false);
      return reply({ logos: [
        { file_path: "/breaking-bad-fr.png", iso_639_1: "fr", width: 1100, height: 380, aspect_ratio: 2.895, vote_average: 8, vote_count: 10 },
      ] });
    }
    if (path === "/movie/550") return reply({
      ...movie, tagline: "La primera regla…", runtime: 139, status: "Released",
      genres: [{ id: 18, name: "Drama" }], imdb_id: "tt0137523",
      credits: {
        cast: [{ id: 819, name: "Edward Norton", character: "El narrador", profile_path: "/en.jpg" }],
        crew: [{ job: "Director", name: "David Fincher" }],
      },
      videos: { results: [{ site: "YouTube", type: "Trailer", official: true, key: "abc123", name: "Tráiler oficial" }] },
      recommendations: list([movie, { ...movie, id: 999, title: "No disponible" }]), similar: list([movie, { ...movie, id: 999, title: "No disponible" }]),
      external_ids: { imdb_id: "tt0137523" },
    });
    if (path === "/tv/1396") return reply({
      ...series, episode_run_time: [49], number_of_seasons: 5, number_of_episodes: 62,
      genres: [{ id: 18, name: "Drama" }, { id: 80, name: "Crimen" }], created_by: [{ name: "Vince Gilligan" }],
      seasons: [{ id: 3572, season_number: 1, name: "Temporada 1", overview: "", poster_path: null, air_date: "2008-01-20", episode_count: 7 }],
      credits: { cast: [], crew: [] }, videos: { results: [] },
      recommendations: list([series]), similar: list([series]), external_ids: {},
    });
    if (path === "/tv/1396/season/1") return reply({
      id: 3572, season_number: 1, name: "Temporada 1", overview: "", poster_path: null, air_date: "2008-01-20",
      episodes: [{ id: 62085, episode_number: 1, season_number: 1, name: "Piloto", overview: "Walter recibe una noticia.", still_path: "/still.jpg", air_date: "2008-01-20", runtime: 58, vote_average: 8.2 }],
    });
    if (path.endsWith("/videos")) return reply({ results: [] });
    return reply({ status_message: "not mocked: " + path }, 404);
  }

  if (url.hostname === "demo.supabase.co") {
    assert.equal(init.headers.apikey, "test-anon-key");
    assert.equal(init.headers.authorization, "Bearer test-anon-key");
    assert.equal(url.pathname, "/rest/v1/playback_sources");
    const tmdbId = url.searchParams.get("tmdb_id") || "";
    const select = url.searchParams.get("select") || "";
    if (select === "tmdb_id" && tmdbId.startsWith("eq.")) {
      const id = Number(tmdbId.slice(3));
      return reply([550, 1396].includes(id) ? [{ tmdb_id: id }] : []);
    }
    if (tmdbId === "eq.550") return reply([
      { id: "a", tmdb_id: 550, media_type: "movie", season_number: null, episode_number: null, server_name: "Servidor 1", language_code: "es-lat", language_label: "Latino", quality: "HD", embed_url: "https://player.example/embed/550", source_type: "embed", priority: 10 },
      { id: "b", tmdb_id: 550, media_type: "movie", season_number: null, episode_number: null, server_name: "Inseguro", language_code: "sub", language_label: "Subtitulado", quality: null, embed_url: "http://inseguro.example/x", source_type: "embed", priority: 20 },
    ]);
    if (tmdbId === "eq.1396") {
      assert.equal(url.searchParams.get("season_number"), "eq.1");
      assert.equal(url.searchParams.get("episode_number"), "eq.1");
      return reply([
        { id: "c", tmdb_id: 1396, media_type: "tv", season_number: 1, episode_number: 1, server_name: "Servidor 1", language_code: "es-lat", language_label: "Latino", quality: "HD", embed_url: "https://player.example/embed/1396/1/1", source_type: "embed", priority: 10 },
      ]);
    }
    if (tmdbId.startsWith("in.")) {
      const type = url.searchParams.get("media_type");
      return reply(type === "eq.movie" ? [{ tmdb_id: 550 }] : [{ tmdb_id: 1396 }]);
    }
    return reply([
      { tmdb_id: 550, media_type: "movie", updated_at: "2026-12-20T00:00:00Z" },
      { tmdb_id: 1396, media_type: "tv", updated_at: "2026-12-21T00:00:00Z" },
      { tmdb_id: 550, media_type: "movie", updated_at: "2026-12-19T00:00:00Z" },
    ]);
  }
  throw new Error(`Fetch no simulado: ${url}`);
};

const indexHtml = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const env = {
  TMDB_ACCESS_TOKEN: "test-tmdb-token",
  SUPABASE_URL: "https://demo.supabase.co",
  SUPABASE_ANON_KEY: "test-anon-key",
  SITE_URL: "https://pelisvidhd.example",
  ASSETS: { fetch: async () => new Response(indexHtml, { headers: { "content-type": "text/html" } }) },
};
const call = (path, envOverride = env) => onRequest({ request: new Request(`https://pelisvidhd.example${path}`), env: envOverride });

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`  ✓ ${name}`); };

// health
{
  const res = await call("/api/health");
  const data = await res.json();
  check("health informa configuración sin exponer claves", () => {
    assert.equal(data.tmdb, true);
    assert.equal(data.supabase, true);
    assert.equal(data.catalog, "supabase-only");
    assert.ok(!JSON.stringify(data).includes("test-"));
  });
}
// home
{
  const data = await (await call("/api/home")).json();
  check("home: solo títulos con fuentes en Supabase", () => {
    assert.equal(data.featured.length, 2);
    assert.ok(data.featured.some((t) => t.id === 550));
    assert.equal(data.movies.length, 1);
    assert.equal(data.series.length, 1);
    assert.equal(data.available.length, 2);
    assert.ok([...data.trending, ...data.movies, ...data.series].every((t) => t.hasSources));
    assert.equal(data.featured.find((t) => t.id === 550).logo.language, "es");
    assert.match(data.featured.find((t) => t.id === 550).logo.url, /fight-club-es\.png$/);
    assert.equal(data.featured.find((t) => t.id === 1396).logo.language, "fr");
  });
}
// catálogo limitado a Supabase, con filtros locales
{
  const data = await (await call("/api/catalog?type=movie&genre=18&year=1999&rating=7&sort=rating")).json();
  check("catálogo: filtra solo títulos disponibles", () => {
    assert.equal(data.totalResults, 1);
    assert.equal(data.results[0].id, 550);
  });
  const empty = await (await call("/api/catalog?type=movie&genre=35")).json();
  check("catálogo: género sin títulos disponibles devuelve vacío", () => assert.equal(empty.totalResults, 0));
  const genres = await (await call("/api/genres?type=tv")).json();
  check("géneros: solo los presentes en el catálogo disponible", () => {
    assert.deepEqual(genres.genres.map((g) => g.name), ["Crimen", "Drama"]);
  });
}
// buscador limitado a Supabase
{
  const data = await (await call("/api/search?q=club")).json();
  check("buscador: encuentra títulos disponibles", () => {
    assert.equal(data.results.length, 1);
    assert.equal(data.results[0].type, "movie");
  });
  const missing = await (await call("/api/search?q=avatar")).json();
  check("buscador: no muestra títulos fuera de Supabase", () => assert.equal(missing.totalResults, 0));
}
// detalle película
{
  const data = await (await call("/api/title?type=movie&id=550")).json();
  check("detalle: reparto, dirección, tráiler y disponibilidad", () => {
    assert.equal(data.directors[0], "David Fincher");
    assert.equal(data.cast[0].name, "Edward Norton");
    assert.equal(data.trailer.key, "abc123");
    assert.equal(data.hasSources, true);
    assert.deepEqual(data.recommendations.map((t) => t.id), [550]);
    assert.deepEqual(data.similar.map((t) => t.id), [550]);
  });
}
// temporada
{
  const data = await (await call("/api/season?id=1396&season=1")).json();
  check("temporada: episodios normalizados", () => assert.equal(data.episodes[0].name, "Piloto"));
  const missingTitle = await call("/api/title?type=movie&id=999");
  const missingTitleData = await missingTitle.json();
  check("detalle: título fuera de Supabase devuelve 404", () => {
    assert.equal(missingTitle.status, 404);
    assert.equal(missingTitleData.error.code, "TITLE_NOT_AVAILABLE");
  });
  const missingSeason = await call("/api/season?id=999&season=1");
  check("temporada: serie fuera de Supabase devuelve 404", () => assert.equal(missingSeason.status, 404));
}
// fuentes película (descarta http)
{
  const data = await (await call("/api/sources?type=movie&id=550")).json();
  check("fuentes: solo HTTPS y agrupables por idioma", () => {
    assert.equal(data.sources.length, 1);
    assert.equal(data.sources[0].language, "Latino");
  });
}
// fuentes episodio
{
  const data = await (await call("/api/sources?type=tv&id=1396&season=1&episode=1")).json();
  check("fuentes: episodio exacto de la serie", () => assert.equal(data.sources[0].server, "Servidor 1"));
}
// SEO de detalle
{
  const res = await call("/pelicula/550-el-club-de-la-pelea");
  const html = await res.text();
  check("SEO detalle: title, canonical, OG y JSON-LD en el HTML", () => {
    assert.match(html, /<title>El club de la pelea \(1999\)/);
    assert.match(html, /rel="canonical" href="https:\/\/pelisvidhd\.example\/pelicula\/550-el-club-de-la-pelea"/);
    assert.match(html, /property="og:type" content="video\.movie"/);
    assert.match(html, /"@type":"Movie"/);
    assert.match(html, /aggregateRating/);
    assert.ok(!html.includes("test-tmdb-token") && !html.includes("test-anon-key"));
  });
  check("cabeceras de seguridad presentes", () => {
    assert.ok(res.headers.get("content-security-policy").includes("frame-src https:"));
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  });
}
// sitemap y robots
{
  const xml = await (await call("/sitemap.xml")).text();
  check("sitemap: base + solo disponibles, sin duplicados", () => {
    assert.match(xml, /<loc>https:\/\/pelisvidhd\.example\/<\/loc>/);
    assert.match(xml, /pelicula\/550-el-club-de-la-pelea/);
    assert.match(xml, /serie\/1396-breaking-bad/);
    assert.equal(xml.match(/550-el-club/g).length, 1);
  });
  const txt = await (await call("/robots.txt")).text();
  check("robots: apunta al sitemap del dominio", () =>
    assert.match(txt, /Sitemap: https:\/\/pelisvidhd\.example\/sitemap\.xml/));
}
// sin configurar: error claro, sin filtrar nada
{
  const res = await call("/api/home", { ASSETS: env.ASSETS });
  const data = await res.json();
  check("sin claves: 503 con las variables que faltan", () => {
    assert.equal(res.status, 503);
    assert.equal(data.error.code, "CATALOG_NOT_CONFIGURED");
    assert.deepEqual(data.error.details.variables, ["TMDB_ACCESS_TOKEN", "SUPABASE_URL", "SUPABASE_ANON_KEY"]);
  });
  const res2 = await call("/api/sources?type=movie&id=550", { TMDB_ACCESS_TOKEN: "x", ASSETS: env.ASSETS });
  const data2 = await res2.json();
  check("sin Supabase: 503 específico de fuentes", () => assert.equal(data2.error.code, "SUPABASE_NOT_CONFIGURED"));
}
// validaciones
{
  const res = await call("/api/catalog?type=libro");
  check("tipo inválido → 400", () => assert.equal(res.status, 400));
  const res2 = await call("/api/search?q=a");
  check("búsqueda corta → 400", () => assert.equal(res2.status, 400));
  const res3 = await call("/ruta-que-no-existe");
  check("ruta desconocida → 404 con shell", () => assert.equal(res3.status, 404));
}

console.log(`\n${passed} comprobaciones OK · ${calls.length} llamadas simuladas a TMDB/Supabase`);
