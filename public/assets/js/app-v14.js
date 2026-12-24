import { icon } from "./icons.js";
import {
  ApiClientError, getCatalog, getGenres, getHome, getSeason, getSources, getTitle, searchTitles,
} from "./api.js";

const app = document.getElementById("app");
const topbar = document.getElementById("topbar");
const searchForm = document.getElementById("search-form");
const searchInput = document.getElementById("search-input");
const searchClear = document.getElementById("search-clear");
const suggestionsBox = document.getElementById("search-suggestions");
const toastEl = document.getElementById("toast");
const menuOpenBtn = document.getElementById("menu-open");
const menuCloseBtn = document.getElementById("menu-close");
const sideMenu = document.getElementById("side-menu");
const drawerBackdrop = document.getElementById("drawer-backdrop");
const mobileSearchBtn = document.getElementById("mobile-search-toggle");
const spotlight = document.getElementById("search-spotlight");
const spotlightInput = document.getElementById("spotlight-input");
const spotlightResults = document.getElementById("spotlight-results");
const toastText = document.getElementById("toast-text");
const toastAction = document.getElementById("toast-action");
const pageBackdrop = document.getElementById("page-backdrop");
let currentPageBackdrop = "";
const hslOf = (r, g, b) => {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
};
const rgbOfHsl = (h, s, l) => {
  const f = (p, q, t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  return [f(p, q, h + 1 / 3), f(p, q, h), f(p, q, h - 1 / 3)].map((v) => Math.round(v * 255));
};
function applyBackdropAccent(R, G, B, src) {
  const st = document.documentElement.style;
  const [h, s0, l0] = hslOf(R, G, B);
  const sat = Math.min(.62, Math.max(.38, s0));
  const light = Math.min(.62, Math.max(.52, l0));
  const acc = `rgb(${rgbOfHsl(h, sat, light)})`;
  const hov = `rgb(${rgbOfHsl(h, sat, Math.min(.72, light + .08))})`;
  const deep = `rgb(${rgbOfHsl(h, sat, Math.max(.4, light - .08))})`;
  const amb = `${R},${G},${B}`;
  st.setProperty("--ambient-rgb", amb);
  st.setProperty("--accent", acc);
  st.setProperty("--accent-2", acc);
  st.setProperty("--accent-strong", acc);
  st.setProperty("--accent-deep", deep);
  st.setProperty("--accent-hover", hov);
  try {
    const cache = JSON.parse(localStorage.getItem("pvh_acc") || "{}");
    cache[src] = [amb, acc, hov, deep];
    const keys = Object.keys(cache);
    if (keys.length > 40) delete cache[keys[0]];
    localStorage.setItem("pvh_acc", JSON.stringify(cache));
  } catch { /* sin almacenamiento */ }
}
function extractBackdropAccent(url) {
  try {
    const cache = JSON.parse(localStorage.getItem("pvh_acc") || "{}");
    const saved = cache[url];
    if (saved) {
      const st = document.documentElement.style;
      st.setProperty("--ambient-rgb", saved[0]);
      st.setProperty("--accent", saved[1]);
      st.setProperty("--accent-2", saved[1]);
      st.setProperty("--accent-strong", saved[1]);
      st.setProperty("--accent-hover", saved[2]);
      st.setProperty("--accent-deep", saved[3] || saved[1]);
      return;
    }
  } catch { /* se extrae de nuevo */ }
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 24;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, 24, 24);
      const data = ctx.getImageData(0, 0, 24, 24).data;
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < data.length; i += 4) {
        const mx = Math.max(data[i], data[i + 1], data[i + 2]);
        const mn = Math.min(data[i], data[i + 1], data[i + 2]);
        if (mx < 40 || mx - mn < 25) continue;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
      }
      if (n > 8) applyBackdropAccent(r / n | 0, g / n | 0, b / n | 0, url);
    } catch { /* sin CORS: queda el acento anterior */ }
  };
  img.src = url;
}
function setPageBackdrop(url) {
  if (!pageBackdrop || !url || url === currentPageBackdrop) return;
  currentPageBackdrop = url;
  extractBackdropAccent(url);
  const layers = [...pageBackdrop.querySelectorAll(".page-backdrop-img")];
  const active = layers.find((img) => img.classList.contains("active")) || layers[0];
  const next = layers.find((img) => img !== active) || layers[1];
  const reveal = () => {
    next.classList.add("active");
    active.classList.remove("active");
    document.body.classList.add("has-page-backdrop");
  };
  next.onload = reveal;
  next.onerror = () => {};
  next.src = url;
  if (next.complete && next.naturalWidth) reveal();
}

let routeController = null;
let heroTimer = null;
let toastTimer = null;

/* ---------------- utilidades ---------------- */
const esc = (value = "") => String(value)
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

const typeLabel = (type) => (type === "tv" ? "Serie" : "Película");
const catalogPath = (type) => (type === "tv" ? "/series" : "/peliculas");

function formatDate(value) {
  if (!value) return "Fecha por confirmar";
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
}
function formatRuntime(minutes) {
  if (!minutes) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h ${m ? `${m} min` : ""}`.trim() : `${m} min`;
}
function toast(message, { actionLabel = null, onAction = null } = {}) {
  toastText.textContent = message;
  toastAction.hidden = !actionLabel;
  toastAction.textContent = actionLabel || "";
  toastAction.onclick = actionLabel ? () => { hideToast(); onAction?.(); } : null;
  toastEl.hidden = false;
  requestAnimationFrame(() => toastEl.classList.add("show"));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, actionLabel ? 5200 : 2800);
}
function hideToast() {
  clearTimeout(toastTimer);
  toastEl.classList.remove("show");
  setTimeout(() => { toastEl.hidden = true; }, 260);
}

/* ---------------- almacenamiento local ---------------- */
const store = {
  read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* modo privado */ }
  },
};
const getFavorites = () => store.read("pelisvidhd:favorites", []);
const isFavorite = (type, id) => getFavorites().some((f) => f.type === type && f.id === id);
function toggleFavorite(title) {
  const favorites = getFavorites();
  const index = favorites.findIndex((f) => f.type === title.type && f.id === title.id);
  if (index >= 0) favorites.splice(index, 1);
  else favorites.unshift({ ...title, savedAt: Date.now() });
  store.write("pelisvidhd:favorites", favorites.slice(0, 200));
  return index < 0;
}
function syncFavoriteButtons(title) {
  const saved = isFavorite(title.type, title.id);
  document.querySelectorAll(`[data-card-fav="${title.type}:${title.id}"]`).forEach((btn) => {
    btn.classList.toggle("saved", saved);
    btn.setAttribute("aria-pressed", String(saved));
    if (btn.classList.contains("card-fav")) {
      btn.innerHTML = icon(saved ? "check" : "bookmark");
      btn.setAttribute("aria-label", `${saved ? "Quitar de" : "Agregar a"} Mi lista: ${title.title}`);
    } else if (btn.closest(".hero-actions")) {
      btn.innerHTML = `${icon(saved ? "check" : "plus")}<span>${saved ? "En mi lista" : "Agregar a mi lista"}</span>`;
    } else {
      btn.innerHTML = `${icon(saved ? "check" : "bookmark")}<span>${saved ? "En mi lista" : "Mi lista"}</span>`;
    }
  });
  const detailBtn = document.getElementById("fav-btn");
  if (detailBtn && location.pathname.startsWith(title.url.split("?")[0])) {
    detailBtn.classList.toggle("saved", saved);
    detailBtn.setAttribute("aria-pressed", String(saved));
    detailBtn.innerHTML = `${icon(saved ? "check" : "bookmark")}<span>${saved ? "En mi lista" : "Mi lista"}</span>`;
  }
  return saved;
}
const getContinue = () => store.read("pelisvidhd:continue", []);
function saveContinue(title, season, episode, progress = null) {
  const previous = getContinue().find((i) => i.type === title.type && i.id === title.id);
  const items = getContinue().filter((i) => !(i.type === title.type && i.id === title.id));
  items.unshift({
    ...title,
    season: season || null,
    episode: episode || null,
    progressPct: progress?.pct ?? previous?.progressPct ?? null,
    progressSeconds: progress?.seconds ?? previous?.progressSeconds ?? null,
    durationSeconds: progress?.duration ?? previous?.durationSeconds ?? null,
    watchedAt: Date.now(),
  });
  store.write("pelisvidhd:continue", items.slice(0, 30));
}
function removeContinue(type, id) {
  store.write("pelisvidhd:continue", getContinue().filter((i) => !(i.type === type && i.id === id)));
}
const getSearchHistory = () => store.read("pelisvidhd:search-history", []);
function saveSearchHistory(query) {
  const clean = query.trim();
  if (clean.length < 2) return;
  const items = [clean, ...getSearchHistory().filter((q) => q.toLowerCase() !== clean.toLowerCase())];
  store.write("pelisvidhd:search-history", items.slice(0, 8));
}
const getPlaybackPrefs = () => store.read("pelisvidhd:playback-prefs", {});
function savePlaybackPrefs(patch) {
  store.write("pelisvidhd:playback-prefs", { ...getPlaybackPrefs(), ...patch });
}

/* ---------------- componentes ---------------- */
function posterImg(title, { eager = false } = {}) {
  if (!title.poster) return `<span class="poster-fallback">${icon(title.type === "tv" ? "tv" : "film")}</span>`;
  return `<img src="${esc(title.posterSmall || title.poster)}" srcset="${esc(title.posterSmall || title.poster)} 342w, ${esc(title.poster)} 500w" sizes="(max-width:760px) 140px, 200px" alt="Póster de ${esc(title.title)}" width="500" height="750" loading="${eager ? "eager" : "lazy"}" decoding="async">`;
}

const cardTitles = new Map();
function rememberCardTitle(title) {
  cardTitles.set(`${title.type}:${title.id}`, title);
}
function card(title, { progress = false } = {}) {
  rememberCardTitle(title);
  const saved = isFavorite(title.type, title.id);
  const href = title.season && title.episode
    ? `${title.url}?temporada=${title.season}&episodio=${title.episode}`
    : title.url;
  const pct = Number.isFinite(title.progressPct) ? Math.max(0, Math.min(100, title.progressPct)) : null;
  return `
  <article class="card">
    <a class="card-link" href="${esc(href)}" aria-label="${esc(title.title)}${title.year ? ` (${title.year})` : ""}, ${typeLabel(title.type).toLowerCase()}">
      <span class="card-poster">
        ${posterImg(title)}
        ${title.rating ? `<span class="card-rating">${icon("star-solid")}${title.rating.toFixed(1)}</span>` : ""}
        <span class="card-type">${typeLabel(title.type)}</span>
        <span class="card-play" aria-hidden="true"><span>${icon("play")}</span></span>
      </span>
      <span class="card-info">
        <h3>${esc(title.title)}</h3>
        <p>${title.year || "—"}${title.season && title.episode ? ` · T${title.season} E${title.episode}` : ""}</p>
        ${progress && pct !== null ? `<span class="card-progress"><span style="width:${pct}%"></span></span>` : ""}
      </span>
    </a>
    <button class="card-fav ${saved ? "saved" : ""}" type="button" data-card-fav="${title.type}:${title.id}"
      aria-pressed="${saved}" aria-label="${saved ? "Quitar de" : "Agregar a"} Mi lista: ${esc(title.title)}">
      ${icon(saved ? "check" : "bookmark")}
    </button>
  </article>`;
}

function continueCard(title) {
  rememberCardTitle(title);
  const href = title.season && title.episode
    ? `${title.url}?temporada=${title.season}&episodio=${title.episode}#reproductor`
    : `${title.url}#reproductor`;
  const pct = Number.isFinite(title.progressPct) ? Math.max(0, Math.min(100, title.progressPct)) : null;
  return `
  <article class="continue-card">
    <a class="continue-link" href="${esc(href)}" aria-label="Continuar viendo ${esc(title.title)}">
      <span class="continue-media">
        ${title.backdropSmall || title.backdrop
          ? `<img src="${esc(title.backdropSmall || title.backdrop)}" alt="" loading="lazy" decoding="async">`
          : posterImg(title)}
        <span class="continue-shade" aria-hidden="true"></span>
        <span class="continue-overlay"><strong>${esc(title.title)}</strong></span>
        ${pct !== null ? `<span class="continue-progress"><span style="width:${pct}%"></span></span>` : ""}
      </span>
      <span class="continue-meta">
        <span>${title.season && title.episode ? `T${title.season} E${title.episode}` : typeLabel(title.type)}</span>
        ${title.year ? `<span>${title.year}</span>` : ""}
        ${title.rating ? `<span class="continue-rating">${icon("star")} ${Number(title.rating).toFixed(1)}</span>` : ""}
        ${pct !== null ? `<span>${Math.round(pct)}%</span>` : ""}
      </span>
    </a>
    <button class="continue-remove" type="button" data-continue-remove="${title.type}:${title.id}"
      aria-label="Quitar ${esc(title.title)} de Continuar viendo">${icon("close")}</button>
  </article>`;
}

function railSection({ title, iconName, items, href, progress = false, wide = false }) {
  if (!items?.length) return "";
  return `
  <section class="row-section" aria-label="${esc(title)}">
    <div class="row-head">
      <h2><span class="row-bar" aria-hidden="true"></span>${esc(title)}</h2>
      ${href ? `<a href="${href}">Ver todo ${icon("chevron-right")}</a>` : ""}
    </div>
    <div class="rail-wrap" data-rail-wrap>
      <button class="rail-arrow rail-prev" type="button" data-rail-prev aria-label="Anterior en ${esc(title)}">${icon("chevron-left")}</button>
      <div class="rail ${wide ? "rail-wide" : ""}" data-rail>
        ${items.map((t) => wide ? continueCard(t) : card(t, { progress })).join("")}
      </div>
      <button class="rail-arrow rail-next" type="button" data-rail-next aria-label="Siguiente en ${esc(title)}">${icon("chevron-right")}</button>
    </div>
  </section>`;
}

function bindRails(root = document) {
  root.querySelectorAll("[data-rail-wrap]:not([data-bound])").forEach((wrap) => {
    wrap.dataset.bound = "1";
    const rail = wrap.querySelector("[data-rail]");
    const prev = wrap.querySelector("[data-rail-prev]");
    const next = wrap.querySelector("[data-rail-next]");
    const update = () => {
      const max = rail.scrollWidth - rail.clientWidth - 4;
      wrap.classList.toggle("can-prev", rail.scrollLeft > 4);
      wrap.classList.toggle("can-next", rail.scrollLeft < max);
      prev.disabled = rail.scrollLeft <= 4;
      next.disabled = rail.scrollLeft >= max;
    };
    prev.addEventListener("click", () => rail.scrollBy({ left: -rail.clientWidth * .82, behavior: "smooth" }));
    next.addEventListener("click", () => rail.scrollBy({ left: rail.clientWidth * .82, behavior: "smooth" }));
    rail.addEventListener("scroll", update, { passive: true });
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startScroll = 0;
    rail.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      dragging = true; moved = false; startX = event.clientX; startScroll = rail.scrollLeft;
    });
    rail.addEventListener("pointermove", (event) => {
      if (!dragging) return;
      const dx = event.clientX - startX;
      if (Math.abs(dx) > 6) {
        moved = true;
        rail.classList.add("dragging");
        rail.scrollLeft = startScroll - dx;
      }
    });
    const stop = () => { dragging = false; rail.classList.remove("dragging"); };
    rail.addEventListener("pointerup", stop);
    rail.addEventListener("pointercancel", stop);
    rail.addEventListener("click", (event) => {
      if (!moved) return;
      event.preventDefault();
      event.stopPropagation();
      moved = false;
    }, true);
    requestAnimationFrame(update);
  });
}

function skeletonGrid(count = 12) {
  return `<div class="skeleton-grid" aria-hidden="true">${"<div class=\"skeleton\"></div>".repeat(count)}</div>`;
}

function errorBox(error, retryLabel = "Reintentar") {
  const missing = error instanceof ApiClientError && error.details?.variables;
  return `
  <div class="error-box" role="alert">
    ${icon("circle-alert")}
    <h2>${missing ? "Falta terminar la configuración" : "Algo salió mal"}</h2>
    <p>${esc(error.message || "Ocurrió un error inesperado.")}</p>
    ${missing ? `<p>Define ${error.details.variables.map((v) => `<code>${esc(v)}</code>`).join(" y ")} en Cloudflare Pages → Settings → Variables and Secrets como secreto cifrado (Encrypt, Production y Preview; o en <code>.dev.vars</code> en local) y vuelve a desplegar.</p>` : ""}
    <button class="btn btn-primary" type="button" data-retry>${icon("history")}${retryLabel}</button>
  </div>`;
}

function bindRetry() {
  app.querySelector("[data-retry]")?.addEventListener("click", () => router(true));
}

function setTitle(title) {
  document.title = title;
}

function updateNav() {
  const path = location.pathname;
  document.querySelectorAll("[data-nav]").forEach((link) => {
    const target = link.dataset.nav;
    const active = target === "/" ? path === "/" : path.startsWith(target)
      || (target === "/peliculas" && path.startsWith("/pelicula/"))
      || (target === "/series" && path.startsWith("/serie/"));
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

/* ---------------- Inicio ---------------- */
async function viewHome(signal) {
  setTitle("PelisVidHD — Películas y series en HD");
  app.innerHTML = `<div class="page">${skeletonGrid(18)}</div>`;
  let home;
  try {
    home = await getHome({ signal });
  } catch (error) {
    if (error.name === "AbortError") return;
    app.innerHTML = `<div class="page">${errorBox(error)}</div>`;
    bindRetry();
    return;
  }
  const featured = home.featured.length ? home.featured : home.trending.slice(0, 5);
  const continueItems = getContinue().filter((t) => t.hasSources);
  if (!featured.length && !home.available.length) {
    app.innerHTML = `
    <div class="page">
      <div class="empty catalog-empty">
        ${icon("film")}
        <h1>El catálogo todavía está vacío</h1>
        <p>Cuando agregues películas o series con servidores activos en Supabase, van a aparecer acá automáticamente.</p>
      </div>
    </div>`;
    return;
  }
  app.innerHTML = `
    <section class="hero" id="hero" aria-label="Destacado"></section>
    <div class="category-picker" id="category-picker">
      <button class="category-btn" type="button" id="category-btn" aria-haspopup="listbox" aria-expanded="false">
        <span class="category-btn-label">${icon("layout-grid")} Todas las categorías</span>
        ${icon("chevron-down")}
      </button>
      <div class="category-panel" id="category-panel" role="listbox" aria-label="Categorías" hidden></div>
    </div>
    ${railSection({ title: "Continuar viendo", iconName: "history", items: continueItems, href: "/mi-lista", progress: true, wide: true })}
    ${railSection({ title: "Agregados recientemente", iconName: "play-circle", items: home.available })}
    ${railSection({ title: "Tendencias del catálogo", iconName: "flame", items: home.trending })}
    ${railSection({ title: "Películas", iconName: "film", items: home.movies, href: "/peliculas" })}
    ${railSection({ title: "Series", iconName: "tv", items: home.series, href: "/series" })}
    ${railSection({ title: "Mejor valoradas", iconName: "star", items: home.topRated })}
    ${railSection({ title: "Próximos estrenos", iconName: "calendar", items: home.upcoming, href: "/peliculas?orden=newest" })}
  `;
  renderHero(featured);
  bindCategoryPicker(signal);
  bindRails(app);
}

async function bindCategoryPicker(signal) {
  const btn = document.getElementById("category-btn");
  const panel = document.getElementById("category-panel");
  if (!btn || !panel) return;
  const baseOptions = [
    { label: "Todas las categorías", href: "/" },
    { label: "Películas", href: "/peliculas" },
    { label: "Series", href: "/series" },
  ];
  let options = baseOptions;
  const draw = () => {
    panel.innerHTML = options.map((option) => `
      <a href="${esc(option.href)}" role="option">${esc(option.label)}${option.count ? `<small>${option.count}</small>` : ""}</a>`).join("");
  };
  draw();
  btn.addEventListener("click", () => {
    const opening = panel.hidden;
    panel.hidden = !opening;
    btn.setAttribute("aria-expanded", String(opening));
    btn.classList.toggle("open", opening);
  });
  document.addEventListener("click", (event) => {
    if (!document.getElementById("category-picker")?.contains(event.target)) {
      panel.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      btn.classList.remove("open");
    }
  });
  try {
    const [movies, series] = await Promise.all([
      getGenres("movie", { signal }).catch(() => ({ genres: [] })),
      getGenres("tv", { signal }).catch(() => ({ genres: [] })),
    ]);
    const merged = new Map();
    for (const genre of movies.genres || []) {
      merged.set(genre.id, { label: genre.name, href: `/peliculas?genero=${genre.id}`, count: genre.count || 0 });
    }
    for (const genre of series.genres || []) {
      const current = merged.get(genre.id);
      if (current) current.count += genre.count || 0;
      else merged.set(genre.id, { label: genre.name, href: `/series?genero=${genre.id}`, count: genre.count || 0 });
    }
    options = [...baseOptions, ...[...merged.values()].sort((a, b) => a.label.localeCompare(b.label, "es"))];
    draw();
  } catch { /* quedan las opciones base */ }
}

function renderHero(featured) {
  const hero = document.getElementById("hero");
  if (!hero || !featured.length) return;
  let index = 0;
  let paused = false;
  let touchX = null;
  const duration = 7000;

  const draw = () => {
    const t = featured[index];
    rememberCardTitle(t);
    setPageBackdrop(t.backdrop);
    const saved = isFavorite(t.type, t.id);
    hero.innerHTML = `
      <div class="hero-media">
        <img src="${esc(t.backdrop)}" srcset="${esc(t.backdropSmall || t.backdrop)} 780w, ${esc(t.backdrop)} 1280w" sizes="100vw" alt="" fetchpriority="high" decoding="async">
      </div>
      <div class="hero-content">
        <span class="hero-kicker">${typeLabel(t.type)}</span>
        ${t.logo?.url
          ? `<h1 class="hero-title-logo"><span class="sr-only">${esc(t.title)}</span><img src="${esc(t.logo.url)}"${t.logo.srcset ? ` srcset="${esc(t.logo.srcset)}" sizes="(max-width:760px) 86vw, 680px"` : ""} alt="${esc(t.title)}" decoding="async"></h1>`
          : `<h1>${esc(t.title)}</h1>`}
        <div class="meta-line">
          ${t.rating ? `<span class="rating">${icon("star-solid")}${t.rating.toFixed(1)}</span>` : ""}
          ${t.year ? `<span>${t.year}</span>` : ""}
          <span class="meta-dot" aria-hidden="true">·</span>
        </div>
        <p class="hero-overview">${esc(t.overview || "Descubre todos los detalles, el reparto y el tráiler oficial.")}</p>
        <div class="hero-actions">
          <a class="btn btn-primary" href="${esc(t.url)}#reproductor">${icon("play")} Ver ahora</a>
          <button class="btn btn-ghost hero-list-btn ${saved ? "saved" : ""}" type="button" data-card-fav="${t.type}:${t.id}" aria-pressed="${saved}">
            ${icon(saved ? "check" : "plus")}<span>${saved ? "En mi lista" : "Agregar a mi lista"}</span>
          </button>
        </div>
      </div>
      <div class="hero-dots" role="tablist" aria-label="Destacados">
        ${featured.map((_, i) => `
          <button type="button" data-hero="${i}" class="${i === index ? "active" : ""}" aria-label="Destacado ${i + 1}">
            ${i === index ? `<span class="hero-progress" style="animation-duration:${duration}ms"></span>` : ""}
          </button>`).join("")}
      </div>`;
    hero.classList.toggle("paused", paused);
    hero.querySelectorAll("[data-hero]").forEach((btn) => btn.addEventListener("click", () => {
      index = Number(btn.dataset.hero);
      draw();
      restart();
    }));
  };

  const step = (delta) => {
    index = (index + delta + featured.length) % featured.length;
    draw();
    restart();
  };
  const restart = () => {
    clearInterval(heroTimer);
    if (featured.length > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      heroTimer = setInterval(() => {
        if (!document.getElementById("hero")) { clearInterval(heroTimer); return; }
        if (!paused && !document.hidden) step(1);
      }, duration);
    }
  };
  const setPaused = (value) => {
    paused = value;
    hero.classList.toggle("paused", paused);
  };
  hero.addEventListener("mouseenter", () => setPaused(true));
  hero.addEventListener("mouseleave", () => setPaused(false));
  hero.addEventListener("focusin", () => setPaused(true));
  hero.addEventListener("focusout", () => setPaused(false));
  hero.addEventListener("touchstart", (event) => {
    touchX = event.touches[0].clientX;
    setPaused(true);
  }, { passive: true });
  hero.addEventListener("touchend", (event) => {
    const endX = event.changedTouches[0].clientX;
    if (touchX !== null && Math.abs(endX - touchX) > 48) step(endX < touchX ? 1 : -1);
    touchX = null;
    setTimeout(() => setPaused(false), 1200);
  }, { passive: true });

  draw();
  restart();
}

/* ---------------- Catálogo ---------------- */
async function viewCatalog(type, params, signal) {
  const isMovie = type === "movie";
  setTitle(`${isMovie ? "Películas" : "Series"} — PelisVidHD`);
  const state = {
    genre: params.get("genero") || "",
    year: params.get("ano") || "",
    rating: params.get("puntuacion") || "",
    sort: params.get("orden") || "popularity",
    page: 1,
  };
  const years = [];
  for (let y = new Date().getFullYear() + 1; y >= 1950; y--) years.push(y);
  app.innerHTML = `
  <div class="page">
    <div class="page-head">
      <h1>${isMovie ? "Películas" : "Series"}</h1>
      <p>Solo aparecen los títulos disponibles en PelisVidHD. La información, las imágenes y las puntuaciones vienen de TMDB.</p>
    </div>
    <div class="catalog-toolbar">
      <button class="btn btn-ghost filters-open" type="button" id="filters-open" aria-controls="filters" aria-expanded="false">
        ${icon("filter")} Filtros <span class="filter-count" id="filter-count" hidden></span>
      </button>
      <button class="btn btn-ghost filters-clear" type="button" id="filters-clear">${icon("close")} Limpiar todo</button>
    </div>
    <div class="filters-backdrop" id="filters-backdrop" hidden></div>
    <form class="filters" id="filters" aria-label="Filtros del catálogo">
      <div class="filters-head">
        <strong>${icon("filter")} Filtros</strong>
        <button class="icon-btn" type="button" id="filters-close" aria-label="Cerrar filtros">${icon("close")}</button>
      </div>
      <div class="field">
        <label for="f-genre">${icon("layout-grid")} Género</label>
        <select id="f-genre" name="genero"><option value="">Todos los géneros</option></select>
      </div>
      <div class="field">
        <label for="f-year">${icon("calendar")} Año</label>
        <select id="f-year" name="ano">
          <option value="">Todos los años</option>
          ${years.map((y) => `<option value="${y}" ${String(y) === state.year ? "selected" : ""}>${y}</option>`).join("")}
        </select>
      </div>
      <div class="field">
        <label for="f-rating">${icon("star")} Puntuación mínima</label>
        <select id="f-rating" name="puntuacion">
          <option value="">Cualquiera</option>
          ${[9, 8, 7, 6, 5].map((r) => `<option value="${r}" ${String(r) === state.rating ? "selected" : ""}>${r}+ / 10</option>`).join("")}
        </select>
      </div>
      <div class="field">
        <label for="f-sort">${icon("filter")} Ordenar por</label>
        <select id="f-sort" name="orden">
          <option value="popularity" ${state.sort === "popularity" ? "selected" : ""}>Popularidad</option>
          <option value="rating" ${state.sort === "rating" ? "selected" : ""}>Puntuación</option>
          <option value="newest" ${state.sort === "newest" ? "selected" : ""}>Más recientes</option>
          <option value="oldest" ${state.sort === "oldest" ? "selected" : ""}>Más antiguas</option>
          <option value="title" ${state.sort === "title" ? "selected" : ""}>Título A–Z</option>
        </select>
      </div>
      <div class="filters-actions">
        <button class="btn btn-ghost" type="button" id="filters-clear-sheet">${icon("close")} Limpiar todo</button>
        <button class="btn btn-primary" type="button" id="filters-apply">${icon("check")} Ver resultados</button>
      </div>
    </form>
    <p class="results-count" id="results-count" aria-live="polite"></p>
    <div id="catalog-results">${skeletonGrid()}</div>
    <div class="load-more" id="load-more" hidden>
      <button class="btn btn-ghost" type="button" id="load-more-btn">${icon("plus")} Cargar más</button>
    </div>
  </div>`;

  const resultsEl = document.getElementById("catalog-results");
  const countEl = document.getElementById("results-count");
  const loadMoreWrap = document.getElementById("load-more");
  const loadMoreBtn = document.getElementById("load-more-btn");
  let totalPages = 1;
  let loading = false;

  try {
    const { genres } = await getGenres(type, { signal });
    const select = document.getElementById("f-genre");
    if (select) {
      select.innerHTML = `<option value="">Todos los géneros</option>` +
        genres.map((g) => `<option value="${g.id}" ${String(g.id) === state.genre ? "selected" : ""}>${esc(g.name)}${g.count ? ` (${g.count})` : ""}</option>`).join("");
    }
  } catch { /* el filtro de género queda vacío si TMDB falla */ }

  async function load(append = false) {
    if (loading) return;
    loading = true;
    loadMoreBtn.disabled = true;
    if (!append) resultsEl.innerHTML = skeletonGrid();
    try {
      const data = await getCatalog({ type, ...state }, { signal });
      totalPages = data.totalPages;
      countEl.textContent = data.totalResults
        ? `${data.totalResults.toLocaleString("es-ES")} ${isMovie ? "películas" : "series"} encontradas`
        : "";
      const cards = data.results.map((t) => card(t)).join("");
      if (append) {
        resultsEl.querySelector(".grid")?.insertAdjacentHTML("beforeend", cards);
      } else if (data.results.length) {
        resultsEl.innerHTML = `<div class="grid">${cards}</div>`;
      } else {
        resultsEl.innerHTML = `<div class="empty">${icon("search")}<h2>Sin resultados</h2><p>Ningún título disponible coincide con esos filtros. Probá con otro género o año.</p></div>`;
      }
      loadMoreWrap.hidden = state.page >= totalPages || !data.results.length;
    } catch (error) {
      if (error.name === "AbortError") return;
      resultsEl.innerHTML = errorBox(error);
      bindRetry();
      loadMoreWrap.hidden = true;
    } finally {
      loading = false;
      loadMoreBtn.disabled = false;
    }
  }

  const filtersEl = document.getElementById("filters");
  const filtersBackdrop = document.getElementById("filters-backdrop");
  const filterCountEl = document.getElementById("filter-count");
  const updateFilterCount = () => {
    const count = [state.genre, state.year, state.rating, state.sort !== "popularity" ? state.sort : ""]
      .filter(Boolean).length;
    filterCountEl.hidden = !count;
    filterCountEl.textContent = count ? String(count) : "";
  };
  const openFilters = () => {
    filtersEl.classList.add("open");
    filtersBackdrop.hidden = false;
    document.body.classList.add("filters-open-body");
    document.getElementById("filters-open")?.setAttribute("aria-expanded", "true");
  };
  const closeFilters = () => {
    filtersEl.classList.remove("open");
    filtersBackdrop.hidden = true;
    document.body.classList.remove("filters-open-body");
    document.getElementById("filters-open")?.setAttribute("aria-expanded", "false");
  };
  const clearFilters = () => {
    state.genre = ""; state.year = ""; state.rating = ""; state.sort = "popularity"; state.page = 1;
    filtersEl.querySelector('[name="genero"]').value = "";
    filtersEl.querySelector('[name="ano"]').value = "";
    filtersEl.querySelector('[name="puntuacion"]').value = "";
    filtersEl.querySelector('[name="orden"]').value = "popularity";
    history.replaceState(null, "", catalogPath(type));
    updateFilterCount();
    load(false);
    toast("Filtros limpiados");
  };
  document.getElementById("filters-open").addEventListener("click", openFilters);
  document.getElementById("filters-close").addEventListener("click", closeFilters);
  document.getElementById("filters-apply").addEventListener("click", closeFilters);
  filtersBackdrop.addEventListener("click", closeFilters);
  document.getElementById("filters-clear").addEventListener("click", clearFilters);
  document.getElementById("filters-clear-sheet").addEventListener("click", clearFilters);
  updateFilterCount();

  filtersEl.addEventListener("change", (event) => {
    const form = new FormData(event.currentTarget);
    state.genre = form.get("genero") || "";
    state.year = form.get("ano") || "";
    state.rating = form.get("puntuacion") || "";
    state.sort = form.get("orden") || "popularity";
    state.page = 1;
    const query = new URLSearchParams();
    if (state.genre) query.set("genero", state.genre);
    if (state.year) query.set("ano", state.year);
    if (state.rating) query.set("puntuacion", state.rating);
    if (state.sort !== "popularity") query.set("orden", state.sort);
    history.replaceState(null, "", `${catalogPath(type)}${query.toString() ? `?${query}` : ""}`);
    updateFilterCount();
    load(false);
  });
  loadMoreBtn.addEventListener("click", () => { state.page += 1; load(true); });
  await load(false);
}

/* ---------------- Buscador ---------------- */
async function viewSearch(params, signal) {
  setTitle("Buscar — PelisVidHD");
  const query = (params.get("q") || "").trim();
  const type = ["movie", "tv"].includes(params.get("tipo")) ? params.get("tipo") : "all";
  app.innerHTML = `
  <div class="page">
    <div class="page-head">
      <h1>Buscar</h1>
      <p>${query ? `Resultados para “${esc(query)}” dentro del catálogo disponible.` : "Escribí en el buscador superior para encontrar películas y series disponibles."}</p>
    </div>
    <div class="type-tabs" role="tablist" aria-label="Tipo de resultado">
      ${[["all", "Todo", "layout-grid"], ["movie", "Películas", "film"], ["tv", "Series", "tv"]]
        .map(([value, label, ic]) => `<button type="button" role="tab" data-type="${value}" class="${type === value ? "active" : ""}" aria-selected="${type === value}">${icon(ic)}${label}</button>`).join("")}
    </div>
    <p class="results-count" id="results-count" aria-live="polite"></p>
    <div id="search-results">${query ? skeletonGrid() : `<div class="empty">${icon("search")}<h2>¿Qué querés ver hoy?</h2><p>Buscá por título dentro del catálogo disponible y entrá directo a la ficha con tráiler, reparto y servidores.</p></div>`}</div>
    <div class="load-more" id="load-more" hidden>
      <button class="btn btn-ghost" type="button" id="load-more-btn">${icon("plus")} Cargar más</button>
    </div>
  </div>`;

  app.querySelectorAll("[data-type]").forEach((btn) => btn.addEventListener("click", () => {
    const next = new URLSearchParams();
    if (query) next.set("q", query);
    if (btn.dataset.type !== "all") next.set("tipo", btn.dataset.type);
    navigate(`/buscar${next.toString() ? `?${next}` : ""}`);
  }));
  if (!query) return;

  const resultsEl = document.getElementById("search-results");
  const countEl = document.getElementById("results-count");
  const loadMoreWrap = document.getElementById("load-more");
  const loadMoreBtn = document.getElementById("load-more-btn");
  let page = 1;
  let totalPages = 1;

  async function load(append = false) {
    loadMoreBtn.disabled = true;
    try {
      const data = await searchTitles({ q: query, type, page }, { signal });
      totalPages = data.totalPages;
      countEl.textContent = data.totalResults ? `${data.totalResults.toLocaleString("es-ES")} resultados` : "";
      const cards = data.results.map((t) => card(t)).join("");
      if (append) resultsEl.querySelector(".grid")?.insertAdjacentHTML("beforeend", cards);
      else if (data.results.length) resultsEl.innerHTML = `<div class="grid">${cards}</div>`;
      else resultsEl.innerHTML = `<div class="empty">${icon("search")}<h2>Sin resultados para “${esc(query)}”</h2><p>Ese título todavía no está disponible en PelisVidHD, o está cargado con otro nombre.</p></div>`;
      loadMoreWrap.hidden = page >= totalPages || !data.results.length;
    } catch (error) {
      if (error.name === "AbortError") return;
      resultsEl.innerHTML = errorBox(error);
      bindRetry();
    } finally {
      loadMoreBtn.disabled = false;
    }
  }
  loadMoreBtn.addEventListener("click", () => { page += 1; load(true); });
  await load(false);
}

/* ---------------- Detalle + reproductor ---------------- */
async function viewDetail(type, id, params, signal) {
  app.innerHTML = `<div class="page">${skeletonGrid(6)}</div>`;
  let detail;
  try {
    detail = await getTitle(type, id, { signal });
  } catch (error) {
    if (error.name === "AbortError") return;
    setTitle("No encontrado — PelisVidHD");
    app.innerHTML = `<div class="page">${errorBox(error)}</div>`;
    bindRetry();
    return;
  }
  setTitle(`${detail.title}${detail.year ? ` (${detail.year})` : ""} — Ver ${typeLabel(type).toLowerCase()} en PelisVidHD`);
  setPageBackdrop(detail.backdrop);
  if (location.pathname !== detail.url) history.replaceState(null, "", `${detail.url}${location.search}${location.hash}`);

  const isTv = type === "tv";
  const runtime = formatRuntime(detail.runtime);
  const saved = isFavorite(type, id);
  app.innerHTML = `
  <article class="detail-v13">
    <section class="player-top" id="reproductor" aria-label="Reproductor">
      <div id="player-zone"></div>
    </section>

    <div class="detail-info-v13">
      <div class="detail-poster-v13" style="view-transition-name:poster">${posterImg(detail, { eager: true })}</div>
      <div class="detail-main-v13">
        ${detail.logo
          ? `<h1 class="detail-logo-v13"><span class="sr-only">${esc(detail.title)}</span><img src="${esc(detail.logo.url)}" ${detail.logo.srcset ? `srcset="${esc(detail.logo.srcset)}" sizes="(max-width:760px) 80vw, 520px"` : ""} alt="${esc(detail.title)}" decoding="async"></h1>`
          : `<h1 class="detail-title-v13">${esc(detail.title)}</h1>`}
        ${detail.genres.length ? `<p class="detail-genres-v13">${detail.genres.map((g) => esc(g.name)).join(" · ")}</p>` : ""}
        <p class="detail-meta-v13">
          ${detail.year ? `<span>${detail.year}</span>` : ""}
          ${runtime ? `<span>${runtime}${isTv ? " por episodio" : ""}</span>` : ""}
          ${detail.certification ? `<span class="cert-badge">+${esc(String(detail.certification).replace(/^\+/, ""))}</span>` : ""}
          ${detail.rating ? `<span class="rating">${icon("star-solid")} ${detail.rating.toFixed(1)}</span>` : ""}
          ${isTv && detail.seasonsCount ? `<span>${detail.seasonsCount} temporada${detail.seasonsCount > 1 ? "s" : ""}</span>` : ""}
        </p>
        <button class="fav-circle ${saved ? "saved" : ""}" type="button" id="fav-btn" aria-pressed="${saved}" aria-label="${saved ? "Quitar de mi lista" : "Agregar a mi lista"}">
          ${icon(saved ? "check" : "plus")}
        </button>
        <p class="detail-overview-v13">${esc(detail.overview || "Sinopsis no disponible en TMDB para este título.")}</p>
        <dl class="facts-v13">
          <div><dt>TMDB</dt><dd>${detail.id}</dd></div>
          <div><dt>IMDb</dt><dd>${detail.imdbId ? `<a href="https://www.imdb.com/title/${esc(detail.imdbId)}/" target="_blank" rel="noopener noreferrer">${esc(detail.imdbId)}</a>` : "—"}</dd></div>
          <div><dt>País</dt><dd>${esc(detail.countries?.join(", ") || "—")}</dd></div>
          <div><dt>Dirección / Creadores</dt><dd>${esc([...(detail.directors || []), ...(detail.creators || [])].join(", ") || "—")}</dd></div>
          <div><dt>Plataformas</dt><dd>${esc(detail.providers?.join(", ") || "—")}</dd></div>
        </dl>
      </div>
    </div>

    <div class="detail-body">
      ${isTv ? `
      <section class="section" id="episodios" aria-label="Temporadas y episodios">
        <h2>${icon("layers")} Temporadas y episodios</h2>
        <div id="seasons-zone"></div>
      </section>` : ""}

      <div class="detail-tabs" role="tablist" aria-label="Secciones de la ficha">
        <button type="button" role="tab" class="detail-tab active" data-tab="cast" aria-selected="true">${icon("users")} Reparto</button>
        <button type="button" role="tab" class="detail-tab" data-tab="trailer" aria-selected="false">${icon("clapperboard")} Trailer</button>
        <button type="button" role="tab" class="detail-tab" data-tab="reviews" aria-selected="false">${icon("captions")} Opiniones</button>
      </div>

      <section class="section detail-panel" data-panel="cast" aria-label="Reparto">
        <div class="row-head"><span class="row-bar"></span><h2>Reparto</h2></div>
        <p class="section-sub">Actores y personajes</p>
        ${detail.cast.length ? `<div class="cast-rail">
          ${detail.cast.map((p) => `
            <div class="cast-card">
              ${p.profile ? `<img src="${esc(p.profile)}" alt="${esc(p.name)}" width="185" height="278" loading="lazy" decoding="async">` : `<span class="poster-fallback">${icon("users")}</span>`}
              <strong>${esc(p.name)}</strong>
              ${p.character ? `<span>${esc(p.character)}</span>` : ""}
            </div>`).join("")}
        </div>` : `<p class="section-sub">TMDB no registra reparto para este título.</p>`}
      </section>

      <section class="section detail-panel" data-panel="trailer" aria-label="Tráiler" hidden>
        <div class="row-head"><span class="row-bar"></span><h2>Trailer</h2></div>
        ${detail.trailer ? `<div class="trailer-shell" id="trailer-shell">
          <button class="player-facade" type="button" id="trailer-play" aria-label="Reproducir tráiler de ${esc(detail.title)}">
            <img src="https://i.ytimg.com/vi/${esc(detail.trailer.key)}/hqdefault.jpg" alt="" loading="lazy" decoding="async">
            <span class="play-big">${icon("play")}</span>
            <span class="facade-label">${esc(detail.trailer.name || "Ver tráiler")}</span>
          </button>
        </div>` : `<p class="section-sub">TMDB no registra tráiler para este título.</p>`}
      </section>

      <section class="section detail-panel" data-panel="reviews" aria-label="Opiniones" hidden>
        <div class="row-head"><span class="row-bar"></span><h2>Opiniones</h2></div>
        ${detail.reviews?.length ? `<div class="reviews-list">
          ${detail.reviews.map((r) => `
            <article class="review-card">
              <header><strong>${esc(r.author)}</strong>
                ${r.rating ? `<span class="rating">${icon("star-solid")} ${Number(r.rating).toFixed(1)}</span>` : ""}
                ${r.date ? `<time>${formatDate(r.date.slice(0, 10))}</time>` : ""}
              </header>
              <p>${esc(r.content.length > 700 ? `${r.content.slice(0, 700)}…` : r.content)}</p>
            </article>`).join("")}
        </div>` : `<p class="section-sub">TMDB todavía no registra opiniones para este título.</p>`}
      </section>

      ${detail.recommendations.length ? `
      <section class="section" aria-label="Recomendados">
        <div class="row-head"><h2>Recomendados</h2></div>
        <div class="recommended-grid">${detail.recommendations.slice(0, 16).map((t) => card(t)).join("")}</div>
      </section>` : ""}
      ${railSection({ title: "Títulos similares", iconName: "layout-grid", items: detail.similar })}
    </div>
  </article>`;


  rememberCardTitle(detail);
  document.getElementById("fav-btn").addEventListener("click", () => {
    const nowSaved = toggleFavorite(detail);
    syncFavoriteButtons(detail);
    toast(nowSaved ? "Añadido a tu lista" : "Quitado de tu lista", {
      actionLabel: "Deshacer",
      onAction: () => { toggleFavorite(detail); syncFavoriteButtons(detail); },
    });
  });
  document.querySelectorAll(".detail-tab").forEach((tab) => tab.addEventListener("click", () => {
    document.querySelectorAll(".detail-tab").forEach((t) => {
      t.classList.toggle("active", t === tab);
      t.setAttribute("aria-selected", String(t === tab));
    });
    document.querySelectorAll(".detail-panel").forEach((panel) => {
      panel.hidden = panel.dataset.panel !== tab.dataset.tab;
    });
  }));
  document.getElementById("trailer-play")?.addEventListener("click", () => {
    document.getElementById("trailer-shell").innerHTML =
      `<iframe src="https://www.youtube-nocookie.com/embed/${esc(detail.trailer.key)}?autoplay=1&rel=0" title="Tráiler de ${esc(detail.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  });

  bindRails(app);
  const player = createPlayer(detail, signal);
  if (isTv) {
    const season = Math.max(0, Number(params.get("temporada")) || detail.seasons[0]?.seasonNumber || 1);
    const episode = Math.max(1, Number(params.get("episodio")) || 1);
    await player.setEpisode(season, episode, { scroll: false });
    renderSeasons(detail, player, signal);
  } else {
    await player.loadSources();
  }
  if (location.hash === "#reproductor") {
    document.getElementById("reproductor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

/* ---------------- Reproductor ---------------- */
function serverFavicon(url) {
  try {
    const host = new URL(url).hostname;
    return `<img class="server-favicon" src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32" alt="" width="16" height="16" loading="lazy" decoding="async" onerror="this.remove()">`;
  } catch { return ""; }
}
function createPlayer(detail, signal) {
  const zone = document.getElementById("player-zone");
  let season = 1;
  let episode = 1;
  let sources = [];
  let selected = null;
  let selectedLanguage = null;
  let loadingSourceId = null;
  let playToken = 0;
  let hlsInstance = null;

  const warningDismissed = (() => {
    try { return localStorage.getItem("pelisvidhd:server-warning") === "off"; } catch { return false; }
  })();
  zone.innerHTML = `
    <div class="player-card" id="player-card">
      <div class="player-shell" id="player-shell"></div>
      <div class="source-panel" id="source-panel" aria-live="polite"></div>
      ${warningDismissed ? "" : `
      <div class="server-warning" role="note">
        ${icon("shield-check")}
        <p>Estos servidores son externos y pueden mostrar anuncios. Para una mejor experiencia, usa <strong>Brave</strong> o instala <strong>uBlock Origin</strong>.</p>
        <button type="button" id="warning-close" aria-label="Cerrar aviso">${icon("close")}</button>
      </div>`}
      <div class="player-toolbar">
        <button class="btn btn-ghost" type="button" id="next-episode" hidden>${icon("chevron-right")}<span>Siguiente episodio</span></button>
        <span class="player-toolbar-spacer"></span>
        <button class="player-tool" type="button" id="player-share" aria-label="Compartir">${icon("share")}</button>
        <button class="player-tool" type="button" id="lights-toggle" aria-pressed="false" aria-label="Apagar las luces">${icon("eye")}</button>
        <button class="player-tool" type="button" id="player-full" aria-label="Pantalla completa">${wpIcon("full")}</button>
      </div>
    </div>`;
  const shell = zone.querySelector("#player-shell");
  const panel = zone.querySelector("#source-panel");
  const nextBtn = zone.querySelector("#next-episode");
  let nextEpisode = null;
  zone.querySelector("#warning-close")?.addEventListener("click", (event) => {
    try { localStorage.setItem("pelisvidhd:server-warning", "off"); } catch { /* sin almacenamiento */ }
    event.currentTarget.closest(".server-warning")?.remove();
  });
  zone.querySelector("#player-share").addEventListener("click", async () => {
    const shareData = { title: `${detail.title} — PelisVidHD`, text: detail.overview?.slice(0, 140) || detail.title, url: location.href };
    try {
      if (navigator.share) await navigator.share(shareData);
      else { await navigator.clipboard.writeText(location.href); toast("Enlace copiado"); }
    } catch { /* el usuario canceló */ }
  });
  zone.querySelector("#lights-toggle").addEventListener("click", (event) => {
    const active = document.body.classList.toggle("lights-off");
    event.currentTarget.setAttribute("aria-pressed", String(active));
    event.currentTarget.setAttribute("aria-label", active ? "Encender las luces" : "Apagar las luces");
    if (active) document.getElementById("reproductor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  zone.querySelector("#player-full").addEventListener("click", () => {
    const card = zone.querySelector("#player-card");
    if (document.fullscreenElement) document.exitFullscreen?.();
    else card.requestFullscreen?.() || card.webkitRequestFullscreen?.();
  });
  nextBtn.addEventListener("click", async () => {
    if (!nextEpisode) return;
    await api.setEpisode(nextEpisode.season, nextEpisode.episode);
    toast(`Temporada ${nextEpisode.season} · Episodio ${nextEpisode.episode}`);
  });

  function facade() {
    playToken++;
    loadingSourceId = null;
    destroyHls();
    const label = detail.type === "tv"
      ? `${detail.title} · Temporada ${season}, episodio ${episode}`
      : detail.title;
    shell.innerHTML = `
      <button class="player-facade" type="button" id="player-play" aria-label="Reproducir ${esc(label)}">
        ${detail.backdrop ? `<img src="${esc(detail.backdrop)}" alt="" decoding="async">` : ""}
        <span class="play-big">${icon("play")}</span>
        <span class="facade-label">${esc(label)}${selected ? ` · ${esc(selected.server)} · ${esc(selected.language)}` : ""}</span>
      </button>`;
    shell.querySelector("#player-play").addEventListener("click", play);
  }

  function showPlayerSpinner() {
    shell.querySelector(".player-loading")?.remove();
    shell.insertAdjacentHTML("beforeend", `
      <div class="player-loading" role="status" aria-live="polite">
        <span class="spinner" aria-hidden="true"></span>
        <span>Cargando servidor…</span>
      </div>`);
  }

  function hidePlayerSpinner(token) {
    if (token !== playToken || loadingSourceId === null) return;
    loadingSourceId = null;
    shell.querySelector(".player-loading")?.remove();
    renderPanel();
  }

  function destroyHls() {
    if (hlsInstance) { hlsInstance.destroy(); hlsInstance = null; }
  }

  async function play() {
    if (!selected) return;
    const token = ++playToken;
    loadingSourceId = selected.id;
    renderPanel();
    saveContinue(detail, detail.type === "tv" ? season : null, detail.type === "tv" ? episode : null);
    const url = selected.url;
    const isHls = selected.sourceType === "hls" || /\.m3u8(\?|$)/i.test(url);
    const isDirect = selected.sourceType === "direct" || /\.(mp4|webm|mov)(\?|$)/i.test(url);
    if (isHls || isDirect) {
      shell.innerHTML = `<video controls autoplay playsinline ${detail.backdrop ? `poster="${esc(detail.backdrop)}"` : ""} aria-label="${esc(detail.title)}"></video>`;
      showPlayerSpinner();
      const video = shell.querySelector("video");
      const done = () => hidePlayerSpinner(token);
      let lastProgressSave = 0;
      video.addEventListener("loadedmetadata", () => {
        const saved = getContinue().find((i) => i.type === detail.type && i.id === detail.id
          && (detail.type !== "tv" || (i.season === season && i.episode === episode)));
        if (saved?.progressSeconds > 10 && saved.progressPct < 95
          && saved.progressSeconds < video.duration - 15) {
          video.currentTime = saved.progressSeconds;
          toast("Continuando donde ibas");
        }
      }, { once: true });
      video.addEventListener("timeupdate", () => {
        if (!video.duration || Date.now() - lastProgressSave < 5000) return;
        lastProgressSave = Date.now();
        saveContinue(detail, detail.type === "tv" ? season : null, detail.type === "tv" ? episode : null, {
          pct: (video.currentTime / video.duration) * 100,
          seconds: video.currentTime,
          duration: video.duration,
        });
      });
      video.addEventListener("ended", () => {
        saveContinue(detail, detail.type === "tv" ? season : null, detail.type === "tv" ? episode : null, {
          pct: 100, seconds: video.duration || null, duration: video.duration || null,
        });
        if (nextEpisode) {
          toast("Episodio terminado", {
            actionLabel: "Siguiente episodio",
            onAction: () => api.setEpisode(nextEpisode.season, nextEpisode.episode),
          });
        }
      });
      video.addEventListener("canplay", done, { once: true });
      video.addEventListener("playing", done, { once: true });
      video.addEventListener("error", done, { once: true });
      setTimeout(done, 20000);
      if (isHls && !video.canPlayType("application/vnd.apple.mpegurl")) {
        try {
          await loadHlsJs();
          if (token !== playToken) return;
          if (window.Hls?.isSupported()) {
            hlsInstance = new window.Hls();
            hlsInstance.on(window.Hls.Events.MANIFEST_PARSED, () => {
              video.play().catch(() => {});
            });
            hlsInstance.on(window.Hls.Events.ERROR, (_event, data) => {
              if (data?.fatal) done();
            });
            hlsInstance.loadSource(url);
            hlsInstance.attachMedia(video);
            return;
          }
        } catch { /* cae al src directo */ }
      }
      video.src = url;
      video.play().catch(() => {});
      return;
    }
    shell.innerHTML = `<iframe src="${esc(url)}" title="Reproductor de ${esc(detail.title)} en ${esc(selected.server)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    showPlayerSpinner();
    const iframe = shell.querySelector("iframe");
    iframe.addEventListener("load", () => hidePlayerSpinner(token), { once: true });
    setTimeout(() => hidePlayerSpinner(token), 20000);
  }

  function renderPanel() {
    if (!sources.length) {
      panel.innerHTML = `
        <div class="no-sources">${icon("database")}
          <div><strong>Todavía no hay servidores para este ${detail.type === "tv" ? "episodio" : "título"}.</strong><br>
          Añade una fila en la tabla <code>playback_sources</code> de Supabase con <code>tmdb_id = ${detail.id}</code>${detail.type === "tv" ? `, <code>season_number = ${season}</code> y <code>episode_number = ${episode}</code>` : ""} y aparecerá aquí automáticamente.</div>
        </div>`;
      return;
    }
    const languages = [...new Map(sources.map((s) => [s.languageCode, s.language])).entries()];
    if (!languages.some(([code]) => code === selectedLanguage)) {
      selectedLanguage = selected?.languageCode || languages[0][0];
    }
    const languageSources = sources.filter((s) => s.languageCode === selectedLanguage);
    panel.innerHTML = `
      <div class="source-picker">
        <div class="source-row">
          <h3>${icon("globe")} Idiomas</h3>
          <div class="horizontal-list" role="listbox" aria-label="Idiomas disponibles">
            ${languages.map(([code, label]) => {
              const count = sources.filter((s) => s.languageCode === code).length;
              const active = code === selectedLanguage;
              return `
                <button type="button" class="language-btn ${active ? "active" : ""}" data-language="${esc(code)}" role="option" aria-selected="${active}">
                  <span>${esc(label)}</span>
                  <small>(${count})</small>
                </button>`;
            }).join("")}
          </div>
        </div>
        <div class="source-row">
          <h3>${icon("server")} Servidores</h3>
          <div class="horizontal-list" role="listbox" aria-label="Servidores disponibles">
            ${languageSources.map((s) => {
              const active = selected?.id === s.id;
              const loading = String(loadingSourceId) === String(s.id);
              return `
                <button type="button" class="server-btn ${active ? "active" : ""} ${loading ? "loading" : ""}" data-source="${esc(s.id)}" role="option" aria-selected="${active}" aria-busy="${loading}">
                  ${loading ? `<span class="spinner spinner-small" aria-hidden="true"></span>` : `<span class="server-dot" aria-hidden="true"></span>${serverFavicon(s.url)}`}
                  <span class="server-name">${esc(s.server)}</span>
                  ${s.quality ? `<small>${esc(s.quality)}</small>` : ""}
                </button>`;
            }).join("")}
          </div>
        </div>
      </div>`;
    panel.querySelectorAll("[data-language]").forEach((btn) => btn.addEventListener("click", () => {
      selectedLanguage = btn.dataset.language;
      savePlaybackPrefs({ languageCode: selectedLanguage });
      if (selected?.languageCode !== selectedLanguage) {
        selected = sources.find((s) => s.languageCode === selectedLanguage) || selected;
        facade();
      }
      renderPanel();
    }));
    panel.querySelectorAll("[data-source]").forEach((btn) => btn.addEventListener("click", () => {
      selected = sources.find((s) => String(s.id) === btn.dataset.source);
      selectedLanguage = selected?.languageCode || selectedLanguage;
      if (selected) savePlaybackPrefs({ languageCode: selectedLanguage, serverName: selected.server });
      play();
    }));
  }

  async function loadSources() {
    loadingSourceId = null;
    panel.innerHTML = `<p class="sources-loading"><span class="spinner spinner-small" aria-hidden="true"></span> Buscando servidores…</p>`;
    facade();
    try {
      const data = await getSources({ type: detail.type, id: detail.id, season, episode }, { signal });
      sources = data.sources;
      const prefs = getPlaybackPrefs();
      selected = sources.find((s) => s.languageCode === prefs.languageCode && s.server === prefs.serverName)
        || sources.find((s) => s.languageCode === prefs.languageCode)
        || sources.find((s) => s.server === prefs.serverName)
        || sources[0] || null;
      selectedLanguage = selected?.languageCode || null;
    } catch (error) {
      if (error.name === "AbortError") return;
      sources = [];
      selected = null;
      selectedLanguage = null;
      panel.innerHTML = errorBox(error);
      bindRetry();
      facade();
      return;
    }
    renderPanel();
    facade();
  }

  const api = {
    loadSources,
    setNext(next) {
      nextEpisode = next;
      nextBtn.hidden = !next;
      if (next) nextBtn.querySelector("span").textContent = `Siguiente: T${next.season} E${next.episode}`;
    },
    async setEpisode(nextSeason, nextEpisode, { scroll = true } = {}) {
      season = nextSeason;
      episode = nextEpisode;
      const query = new URLSearchParams(location.search);
      query.set("temporada", String(season));
      query.set("episodio", String(episode));
      history.replaceState(null, "", `${location.pathname}?${query}${location.hash}`);
      await loadSources();
      window.dispatchEvent(new CustomEvent("pelisvidhd:episode", { detail: { season, episode } }));
      if (scroll) document.getElementById("reproductor")?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    get season() { return season; },
    get episode() { return episode; },
  };
  return api;
}

let hlsLoading = null;
function loadHlsJs() {
  if (window.Hls) return Promise.resolve();
  if (!hlsLoading) {
    hlsLoading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/hls.js@1.5.13/dist/hls.min.js";
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }
  return hlsLoading;
}

/* ---------------- Temporadas ---------------- */
async function renderSeasons(detail, player, signal) {
  const zone = document.getElementById("seasons-zone");
  if (!zone) return;
  if (!detail.seasons.length) {
    zone.innerHTML = `<div class="empty">${icon("layers")}<h2>Sin temporadas en TMDB</h2><p>TMDB todavía no registra temporadas para esta serie.</p></div>`;
    return;
  }
  zone.innerHTML = `
    <div class="season-tabs" role="tablist" aria-label="Temporadas">
      ${detail.seasons.map((s) => `
        <button type="button" role="tab" class="chip ${s.seasonNumber === player.season ? "active" : ""}" data-season="${s.seasonNumber}" aria-selected="${s.seasonNumber === player.season}">
          ${esc(s.name || `Temporada ${s.seasonNumber}`)} <small style="opacity:.75">${s.episodeCount} ep.</small>
        </button>`).join("")}
    </div>
    <div id="episodes-zone">${skeletonGrid(4)}</div>`;

  async function loadSeason(seasonNumber) {
    const episodesZone = document.getElementById("episodes-zone");
    episodesZone.innerHTML = skeletonGrid(4);
    zone.querySelectorAll("[data-season]").forEach((btn) => {
      const active = Number(btn.dataset.season) === seasonNumber;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    try {
      const season = await getSeason(detail.id, seasonNumber, { signal });
      if (!season.episodes.length) {
        episodesZone.innerHTML = `<div class="empty">${icon("tv")}<h2>Sin episodios</h2><p>Esta temporada todavía no tiene episodios registrados.</p></div>`;
        return;
      }
      episodesZone.innerHTML = `<div class="episode-grid">
        ${season.episodes.map((e) => `
          <button type="button" class="episode ${seasonNumber === player.season && e.episodeNumber === player.episode ? "active" : ""}" data-episode="${e.episodeNumber}" aria-label="Ver episodio ${e.episodeNumber}: ${esc(e.name)}">
            <span class="episode-still">
              ${e.still ? `<img src="${esc(e.still)}" alt="" loading="lazy" decoding="async">` : `<span class="poster-fallback">${icon("tv")}</span>`}
              <span class="episode-num">E${e.episodeNumber}</span>
            </span>
            <span class="episode-info">
              <h3>${esc(e.name)}</h3>
              <p>${esc(e.overview || "Sin descripción disponible.")}</p>
              <span class="episode-meta">
                ${e.airDate ? `<span>${formatDate(e.airDate)}</span>` : ""}
                ${e.runtime ? `<span>${e.runtime} min</span>` : ""}
                ${e.rating ? `<span>★ ${e.rating.toFixed(1)}</span>` : ""}
              </span>
            </span>
          </button>`).join("")}
      </div>`;
      const currentIndex = season.episodes.findIndex((e) => e.episodeNumber === player.episode);
      if (seasonNumber === player.season) {
        if (currentIndex >= 0 && currentIndex < season.episodes.length - 1) {
          player.setNext({ season: seasonNumber, episode: season.episodes[currentIndex + 1].episodeNumber });
        } else {
          const nextSeason = detail.seasons.find((s) => s.seasonNumber > seasonNumber && s.episodeCount > 0);
          player.setNext(nextSeason ? { season: nextSeason.seasonNumber, episode: 1 } : null);
        }
      }
      episodesZone.querySelectorAll("[data-episode]").forEach((btn) => btn.addEventListener("click", async () => {
        episodesZone.querySelectorAll(".episode").forEach((el) => el.classList.remove("active"));
        btn.classList.add("active");
        await player.setEpisode(seasonNumber, Number(btn.dataset.episode));
      }));
    } catch (error) {
      if (error.name === "AbortError") return;
      episodesZone.innerHTML = errorBox(error);
      bindRetry();
    }
  }

  zone.querySelectorAll("[data-season]").forEach((btn) => btn.addEventListener("click", () => loadSeason(Number(btn.dataset.season))));
  window.addEventListener("pelisvidhd:episode", (event) => {
    if (!document.getElementById("seasons-zone")) return;
    if (event.detail.season !== player.season) return;
    const activeSeasonBtn = zone.querySelector("[data-season].active");
    if (Number(activeSeasonBtn?.dataset.season) !== event.detail.season) {
      loadSeason(event.detail.season);
    } else {
      zone.querySelectorAll("[data-episode]").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.episode) === event.detail.episode);
      });
      loadSeason(event.detail.season);
    }
  });
  await loadSeason(player.season);
}

/* ---------------- Mi lista / 404 ---------------- */
function viewMyList() {
  setTitle("Mi lista — PelisVidHD");
  const favorites = getFavorites().filter((t) => t.hasSources);
  const continueItems = getContinue().filter((t) => t.hasSources);
  app.innerHTML = `
  <div class="page">
    <div class="page-head">
      <h1>Mi lista</h1>
      <p>Se guarda en este navegador, sin cuentas. Tus títulos y tu progreso quedan aquí aunque cierres la pestaña.</p>
    </div>
    ${continueItems.length ? railSection({ title: "Continuar viendo", iconName: "history", items: continueItems, progress: true, wide: true }) : ""}
    ${favorites.length
      ? `<div class="grid" style="margin-top:18px">${favorites.map((t) => card(t)).join("")}</div>`
      : `<div class="empty">${icon("bookmark")}<h2>Tu lista está vacía</h2><p>Entra a cualquier película o serie y pulsa “Mi lista” para guardarla aquí.</p><a class="btn btn-primary" href="/peliculas">${icon("film")} Explorar películas</a></div>`}
  </div>`;
  bindRails(app);
}

function viewNotFound() {
  setTitle("Página no encontrada — PelisVidHD");
  app.innerHTML = `
  <div class="page">
    <div class="empty" style="margin-top:40px">
      ${icon("circle-alert")}
      <h2>Esta página no existe</h2>
      <p>El enlace puede estar roto o el título ya no está disponible.</p>
      <a class="btn btn-primary" href="/">${icon("home")} Volver al inicio</a>
    </div>
  </div>`;
}

/* ---------------- Router ---------------- */
function navigate(path) {
  if (path === `${location.pathname}${location.search}`) return;
  history.pushState(null, "", path);
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.startViewTransition(async () => { await router(); });
  } else {
    router();
  }
}


/* ---------------- Reproductor pantalla completa (clon PHP) ---------------- */
let cleanupWatch = null;
const wpIcon = (name) => {
  const paths = {
    play: '<path d="M7 4.8v14.4c0 .9 1 1.5 1.8 1L20 13a1.2 1.2 0 0 0 0-2L8.8 3.8C8 3.3 7 3.9 7 4.8Z" fill="currentColor"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1.2" fill="currentColor"/><rect x="14" y="4" width="4" height="16" rx="1.2" fill="currentColor"/>',
    back: '<path d="m15 5-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
    back10: '<path d="M11 5a7 7 0 1 1-6.3 4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M4 4v5h5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><text x="12.5" y="15.5" font-size="7" text-anchor="middle" font-weight="800" fill="currentColor">10</text>',
    fwd10: '<path d="M13 5a7 7 0 1 0 6.3 4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><text x="11.5" y="15.5" font-size="7" text-anchor="middle" font-weight="800" fill="currentColor">10</text>',
    prev: '<path d="M18 5l-9 7 9 7zM5 5h2v14H5z" fill="currentColor"/>',
    next: '<path d="M6 5l9 7-9 7zM17 5h2v14h-2z" fill="currentColor"/>',
    vol: '<path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    mute: '<path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor"/><path d="m16 9 5 6m0-6-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    exit: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  };
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths[name] || paths.play}</svg>`;
};
const watchUrl = (title, season = 1, episode = 1) => title.type === "tv"
  ? `/ver/serie/${title.id}/${season}/${episode}`
  : `/ver/pelicula/${title.id}`;
const fmtTime = (seconds) => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
};

async function viewWatch(type, id, season, episode, signal) {
  document.body.classList.add("watch-mode");
  app.innerHTML = `<div class="watch-loading"><span class="spinner"></span><p>Cargando reproductor…</p></div>`;
  let detail;
  let sources = [];
  try {
    const [titleData, sourceData] = await Promise.all([
      getTitle(type, id, { signal }),
      getSources({ type, id, season, episode }, { signal }),
    ]);
    detail = titleData;
    sources = sourceData.sources || [];
  } catch (error) {
    if (error.name === "AbortError") return;
    app.innerHTML = `<div class="watch-loading">${errorBox(error)}<a class="btn btn-ghost" href="/">Volver al inicio</a></div>`;
    bindRetry();
    return;
  }
  setTitle(`Ver ${detail.title}${type === "tv" ? ` T${season}E${episode}` : ""} — PelisVidHD`);
  setPageBackdrop(detail.backdrop);
  const detailHref = detail.url;
  const seasonInfo = detail.seasons?.find((s) => s.seasonNumber === season);
  const prevHref = type === "tv" && episode > 1 ? `/ver/serie/${id}/${season}/${episode - 1}` : "";
  let nextHref = "";
  if (type === "tv") {
    if (seasonInfo && episode < seasonInfo.episodeCount) nextHref = `/ver/serie/${id}/${season}/${episode + 1}`;
    else if (detail.seasons?.some((s) => s.seasonNumber === season + 1)) nextHref = `/ver/serie/${id}/${season + 1}/1`;
  }
  const vtitle = `${detail.title}${type === "tv" ? ` T${season}E${episode}` : ""}${detail.year ? ` (${detail.year})` : ""}`;

  app.innerHTML = `
  <main class="watch-player is-idle" id="watch-player">
    <video class="watch-video" playsinline webkit-playsinline preload="metadata"
      ${detail.backdrop ? `poster="${esc(detail.backdrop)}"` : ""} aria-label="${esc(vtitle)}"></video>
    <iframe class="watch-frame" title="Reproductor" allowfullscreen
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      referrerpolicy="strict-origin-when-cross-origin"></iframe>
    <header class="watch-top">
      <a class="watch-btn" href="${esc(detailHref)}" aria-label="Volver">${wpIcon("back")}</a>
      <h1 class="watch-title">${esc(vtitle)}</h1>
      <button class="watch-btn watch-gear" type="button" data-watch-act="settings" aria-label="Ajustes">${icon("settings")}</button>
    </header>
    <div class="watch-center" hidden>
      <div class="watch-spin"></div>
      <p class="watch-msg"></p>
      <div class="watch-acts"></div>
    </div>
    <button class="watch-bigplay" type="button" data-watch-act="bigplay" aria-label="Reproducir" hidden>${wpIcon("play")}</button>
    <div class="watch-ui">
      <div class="watch-seek">
        <span class="watch-time" data-cur>0:00</span>
        <div class="watch-track" role="slider" aria-label="Progreso" tabindex="0">
          <div class="watch-buf"></div><div class="watch-prog"></div><div class="watch-knob"></div>
        </div>
        <span class="watch-time" data-dur>0:00</span>
      </div>
      <div class="watch-row">
        <div class="watch-grp">
          ${prevHref ? `<a class="watch-btn" href="${prevHref}" aria-label="Capítulo anterior">${wpIcon("prev")}</a>` : ""}
          <button class="watch-btn" type="button" data-watch-act="back10" aria-label="Retroceder 10 segundos">${wpIcon("back10")}</button>
          <button class="watch-btn watch-btn-main" type="button" data-watch-act="play" aria-label="Reproducir / pausar">${wpIcon("play")}</button>
          <button class="watch-btn" type="button" data-watch-act="fwd10" aria-label="Avanzar 10 segundos">${wpIcon("fwd10")}</button>
          ${nextHref ? `<a class="watch-btn" href="${nextHref}" aria-label="Capítulo siguiente">${wpIcon("next")}</a>` : ""}
          <div class="watch-vol">
            <button class="watch-btn" type="button" data-watch-act="mute" aria-label="Silenciar">${wpIcon("vol")}</button>
            <input class="watch-range" type="range" min="0" max="1" step="0.02" value="1" aria-label="Volumen">
          </div>
        </div>
        <div class="watch-grp">
          <button class="watch-btn" type="button" data-watch-act="settings" aria-label="Ajustes">${icon("settings")}</button>
          <button class="watch-btn" type="button" data-watch-act="full" aria-label="Pantalla completa">${wpIcon("full")}</button>
        </div>
      </div>
    </div>
    <div class="watch-menu" hidden></div>
  </main>`;

  const root = document.getElementById("watch-player");
  const video = root.querySelector(".watch-video");
  const frame = root.querySelector(".watch-frame");
  const center = root.querySelector(".watch-center");
  const centerMsg = root.querySelector(".watch-msg");
  const centerActs = root.querySelector(".watch-acts");
  const bigPlay = root.querySelector(".watch-bigplay");
  const menu = root.querySelector(".watch-menu");
  const track = root.querySelector(".watch-track");
  const prog = root.querySelector(".watch-prog");
  const buf = root.querySelector(".watch-buf");
  const knob = root.querySelector(".watch-knob");
  const curEl = root.querySelector("[data-cur]");
  const durEl = root.querySelector("[data-dur]");
  const volEl = root.querySelector(".watch-range");

  const state = {
    sources, current: null, failed: new Set(), token: 0, started: false,
    rate: 1, panel: "", auto: 0, isFrame: false, dragging: false, lastProgressSave: 0,
  };
  let hls = null;
  let idleTimer = null;
  let loadTimer = null;

  const langOf = (s) => s.language || "Sin idioma";
  const isNative = (s) => s && (s.sourceType === "hls" || s.sourceType === "direct"
    || /\.(m3u8|mp4|webm|mov)(\?|$)/i.test(s.url));
  const preferred = () => {
    const prefs = getPlaybackPrefs();
    const ok = (s) => !state.failed.has(s.id);
    return sources.find((s) => ok(s) && s.languageCode === prefs.languageCode && s.server === prefs.serverName)
      || sources.find((s) => ok(s) && s.languageCode === prefs.languageCode)
      || sources.find((s) => ok(s) && s.server === prefs.serverName)
      || sources.find(ok) || sources[0] || null;
  };

  function setState(kind, message = "", actions = []) {
    center.classList.toggle("is-error", kind === "error");
    if (kind === "playing" || kind === "idle") {
      center.hidden = true;
    } else {
      center.hidden = false;
      centerMsg.textContent = message;
      centerActs.innerHTML = "";
      actions.forEach(([label, fn, primary]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `watch-act${primary ? " watch-act-primary" : ""}`;
        b.textContent = label;
        b.addEventListener("click", fn);
        centerActs.append(b);
      });
    }
    bigPlay.hidden = !(kind === "idle" && !state.isFrame);
  }
  function destroyHls() {
    if (hls) { try { hls.destroy(); } catch { /* ya destruido */ } hls = null; }
  }
  function detach() {
    destroyHls();
    video.removeAttribute("src");
    try { video.load(); } catch { /* sin load */ }
  }
  function failCurrent() {
    if (state.current) state.failed.add(state.current.id);
    const next = sources.find((s) => !state.failed.has(s.id)
      && (!state.current || s.languageCode === state.current.languageCode))
      || sources.find((s) => !state.failed.has(s.id));
    if (next && state.auto < 4) {
      state.auto++;
      toast(`Probando ${next.server}…`);
      selectServer(next);
      return;
    }
    setState("error", "Este servidor no pudo cargar. Prueba con otro.", [
      ["Reintentar", () => { state.failed.clear(); state.auto = 0; selectServer(preferred()); }, true],
      ["Elegir servidor", () => { state.panel = "server"; renderMenu(); }],
    ]);
  }
  async function selectServer(source) {
    if (!source) {
      setState("error", `Todavía no hay servidores para este ${type === "tv" ? "episodio" : "título"}.`, [
        ["Volver a la ficha", () => navigate(detailHref), true],
      ]);
      return;
    }
    state.current = source;
    state.started = false;
    const token = ++state.token;
    savePlaybackPrefs({ languageCode: source.languageCode, serverName: source.server });
    saveContinue(detail, type === "tv" ? season : null, type === "tv" ? episode : null);
    clearTimeout(loadTimer);
    setState("loading", `Cargando ${source.server}…`);
    if (!isNative(source)) {
      state.isFrame = true;
      root.classList.add("is-frame");
      detach();
      frame.src = source.url;
      frame.onload = () => { if (token === state.token) { state.started = true; setState("playing"); } };
      loadTimer = setTimeout(() => { if (token === state.token && !state.started) setState("playing"); }, 20000);
      return;
    }
    state.isFrame = false;
    root.classList.remove("is-frame");
    frame.removeAttribute("src");
    detach();
    video.playbackRate = state.rate;
    const isHls = source.sourceType === "hls" || /\.m3u8(\?|$)/i.test(source.url);
    loadTimer = setTimeout(() => {
      if (token === state.token && !state.started) failCurrent();
    }, 20000);
    if (isHls && !video.canPlayType("application/vnd.apple.mpegurl")) {
      try {
        await loadHlsJs();
        if (token !== state.token) return;
        if (window.Hls?.isSupported()) {
          hls = new window.Hls();
          hls.on(window.Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => setState("idle")));
          hls.on(window.Hls.Events.ERROR, (_event, data) => {
            if (data?.fatal && token === state.token && !state.started) failCurrent();
          });
          hls.loadSource(source.url);
          hls.attachMedia(video);
          return;
        }
      } catch { /* cae al src directo */ }
    }
    video.src = source.url;
    video.play().catch(() => setState("idle"));
  }

  const syncPlay = () => {
    const btn = root.querySelector('[data-watch-act="play"]');
    if (btn) btn.innerHTML = wpIcon(video.paused ? "play" : "pause");
  };
  const syncVol = () => {
    const muted = video.muted || video.volume === 0;
    const btn = root.querySelector('[data-watch-act="mute"]');
    if (btn) btn.innerHTML = wpIcon(muted ? "mute" : "vol");
    volEl.value = video.muted ? 0 : video.volume;
  };
  const syncTime = () => {
    const duration = video.duration || 0;
    const pct = duration ? (video.currentTime / duration) * 100 : 0;
    prog.style.width = `${pct}%`;
    knob.style.left = `${pct}%`;
    curEl.textContent = fmtTime(video.currentTime);
    durEl.textContent = fmtTime(duration);
    try {
      if (video.buffered.length && duration) {
        buf.style.width = `${(video.buffered.end(video.buffered.length - 1) / duration) * 100}%`;
      }
    } catch { /* sin buffered */ }
  };
  const toggle = () => {
    if (!state.current) return selectServer(preferred());
    if (video.paused) video.play().catch(() => setState("idle"));
    else video.pause();
  };
  const seekBy = (delta) => {
    if (video.duration) video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + delta));
  };
  const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const toggleFull = () => {
    if (isFull()) document.exitFullscreen?.();
    else root.requestFullscreen?.() || root.webkitRequestFullscreen?.();
  };
  const wake = () => {
    root.classList.remove("is-idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (!video.paused && !state.panel) root.classList.add("is-idle");
    }, 3000);
  };

  const actions = {
    play: toggle, bigplay: toggle,
    back10: () => seekBy(-10), fwd10: () => seekBy(10),
    mute: () => { video.muted = !video.muted; if (!video.muted && video.volume === 0) video.volume = .6; },
    full: toggleFull,
    settings: () => { state.panel = state.panel ? "" : "main"; renderMenu(); },
  };
  root.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-watch-act]");
    if (!btn) return;
    event.preventDefault();
    actions[btn.dataset.watchAct]?.();
    wake();
  });
  volEl.addEventListener("input", () => { video.muted = false; video.volume = Number(volEl.value); });
  let lastTap = 0;
  video.addEventListener("click", (event) => {
    const now = Date.now();
    const rect = video.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    if (now - lastTap < 320) {
      lastTap = 0;
      if (x < .4) seekBy(-10);
      else if (x > .6) seekBy(10);
      else toggleFull();
      return;
    }
    lastTap = now;
    setTimeout(() => { if (lastTap === now) toggle(); }, 330);
  });
  const seekTo = (clientX) => {
    const rect = track.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    if (video.duration) { video.currentTime = pct * video.duration; syncTime(); }
  };
  track.addEventListener("pointerdown", (event) => {
    state.dragging = true;
    root.classList.add("is-seeking");
    track.setPointerCapture(event.pointerId);
    seekTo(event.clientX);
  });
  track.addEventListener("pointermove", (event) => { if (state.dragging) seekTo(event.clientX); });
  const endDrag = () => { state.dragging = false; root.classList.remove("is-seeking"); };
  track.addEventListener("pointerup", endDrag);
  track.addEventListener("pointercancel", endDrag);
  ["pointermove", "pointerdown", "touchstart"].forEach((name) =>
    root.addEventListener(name, wake, { passive: true }));

  const onKey = (event) => {
    if (!document.body.classList.contains("watch-mode")) return;
    const key = event.key.toLowerCase();
    if (key === " " || key === "k") { event.preventDefault(); toggle(); }
    else if (event.key === "ArrowLeft") seekBy(-5);
    else if (event.key === "ArrowRight") seekBy(5);
    else if (event.key === "ArrowUp") { event.preventDefault(); video.volume = Math.min(1, video.volume + .05); video.muted = false; }
    else if (event.key === "ArrowDown") { event.preventDefault(); video.volume = Math.max(0, video.volume - .05); }
    else if (key === "f") toggleFull();
    else if (key === "m") actions.mute();
    else if (key === "j" && prevHref) navigate(prevHref);
    else if (key === "l" && nextHref) navigate(nextHref);
    wake();
  };
  document.addEventListener("keydown", onKey);
  const onFullChange = () => {
    const btn = root.querySelector('[data-watch-act="full"]');
    if (btn) btn.innerHTML = wpIcon(isFull() ? "exit" : "full");
  };
  document.addEventListener("fullscreenchange", onFullChange);

  function menuRow(iconName, label, value, panelName) {
    return `<button type="button" class="watch-row2" data-panel="${panelName}">
      ${icon(iconName)}<span class="watch-l">${esc(label)}</span>
      <span class="watch-v">${esc(value)}</span>${icon("chevron-right")}</button>`;
  }
  function menuRadio(label, on, attrs, tag = "", off = false) {
    return `<button type="button" class="watch-radio ${on ? "is-on" : ""} ${off ? "is-off" : ""}" ${attrs}>
      <span class="watch-l">${esc(label)}</span>${tag ? `<em>${esc(tag)}</em>` : ""}</button>`;
  }
  function renderMenu() {
    if (!state.panel) { menu.hidden = true; menu.innerHTML = ""; wake(); return; }
    menu.hidden = false;
    root.classList.remove("is-idle");
    const head = (title) => `<div class="watch-mh">
      <button type="button" class="watch-btn watch-btn-small" data-panel="main" aria-label="Atrás">${wpIcon("back")}</button>
      <span>${esc(title)}</span></div>`;
    if (state.panel === "main") {
      const levels = hls?.levels || [];
      menu.innerHTML = `
        ${sources.length ? menuRow("globe", "Idioma", state.current ? langOf(state.current) : "", "language") : ""}
        ${sources.length ? menuRow("server", "Servidor", state.current?.server || "", "server") : ""}
        ${levels.length && !state.isFrame ? menuRow("monitor-play", "Calidad", hls.autoLevelEnabled ? "Auto" : `${levels[hls.currentLevel]?.height || "?"}p`, "quality") : ""}
        ${!state.isFrame ? menuRow("gauge", "Velocidad", state.rate === 1 ? "Normal" : `${state.rate}×`, "speed") : ""}`;
    } else if (state.panel === "language") {
      const languages = [...new Map(sources.map((s) => [s.languageCode, langOf(s)])).entries()];
      menu.innerHTML = head("Idioma") + languages.map(([code, label]) =>
        menuRadio(label, state.current?.languageCode === code, `data-language="${esc(code)}"`)).join("");
    } else if (state.panel === "server") {
      const pool = sources.filter((s) => s.languageCode === state.current?.languageCode);
      menu.innerHTML = head("Servidor") + pool.map((s) =>
        menuRadio(s.server, state.current?.id === s.id, `data-source="${esc(s.id)}"`, s.quality || "", state.failed.has(s.id))).join("");
    } else if (state.panel === "quality") {
      const levels = hls?.levels || [];
      menu.innerHTML = head("Calidad")
        + menuRadio("Auto", hls?.autoLevelEnabled, `data-quality="-1"`)
        + levels.map((level, index) => [level, index]).sort((a, b) => b[0].height - a[0].height)
          .map(([level, index]) => menuRadio(`${level.height || "?"}p`, !hls.autoLevelEnabled && hls.currentLevel === index, `data-quality="${index}"`)).join("");
    } else if (state.panel === "speed") {
      menu.innerHTML = head("Velocidad") + [0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) =>
        menuRadio(rate === 1 ? "Normal" : `${rate}×`, state.rate === rate, `data-rate="${rate}"`)).join("");
    }
    menu.querySelectorAll("[data-panel]").forEach((btn) => btn.addEventListener("click", () => {
      state.panel = btn.dataset.panel;
      renderMenu();
    }));
    menu.querySelectorAll("[data-language]").forEach((btn) => btn.addEventListener("click", () => {
      const pick = sources.find((s) => s.languageCode === btn.dataset.language && !state.failed.has(s.id))
        || sources.find((s) => s.languageCode === btn.dataset.language);
      state.panel = "main";
      if (pick) selectServer(pick);
      renderMenu();
    }));
    menu.querySelectorAll("[data-source]").forEach((btn) => btn.addEventListener("click", () => {
      const pick = sources.find((s) => String(s.id) === btn.dataset.source);
      state.panel = "main";
      if (pick) selectServer(pick);
      renderMenu();
    }));
    menu.querySelectorAll("[data-quality]").forEach((btn) => btn.addEventListener("click", () => {
      if (hls) hls.currentLevel = Number(btn.dataset.quality);
      state.panel = "main";
      renderMenu();
    }));
    menu.querySelectorAll("[data-rate]").forEach((btn) => btn.addEventListener("click", () => {
      state.rate = Number(btn.dataset.rate);
      video.playbackRate = state.rate;
      state.panel = "main";
      renderMenu();
    }));
  }
  document.addEventListener("pointerdown", (event) => {
    if (state.panel && !menu.contains(event.target) && !event.target.closest('[data-watch-act="settings"]')) {
      state.panel = "";
      renderMenu();
    }
  });

  video.addEventListener("loadedmetadata", () => {
    const saved = getContinue().find((i) => i.type === type && i.id === id
      && (type !== "tv" || (i.season === season && i.episode === episode)));
    if (saved?.progressSeconds > 10 && saved.progressPct < 95 && saved.progressSeconds < video.duration - 15) {
      video.currentTime = saved.progressSeconds;
      toast("Continuando donde ibas");
    }
    syncTime();
  });
  video.addEventListener("canplay", () => { state.started = true; clearTimeout(loadTimer); setState("playing"); });
  video.addEventListener("playing", () => { state.started = true; clearTimeout(loadTimer); setState("playing"); syncPlay(); wake(); });
  video.addEventListener("waiting", () => { if (state.started) setState("loading", "Cargando…"); });
  video.addEventListener("seeked", () => { if (state.started && !video.paused) setState("playing"); });
  video.addEventListener("play", () => { syncPlay(); wake(); });
  video.addEventListener("pause", () => { syncPlay(); root.classList.remove("is-idle"); });
  video.addEventListener("ended", () => {
    syncPlay();
    saveContinue(detail, type === "tv" ? season : null, type === "tv" ? episode : null, {
      pct: 100, seconds: video.duration || null, duration: video.duration || null,
    });
    if (nextHref) navigate(nextHref);
  });
  video.addEventListener("timeupdate", () => {
    syncTime();
    if (!video.duration || Date.now() - state.lastProgressSave < 5000) return;
    state.lastProgressSave = Date.now();
    saveContinue(detail, type === "tv" ? season : null, type === "tv" ? episode : null, {
      pct: (video.currentTime / video.duration) * 100,
      seconds: video.currentTime,
      duration: video.duration,
    });
  });
  video.addEventListener("progress", syncTime);
  video.addEventListener("durationchange", syncTime);
  video.addEventListener("volumechange", syncVol);
  video.addEventListener("error", () => {
    if (state.current && !hls && !state.started) failCurrent();
  });

  cleanupWatch = () => {
    clearTimeout(idleTimer);
    clearTimeout(loadTimer);
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("fullscreenchange", onFullChange);
    destroyHls();
    video.pause();
    frame.removeAttribute("src");
  };
  syncVol();
  syncTime();
  wake();
  selectServer(preferred());
}

async function router(force = false) {
  routeController?.abort();
  routeController = new AbortController();
  const { signal } = routeController;
  clearInterval(heroTimer);
  cleanupWatch?.();
  cleanupWatch = null;
  document.body.classList.remove("theater-mode", "filters-open-body", "watch-mode", "lights-off");
  hideSuggestions();
  closeSpotlight();
  closeMenu();
  closeMobileSearch();
  updateNav();
  const path = location.pathname.length > 1 ? location.pathname.replace(/\/+$/, "") : "/";
  const params = new URLSearchParams(location.search);
  if (!force && !location.hash) window.scrollTo({ top: 0 });

  const detailMatch = path.match(/^\/(pelicula|serie)\/(\d+)(?:-[^/]*)?$/);
  const watchMatch = path.match(/^\/ver\/(pelicula|serie)\/(\d+)(?:\/(\d+)\/(\d+))?$/);
  if (watchMatch) await viewWatch(watchMatch[1] === "serie" ? "tv" : "movie", Number(watchMatch[2]), Number(watchMatch[3] || 1), Number(watchMatch[4] || 1), signal);
  else if (path === "/") await viewHome(signal);
  else if (path === "/peliculas") await viewCatalog("movie", params, signal);
  else if (path === "/series") await viewCatalog("tv", params, signal);
  else if (path === "/buscar") await viewSearch(params, signal);
  else if (path === "/mi-lista") viewMyList();
  else if (detailMatch) await viewDetail(detailMatch[1] === "serie" ? "tv" : "movie", Number(detailMatch[2]), params, signal);
  else viewNotFound();
  updateNav();
}

document.addEventListener("click", (event) => {
  const favBtn = event.target.closest("[data-card-fav]");
  if (favBtn) {
    event.preventDefault();
    const title = cardTitles.get(favBtn.dataset.cardFav);
    if (!title) return;
    const nowSaved = toggleFavorite(title);
    syncFavoriteButtons(title);
    toast(nowSaved ? "Añadido a tu lista" : "Quitado de tu lista", {
      actionLabel: "Deshacer",
      onAction: () => { toggleFavorite(title); syncFavoriteButtons(title); },
    });
    return;
  }
  const removeBtn = event.target.closest("[data-continue-remove]");
  if (removeBtn) {
    event.preventDefault();
    const [type, idText] = removeBtn.dataset.continueRemove.split(":");
    const id = Number(idText);
    const previous = getContinue().find((i) => i.type === type && i.id === id);
    const cardEl = removeBtn.closest(".continue-card");
    const parent = cardEl?.parentElement;
    const nextSibling = cardEl?.nextSibling;
    const section = cardEl?.closest(".row-section");
    removeContinue(type, id);
    cardEl?.remove();
    if (section && !section.querySelector(".continue-card")) section.hidden = true;
    toast("Quitado de Continuar viendo", {
      actionLabel: "Deshacer",
      onAction: () => {
        if (previous) {
          const items = getContinue().filter((i) => !(i.type === type && i.id === id));
          items.unshift(previous);
          store.write("pelisvidhd:continue", items.slice(0, 30));
        }
        if (section) section.hidden = false;
        if (cardEl && parent) parent.insertBefore(cardEl, nextSibling);
        bindRails(app);
      },
    });
    return;
  }
  const link = event.target.closest("a[href]");
  const poster = link?.querySelector(".card-poster");
  if (poster && /\/(pelicula|serie)\//.test(link.getAttribute("href") || "")) {
    document.querySelectorAll(".card-poster").forEach((el) => { el.style.viewTransitionName = ""; });
    poster.style.viewTransitionName = "poster";
  }
  if (!link) return;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin) return;
  if (link.target === "_blank" || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (url.pathname === location.pathname && url.hash) {
    event.preventDefault();
    document.querySelector(url.hash)?.scrollIntoView({ behavior: "smooth", block: "start" });
    history.replaceState(null, "", url.hash);
    return;
  }
  event.preventDefault();
  navigate(`${url.pathname}${url.search}${url.hash}`);
});
window.addEventListener("popstate", () => router());

/* ---------------- Buscador Spotlight ---------------- */
let spotlightTimer = null;
let spotlightController = null;
let spotlightDiscover = null;
let lastFocusedBeforeSpotlight = null;

function hideSuggestions() {
  suggestionsBox.hidden = true;
  suggestionsBox.innerHTML = "";
}

function spotlightCard(t) {
  rememberCardTitle(t);
  return `
    <a class="spotlight-result" href="${esc(t.url)}">
      <span class="spotlight-media">
        ${t.backdropSmall || t.backdrop
          ? `<img src="${esc(t.backdropSmall || t.backdrop)}" alt="" loading="lazy" decoding="async">`
          : posterImg(t)}
        <span class="spotlight-play">${icon("play")}</span>
      </span>
      <span class="spotlight-info">
        <strong>${esc(t.title)}</strong>
        <small>${typeLabel(t.type)}${t.year ? ` · ${t.year}` : ""}${t.rating ? ` · ★ ${t.rating.toFixed(1)}` : ""}</small>
      </span>
    </a>`;
}

async function renderSpotlightHome() {
  const historyItems = getSearchHistory();
  spotlightResults.innerHTML = `
    ${historyItems.length ? `
      <div class="spotlight-block">
        <div class="spotlight-block-head"><strong>Búsquedas recientes</strong>
          <button type="button" id="spotlight-clear-history">Borrar</button></div>
        <div class="spotlight-chips">
          ${historyItems.map((q) => `<button type="button" data-spotlight-query="${esc(q)}">${icon("history")}${esc(q)}</button>`).join("")}
        </div>
      </div>` : ""}
    <div class="spotlight-block">
      <div class="spotlight-block-head"><strong>Para descubrir</strong></div>
      <div class="spotlight-grid" id="spotlight-discover"><p class="spotlight-empty">Cargando catálogo…</p></div>
    </div>`;
  spotlightResults.querySelector("#spotlight-clear-history")?.addEventListener("click", () => {
    store.write("pelisvidhd:search-history", []);
    renderSpotlightHome();
  });
  spotlightResults.querySelectorAll("[data-spotlight-query]").forEach((btn) => {
    btn.addEventListener("click", () => {
      spotlightInput.value = btn.dataset.spotlightQuery;
      runSpotlightSearch();
    });
  });
  try {
    if (!spotlightDiscover) {
      const home = await getHome();
      spotlightDiscover = (home.trending.length ? home.trending : home.available).slice(0, 6);
    }
    const box = document.getElementById("spotlight-discover");
    if (box && !spotlightInput.value.trim()) {
      box.innerHTML = spotlightDiscover.length
        ? spotlightDiscover.map(spotlightCard).join("")
        : `<p class="spotlight-empty">Todavía no hay títulos en el catálogo.</p>`;
    }
  } catch {
    const box = document.getElementById("spotlight-discover");
    if (box) box.innerHTML = `<p class="spotlight-empty">No se pudo cargar el catálogo.</p>`;
  }
}

async function runSpotlightSearch() {
  const query = spotlightInput.value.trim();
  if (query.length < 2) {
    renderSpotlightHome();
    return;
  }
  spotlightResults.innerHTML = `<p class="spotlight-empty"><span class="spinner spinner-small"></span> Buscando “${esc(query)}”…</p>`;
  spotlightController?.abort();
  spotlightController = new AbortController();
  try {
    const data = await searchTitles(
      { q: query, type: "all", page: 1 },
      { signal: spotlightController.signal },
    );
    if (spotlightInput.value.trim() !== query) return;
    const items = data.results.slice(0, 8);
    spotlightResults.innerHTML = items.length ? `
      <div class="spotlight-grid">${items.map(spotlightCard).join("")}</div>
      <a class="spotlight-all" href="/buscar?q=${encodeURIComponent(query)}">
        Ver todos los resultados <span>${data.totalResults.toLocaleString("es-ES")}</span>
      </a>` : `<p class="spotlight-empty">Sin resultados para “${esc(query)}” en el catálogo disponible.</p>`;
  } catch (error) {
    if (error.name !== "AbortError") {
      spotlightResults.innerHTML = `<p class="spotlight-empty">No se pudo buscar. Probá de nuevo.</p>`;
    }
  }
}

function openSpotlight(initial = "") {
  lastFocusedBeforeSpotlight = document.activeElement;
  closeMenu();
  spotlight.hidden = false;
  document.body.classList.add("spotlight-open");
  requestAnimationFrame(() => spotlight.classList.add("show"));
  spotlightInput.value = initial || searchInput.value || "";
  if (spotlightInput.value.trim().length >= 2) runSpotlightSearch();
  else renderSpotlightHome();
  setTimeout(() => spotlightInput.focus({ preventScroll: true }), 40);
}

function closeSpotlight() {
  if (!spotlight || spotlight.hidden) return;
  spotlight.classList.remove("show");
  document.body.classList.remove("spotlight-open");
  setTimeout(() => { spotlight.hidden = true; }, 220);
  lastFocusedBeforeSpotlight?.focus?.({ preventScroll: true });
}

searchInput.addEventListener("focus", () => openSpotlight(searchInput.value));
searchInput.addEventListener("click", () => openSpotlight(searchInput.value));
searchClear.addEventListener("click", () => {
  searchInput.value = "";
  searchClear.hidden = true;
});
searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  openSpotlight(searchInput.value);
});
spotlightInput.addEventListener("input", () => {
  clearTimeout(spotlightTimer);
  spotlightTimer = setTimeout(runSpotlightSearch, 240);
});
document.getElementById("spotlight-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const query = spotlightInput.value.trim();
  if (query) saveSearchHistory(query);
  closeSpotlight();
  navigate(query ? `/buscar?q=${encodeURIComponent(query)}` : "/buscar");
});
document.getElementById("spotlight-close").addEventListener("click", closeSpotlight);
document.getElementById("spotlight-backdrop").addEventListener("click", closeSpotlight);
spotlightResults.addEventListener("click", (event) => {
  if (event.target.closest("a[href]")) {
    const query = spotlightInput.value.trim();
    if (query) saveSearchHistory(query);
    closeSpotlight();
  }
});

/* ---------------- Menú lateral y buscador móvil ---------------- */
function openMenu() {
  sideMenu.classList.add("open");
  sideMenu.setAttribute("aria-hidden", "false");
  drawerBackdrop.hidden = false;
  requestAnimationFrame(() => drawerBackdrop.classList.add("show"));
  document.body.classList.add("menu-open");
  menuOpenBtn.setAttribute("aria-expanded", "true");
  menuCloseBtn.focus({ preventScroll: true });
}

function closeMenu({ restoreFocus = false } = {}) {
  if (!sideMenu.classList.contains("open")) return;
  sideMenu.classList.remove("open");
  sideMenu.setAttribute("aria-hidden", "true");
  drawerBackdrop.classList.remove("show");
  setTimeout(() => { drawerBackdrop.hidden = true; }, 280);
  document.body.classList.remove("menu-open");
  menuOpenBtn.setAttribute("aria-expanded", "false");
  if (restoreFocus) menuOpenBtn.focus({ preventScroll: true });
}

function closeMobileSearch() {
  if (!document.body.classList.contains("search-open")) return;
  document.body.classList.remove("search-open");
  mobileSearchBtn.setAttribute("aria-expanded", "false");
  mobileSearchBtn.setAttribute("aria-label", "Abrir buscador");
  mobileSearchBtn.innerHTML = icon("search");
  hideSuggestions();
}

function toggleMobileSearch() {
  openSpotlight();
}

menuOpenBtn.addEventListener("click", openMenu);
menuCloseBtn.addEventListener("click", () => closeMenu({ restoreFocus: true }));
drawerBackdrop.addEventListener("click", () => closeMenu({ restoreFocus: true }));
mobileSearchBtn.addEventListener("click", toggleMobileSearch);
document.addEventListener("keydown", (event) => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")
    || document.activeElement?.isContentEditable;
  if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    openSpotlight();
    return;
  }
  if (event.key !== "Escape") return;
  if (!spotlight.hidden) closeSpotlight();
  else if (sideMenu.classList.contains("open")) closeMenu({ restoreFocus: true });
  else {
    document.querySelector(".filters.open")?.classList.remove("open");
    const backdrop = document.getElementById("filters-backdrop");
    if (backdrop) backdrop.hidden = true;
    document.body.classList.remove("filters-open-body");
    closeMobileSearch();
  }
});
window.addEventListener("resize", () => {
  if (window.innerWidth > 760) closeMobileSearch();
}, { passive: true });

/* ---------------- Arranque ---------------- */
document.querySelectorAll("[data-icon]").forEach((el) => { el.innerHTML = icon(el.dataset.icon); });
searchClear.innerHTML = icon("close");
function applyDensity(value) {
  const density = value === "comfortable" ? "comfortable" : "compact";
  document.documentElement.dataset.density = density;
  store.write("pelisvidhd:density", density);
  document.querySelectorAll("[data-density]").forEach((btn) => {
    const active = btn.dataset.density === density;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}
applyDensity(store.read("pelisvidhd:density", "compact"));
document.querySelectorAll("[data-density]").forEach((btn) => {
  btn.addEventListener("click", () => {
    applyDensity(btn.dataset.density);
    toast(btn.dataset.density === "comfortable" ? "Densidad cómoda" : "Densidad compacta");
    requestAnimationFrame(() => bindRails(app));
  });
});

let installPrompt = null;
const installBtn = document.getElementById("install-app");
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  installBtn.hidden = false;
});
installBtn?.addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice.catch(() => null);
  installPrompt = null;
  installBtn.hidden = true;
});
window.addEventListener("appinstalled", () => {
  installBtn.hidden = true;
  toast("PelisVidHD instalada");
});
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

let scrollTicking = false;
let lastScrollY = window.scrollY;
window.addEventListener("scroll", () => {
  const y = window.scrollY;
  const down = y > lastScrollY + 6;
  const up = y < lastScrollY - 6;
  topbar.classList.toggle("scrolled", y > 24);
  if (y < 80 || up) topbar.classList.remove("topbar-hidden");
  else if (down) topbar.classList.add("topbar-hidden");
  if (down || up) lastScrollY = y;
  if (scrollTicking) return;
  scrollTicking = true;
  requestAnimationFrame(() => {
    scrollTicking = false;
    const backdrop = document.querySelector(".detail-backdrop img");
    if (backdrop && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      backdrop.style.transform = `translateY(${Math.min(window.scrollY * .16, 90)}px) scale(1.06)`;
    }
  });
}, { passive: true });
if (location.pathname === "/buscar") {
  searchInput.value = new URLSearchParams(location.search).get("q") || "";
  searchClear.hidden = !searchInput.value;
}
router();
