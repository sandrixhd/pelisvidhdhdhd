/* PelisVidHD — lógica de index.html */
/* ============================================================
   TMDB CONFIG
   ============================================================ */

const TMDB_TOKEN = window.PELISVIDHD_CONFIG?.TMDB_ACCESS_TOKEN || "";

const TMDB_API = "https://api.themoviedb.org/3";
const TMDB_IMG = "https://image.tmdb.org/t/p/";
const LANG = "es-MX";

const headers = {
  Authorization: `Bearer ${TMDB_TOKEN}`,
  accept: "application/json"
};

/* ============================================================
   SUPABASE CONFIG
   ------------------------------------------------------------
   TABLE_PROFILES ya existe (columnas: id, username, avatar_url,
   created_at, updated_at, role) y se usa para mostrar el nombre
   de usuario y la foto de perfil en el navbar.

   TABLE_HISTORY y TABLE_MY_LIST son PENDIENTES: aún no existen
   en tu proyecto. Mientras tanto, "Seguir viendo", "Porque viste
   X" y el botón "Añadir a Mi Lista" quedan inactivos (no rompen
   nada, solo no muestran datos) hasta que crees esas tablas y
   ajustes los nombres de columna aquí.
   ============================================================ */

const SUPABASE_URL = window.PELISVIDHD_CONFIG?.SUPABASE_URL || "";
const SUPABASE_ANON_KEY = window.PELISVIDHD_CONFIG?.SUPABASE_ANON_KEY || "";

const supabaseClient = (SUPABASE_URL.includes("PON_AQUI") || SUPABASE_ANON_KEY.includes("PON_AQUI"))
  ? null
  : window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const TABLE_PROFILES = "profiles";

/* Tablas reales de Supabase: historial (visto) y watchlist (mi lista).
   Esquema real: id, user_id, movie_id, created_at (sin media_type separado;
   se detecta el tipo probando /movie primero y luego /tv en TMDB). */
const TABLE_HISTORY = "historial";
const TABLE_MY_LIST = "watchlist";
const HISTORY_TABLES_READY = true;
const MAX_WATCHLIST_ITEMS = 20;
const MAX_HISTORY_ITEMS = 200;

let currentUser = null;
let currentProfile = null;

/* ============================================================
   HELPERS
   ============================================================ */

function image(path, size = "w500"){
  return path ? `${TMDB_IMG}${size}${path}` : "";
}

function logoImage(path, size = "w500"){
  return path ? `${TMDB_IMG}${size}${path}` : "";
}

function backdrop(path){
  return path ? `${TMDB_IMG}original${path}` : "";
}

function escapeHTML(value = ""){
  return String(value)
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#039;");
}

function titleOf(item){
  return item.title || item.name || item.original_title || item.original_name || "Sin título";
}

function dateOf(item){
  return item.release_date || item.first_air_date || "";
}

function yearOf(item){
  const d = dateOf(item);
  return d ? d.slice(0,4) : "—";
}

function ratingOf(item){
  const n = Number(item.vote_average || 0);
  return n.toFixed(1);
}

function scorePercent(item){
  return Math.max(0, Math.min(100, Number(item.vote_average || 0) * 10));
}

function mediaType(item){
  return item.media_type || (item.first_air_date ? "tv" : "movie");
}

function detailsURL(item){
  return `details.html?id=${encodeURIComponent(item.id)}&type=${encodeURIComponent(mediaType(item))}`;
}

function playerURL(item){
  return `player.html?id=${encodeURIComponent(item.id)}&type=${encodeURIComponent(mediaType(item))}`;
}

async function tmdbFetch(endpoint, params = {}){
  if(!TMDB_TOKEN || TMDB_TOKEN.includes("PON_AQUI")){
    throw new Error("Falta configurar TMDB_TOKEN en index.html");
  }

  const url = new URL(TMDB_API + endpoint);
  Object.entries({
    language: LANG,
    ...params
  }).forEach(([key,value]) => {
    if(value !== undefined && value !== null && value !== ""){
      url.searchParams.set(key, value);
    }
  });

  let response = await fetch(url, {headers});

  if(!response.ok){
    const text = await response.text();
    throw new Error(`TMDB ${response.status}: ${text.slice(0,180)}`);
  }

  return response.json();
}

/* Esquema real de historial/watchlist solo guarda movie_id (sin media_type).
   Probamos primero como película y si falla, como serie. */
async function fetchTmdbByMovieId(movieId){
  try{
    const data = await tmdbFetch(`/movie/${movieId}`, {});
    return { item: data, type: "movie" };
  }catch(err){
    try{
      const data = await tmdbFetch(`/tv/${movieId}`, {});
      return { item: data, type: "tv" };
    }catch(err2){
      console.warn("No se pudo resolver movie_id en TMDB:", movieId, err2);
      return { item: null, type: "movie" };
    }
  }
}

/* ============================================================
   CARD
   ============================================================ */

function movieCard(item){
  const title = titleOf(item);
  const poster = image(item.poster_path, "w500");
  const score = scorePercent(item);
  const rating = ratingOf(item);
  const year = yearOf(item);

  const wrap = document.createElement("article");
  wrap.className = "card-wrap animate-fadeIn";
  wrap.title = title;

  wrap.innerHTML = `
    <div class="card">
      <img loading="lazy"
           src="${poster || fallbackPoster()}"
           alt="${escapeHTML(title)}">
    </div>
    <div class="card-meta">
      <div class="card-title" style="font-size:11px;line-height:14px;font-weight:800;width:100%;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;">${escapeHTML(title)}</div>
      <div class="card-sub" style="font-size:10px;line-height:13px;width:100%;min-width:0;overflow:hidden;">
        <span class="rating">★ ${rating}</span>
        <span>${escapeHTML(year)}</span>
      </div>
    </div>
  `;

  const cardEl = wrap.querySelector(".card");
  cardEl.style.setProperty("--score", `${score}%`);
  cardEl.insertAdjacentHTML("beforeend", `
    <div class="score" style="--score:${score}%"><span>${rating}</span></div>
  `);

  /* Punto 17: mantener presionado en móvil también rota el donut */
  let touchTimer = null;
  cardEl.addEventListener("touchstart", () => {
    touchTimer = setTimeout(() => cardEl.classList.add("touch-active"), 120);
  }, { passive:true });
  cardEl.addEventListener("touchend", () => {
    clearTimeout(touchTimer);
    setTimeout(() => cardEl.classList.remove("touch-active"), 250);
  }, { passive:true });

  wrap.addEventListener("click", () => {
    location.href = detailsURL(item);
  });

  return wrap;
}

function topCard(item, index){
  const wrapper = document.createElement("article");
  wrapper.className = "top-card animate-fadeIn";

  const number = document.createElement("span");
  number.className = "top-number";
  number.textContent = index + 1;

  wrapper.appendChild(number);
  wrapper.appendChild(movieCard(item));

  return wrapper;
}

function fallbackPoster(){
  return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" width="500" height="750">
      <rect width="100%" height="100%" fill="#171b22"/>
      <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle"
            fill="#737b89" font-family="Arial" font-size="28">PELISVIDHD</text>
    </svg>
  `);
}

/* ============================================================
   RENDER
   ============================================================ */

function renderRow(id, items){
  const row = document.getElementById(id);
  row.classList.remove("loading-row");
  row.innerHTML = "";

  items
    .filter(item => item.poster_path)
    .forEach(item => row.appendChild(movieCard(item)));

  if(!row.children.length){
    row.innerHTML = `<div class="status">No hay resultados disponibles.</div>`;
  }
}

function renderTop(id, items){
  const row = document.getElementById(id);
  row.classList.remove("loading-row");
  row.innerHTML = "";

  items
    .filter(item => item.poster_path)
    .slice(0,10)
    .forEach((item,index) => row.appendChild(topCard(item,index)));
}

async function fetchLogo(item){
  const type = mediaType(item);
  try{
    const data = await tmdbFetch(`/${type}/${item.id}/images`, {
      include_image_language: "es,en,null"
    });
    const logos = data.logos || [];
    if(!logos.length) return null;

    const pick =
      logos.find(l => l.iso_639_1 === "es") ||
      logos.find(l => l.iso_639_1 === "en") ||
      logos.find(l => !l.iso_639_1) ||
      logos[0];

    return pick ? logoImage(pick.file_path, "w500") : null;
  }catch(err){
    console.warn("No se pudo obtener el logo TMDB:", err);
    return null;
  }
}

/* ============================================================
   COLOR DINÁMICO (extraído del backdrop del hero)
   ============================================================ */

const colorThief = (typeof ColorThief !== "undefined") ? new ColorThief() : null;

function setAccentRGB(r, g, b, r2, g2, b2){
  document.documentElement.style.setProperty("--accent-rgb", `${r} ${g} ${b}`);
  document.documentElement.style.setProperty("--accent2-rgb", `${r2} ${g2} ${b2}`);
}

function darken(channel, factor = 0.62){
  return Math.max(0, Math.round(channel * factor));
}

function extractAccentFromImage(url){
  if(!colorThief || !url) return;

  const img = new Image();
  img.crossOrigin = "Anonymous";
  img.onload = () => {
    try{
      const [r,g,b] = colorThief.getColor(img);
      /* aseguramos algo de saturación/contraste mínimo para que sirva como accent de UI */
      setAccentRGB(r, g, b, darken(r), darken(g), darken(b));
    }catch(err){
      console.warn("No se pudo extraer color del backdrop:", err);
    }
  };
  img.onerror = () => {};
  img.src = url;
}

/* ============================================================
   HERO SLIDER (hasta 5 títulos)
   ============================================================ */

let heroItems = [];
let heroIndex = 0;
let heroAutoTimer = null;
const HERO_AUTOPLAY_MS = 7500;

function renderHeroDots(){
  const dotsEl = document.getElementById("heroDots");
  dotsEl.innerHTML = "";
  heroItems.forEach((_, i) => {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = `hero-dot ${i === heroIndex ? "active" : ""}`;
    dot.setAttribute("aria-label", `Título ${i + 1}`);
    dot.addEventListener("click", () => {
      heroIndex = i;
      renderHero(heroItems[heroIndex]);
      restartHeroAutoplay();
    });
    dotsEl.appendChild(dot);
  });
}

function restartHeroAutoplay(){
  if(heroAutoTimer) clearInterval(heroAutoTimer);
  if(heroItems.length <= 1) return;
  heroAutoTimer = setInterval(() => {
    heroIndex = (heroIndex + 1) % heroItems.length;
    renderHero(heroItems[heroIndex]);
  }, HERO_AUTOPLAY_MS);
}

function setHero(items){
  heroItems = (items || []).slice(0, 5);
  heroIndex = 0;
  if(!heroItems.length) return;
  renderHeroDots();
  renderHero(heroItems[heroIndex]);
  restartHeroAutoplay();
}

async function renderHero(item){
  if(!item) return;

  const title = titleOf(item);
  const type = mediaType(item);
  const bg = backdrop(item.backdrop_path) || image(item.poster_path,"w1280");

  document.getElementById("heroBg").style.backgroundImage =
    `url("${bg}")`;

  extractAccentFromImage(bg);

  const poster = document.getElementById("heroPoster");
  if(item.poster_path){
    poster.src = image(item.poster_path,"w500");
    poster.alt = title;
    poster.hidden = false;
  }else{
    poster.hidden = true;
  }

  const heroTitle = document.getElementById("heroTitle");
  const heroLogo = document.getElementById("heroLogo");
  heroTitle.textContent = title;
  heroTitle.classList.remove("hidden");
  heroLogo.classList.add("hidden");
  heroLogo.removeAttribute("src");

  document.getElementById("heroType").textContent =
    type === "tv" ? "SERIE" : "PELÍCULA";

  document.getElementById("heroRating").textContent =
    `★ ${ratingOf(item)}`;

  document.getElementById("heroYear").textContent = yearOf(item);

  document.getElementById("heroOverview").textContent =
    item.overview ||
    (type === "tv" ? "Descubre esta serie en PelisVidHD." : "Descubre esta película en PelisVidHD.");

  document.getElementById("heroDetails").onclick =
    () => location.href = detailsURL(item);

  document.getElementById("heroPlay").onclick =
    () => location.href = detailsURL(item) + "#reproductor";

  setupHeroMyListButton(item);

  renderHeroDots();

  const logoUrl = await fetchLogo(item);
  if(logoUrl){
    heroLogo.src = logoUrl;
    heroLogo.alt = title;
    heroLogo.onload = () => {
      heroLogo.classList.remove("hidden");
      heroTitle.classList.add("hidden");
    };
    heroLogo.onerror = () => {
      heroLogo.classList.add("hidden");
      heroTitle.classList.remove("hidden");
    };
  }
}


/* ============================================================
   DATA
   ============================================================ */

/*
  Géneros TMDB usados en Discover:
  Películas → Acción 28, Terror 27, Drama 18, Comedia 35, Animación 16, Documental 99
  Series → Drama 18, Animación 16
*/

const ALL_ROW_IDS = [
  "nowPlaying","topMovies","trending","popular",
  "actionMovies","horrorMovies","dramaMovies","comedyMovies",
  "topSeries","seriesMejorValoradas","seriesDrama","kdramas",
  "anime","documentales","animacion"
];

async function loadRow(id, endpoint, params, {top=false} = {}){
  try{
    const data = await tmdbFetch(endpoint, {
      language: LANG,
      region: "ES",
      page: 1,
      ...params
    });
    const items = data.results || [];
    if(top){
      renderTop(id, items);
    }else{
      renderRow(id, items);
    }
  }catch(err){
    console.error(`Error cargando fila "${id}":`, err);
    const el = document.getElementById(id);
    if(el){
      el.classList.remove("loading-row");
      el.innerHTML = `<div class="status">No se pudo cargar esta sección.</div>`;
    }
  }
}

async function loadHome(){
  let catalog = [];
  try{
    catalog = await window.PelisVidCatalog.loadCatalog();
  }catch(error){
    console.error(error);
    const message = "No se pudo cargar el catálogo de Supabase. Revisa la tabla playback_sources y las variables de entorno.";
    ALL_ROW_IDS.forEach(id => {
      const el = document.getElementById(id);
      if(!el) return;
      el.classList.remove("loading-row");
      el.innerHTML = `<div class="status">${message}</div>`;
    });
    document.getElementById("heroTitle").textContent = "PELISVIDHD";
    document.getElementById("heroOverview").textContent = message;
    return;
  }

  const byPopularity = [...catalog].sort((a,b) => (b.popularity||0) - (a.popularity||0));
  const movies = catalog.filter(item => item.media_type === "movie");
  const series = catalog.filter(item => item.media_type === "tv");
  const genre = (items, id) => items.filter(item => (item.genre_ids || []).includes(id))
    .sort((a,b) => (b.popularity||0) - (a.popularity||0));
  const recent = [...catalog].sort((a,b) => String(b.updated_at||"").localeCompare(String(a.updated_at||"")));
  const topRated = (items) => [...items].sort((a,b) => (b.vote_average||0) - (a.vote_average||0));

  const heroItems = byPopularity.filter(item => item.poster_path && item.backdrop_path).slice(0,5);
  if(heroItems.length) setHero(heroItems);
  else {
    document.getElementById("heroTitle").textContent = "PELISVIDHD";
    document.getElementById("heroOverview").textContent =
      "Todavía no hay títulos en Supabase. Cargá servidores en playback_sources y aparecerán acá.";
  }

  const rows = [
    ["trending", byPopularity.slice(0,18)],
    ["nowPlaying", recent.filter(item => item.media_type === "movie")],
    ["popular", [...movies].sort((a,b) => (b.popularity||0) - (a.popularity||0))],
    ["actionMovies", genre(movies, 28)],
    ["horrorMovies", genre(movies, 27)],
    ["dramaMovies", genre(movies, 18)],
    ["comedyMovies", genre(movies, 35)],
    ["seriesMejorValoradas", topRated(series)],
    ["seriesDrama", genre(series, 18)],
    ["kdramas", series.filter(item => (item.origin_country || []).includes("KR"))],
    ["anime", series.filter(item => (item.origin_country || []).includes("JP") && (item.genre_ids || []).includes(16))],
    ["documentales", genre(movies, 99)],
    ["animacion", genre(movies, 16)],
  ];
  for(const [id, items] of rows){
    const row = document.getElementById(id);
    if(!row) continue;
    if(!items.length){
      row.closest("section")?.classList.add("hidden");
      continue;
    }
    renderRow(id, items.slice(0,18));
  }
  const topMovies = topRated(movies).slice(0,10);
  if(topMovies.length) renderTop("topMovies", topMovies);
  else document.getElementById("topMovies")?.closest("section")?.classList.add("hidden");
  const topSeries = topRated(series).slice(0,10);
  if(topSeries.length) renderTop("topSeries", topSeries);
  else document.getElementById("topSeries")?.closest("section")?.classList.add("hidden");
}

/* ============================================================
   SEARCH
   ============================================================ */

/* El buscador en página lo maneja assets/js/catalog.js */

/* ============================================================
   CAROUSEL ARROWS
   ============================================================ */

document.querySelectorAll("section").forEach(section => {
  const row = section.querySelector(".row-scroll, .top-row-scroll");
  if(!row) return;

  section.querySelectorAll(".arrow").forEach(button => {
    button.addEventListener("click", () => {
      row.scrollBy({
        left:Number(button.dataset.scroll || 600),
        behavior:"smooth"
      });
    });
  });
});

/* ============================================================
   MOBILE BOTTOM NAV — active state
   ============================================================ */

const bottomNavLinks = document.querySelectorAll(".bottom-nav-link");
bottomNavLinks.forEach(link => {
  link.addEventListener("click", () => {
    bottomNavLinks.forEach(l => {
      l.classList.remove("text-accent");
      l.classList.add("text-[#8b909c]");
    });
    link.classList.remove("text-[#8b909c]");
    link.classList.add("text-accent");
  });
});

/* ============================================================
   NAVBAR: transparent at top, solid glass on scroll
   ============================================================ */

const nav = document.getElementById("nav");
const navWrap = document.getElementById("navWrap");
/* Barra de navegación: 100% transparente siempre, sin cambios al hacer scroll */

/* ============================================================
   PLATAFORMAS (watch_providers)
   ============================================================ */

const WATCH_REGION = "ES";

/* IDs de provider_id de TMDB para las plataformas destacadas */
const FEATURED_PROVIDERS = [
  { id: 8,    name: "Netflix" },
  { id: 337,  name: "Disney Plus" },
  { id: 1899, name: "HBO Max" },
  { id: 119,  name: "Prime Video" },
  { id: 350,  name: "Apple TV+" },
  { id: 531,  name: "Paramount Plus" },
];

let activeProviderId = null;

async function loadProviderChips(){
  const container = document.getElementById("providerChips");
  container.innerHTML = "";

  try{
    const data = await tmdbFetch("/watch/providers/movie", {
      watch_region: WATCH_REGION
    });

    const results = data.results || [];

    FEATURED_PROVIDERS.forEach(featured => {
      const match = results.find(p => p.provider_id === featured.id);
      const logoPath = match ? match.logo_path : null;

      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "provider-chip";
      chip.dataset.providerId = featured.id;
      chip.dataset.providerName = featured.name;

      chip.innerHTML = `
        <img src="${logoPath ? image(logoPath,'w92') : fallbackPoster()}" alt="${escapeHTML(featured.name)}">
        <span>${escapeHTML(featured.name)}</span>
      `;

      chip.addEventListener("click", () => selectProvider(featured.id, featured.name, chip));

      container.appendChild(chip);
    });

    /* selecciona la primera plataforma por defecto */
    const firstChip = container.querySelector(".provider-chip");
    if(firstChip){
      selectProvider(
        Number(firstChip.dataset.providerId),
        firstChip.dataset.providerName,
        firstChip
      );
    }

  }catch(err){
    console.error("No se pudieron cargar las plataformas:", err);
    container.innerHTML = `<div class="status">No se pudieron cargar las plataformas.</div>`;
  }
}

async function selectProvider(providerId, providerName, chipEl){
  if(activeProviderId === providerId) return;
  activeProviderId = providerId;

  document.querySelectorAll(".provider-chip").forEach(c => c.classList.remove("active"));
  chipEl.classList.add("active");

  document.getElementById("providerRowTitle").textContent = `Populares en ${providerName}`;

  const row = document.getElementById("providerResults");
  row.classList.add("loading-row");
  row.innerHTML = "";

  try{
    const catalog = await window.PelisVidCatalog.loadCatalog();
    const items = catalog
      .filter(item => (item.provider_ids || []).includes(providerId))
      .sort((a,b) => (b.popularity||0) - (a.popularity||0));
    renderRow("providerResults", items);

  }catch(err){
    console.error(`Error cargando catálogo de ${providerName}:`, err);
    row.classList.remove("loading-row");
    row.innerHTML = `<div class="status">No se pudo cargar el catálogo de ${escapeHTML(providerName)}.</div>`;
  }
}

/* ============================================================
   SUPABASE — AUTENTICACIÓN
   ============================================================ */

const accountBtn = document.getElementById("accountBtn");
const accountMenu = document.getElementById("accountMenu");
const accountIconDefault = document.getElementById("accountIconDefault");
const accountAvatarImg = document.getElementById("accountAvatarImg");
const accountMenuLoggedOut = document.getElementById("accountMenuLoggedOut");
const accountMenuLoggedIn = document.getElementById("accountMenuLoggedIn");
const accountMenuEmail = document.getElementById("accountMenuEmail");

function openAccountMenu(){
  accountMenu.classList.remove("closed");
}
function closeAccountMenu(){
  accountMenu.classList.add("closed");
}

accountBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  accountMenu.classList.contains("closed") ? openAccountMenu() : closeAccountMenu();
});

document.addEventListener("click", (e) => {
  if(!accountMenu.contains(e.target) && e.target !== accountBtn){
    closeAccountMenu();
  }
});

async function fetchProfile(userId){
  if(!supabaseClient || !userId) return null;
  try{
    const { data, error } = await supabaseClient
      .from(TABLE_PROFILES)
      .select("id, username, avatar_url")
      .eq("id", userId)
      .maybeSingle();

    if(error) throw error;
    return data;
  }catch(err){
    console.warn("No se pudo cargar el perfil:", err);
    return null;
  }
}

async function updateAccountUI(user){
  currentUser = user;

  if(user){
    currentProfile = await fetchProfile(user.id);

    accountMenuLoggedOut.classList.add("hidden");
    accountMenuLoggedIn.classList.remove("hidden");

    const displayName = currentProfile?.username || user.email || "";
    accountMenuEmail.textContent = displayName;

    /* Punto 22: foto de perfil desde la tabla profiles (avatar_url) */
    const avatarUrl = currentProfile?.avatar_url || user.user_metadata?.avatar_url;
    if(avatarUrl){
      accountAvatarImg.src = avatarUrl;
      accountAvatarImg.classList.remove("hidden");
      accountIconDefault.classList.add("hidden");
    }else{
      accountAvatarImg.classList.add("hidden");
      accountIconDefault.classList.remove("hidden");
    }

    /* Avatar circular grande en la cabecera del dropdown */
    const menuAvatarImg = document.getElementById("accountMenuAvatarImg");
    const menuInitial = document.getElementById("accountMenuInitial");
    if(menuAvatarImg && menuInitial){
      if(avatarUrl){
        menuAvatarImg.src = avatarUrl;
        menuAvatarImg.classList.remove("hidden");
        menuInitial.classList.add("hidden");
      }else{
        menuAvatarImg.classList.add("hidden");
        menuInitial.classList.remove("hidden");
        menuInitial.textContent = (displayName || "?").trim().charAt(0).toUpperCase();
      }
    }

    if(HISTORY_TABLES_READY){
      loadContinueWatching();
      loadBecauseYouWatched();
    }else{
      document.getElementById("continueWatchingSection").classList.add("hidden");
      document.getElementById("becauseYouWatchedSection").classList.add("hidden");
    }
  }else{
    currentProfile = null;
    accountMenuLoggedOut.classList.remove("hidden");
    accountMenuLoggedIn.classList.add("hidden");
    accountAvatarImg.classList.add("hidden");
    accountIconDefault.classList.remove("hidden");

    document.getElementById("continueWatchingSection").classList.add("hidden");
    document.getElementById("becauseYouWatchedSection").classList.add("hidden");
  }
}

async function initAuth(){
  if(!supabaseClient){
    console.warn("Supabase no está configurado. Define SUPABASE_URL y SUPABASE_ANON_KEY.");
    updateAccountUI(null);
    return;
  }

  const { data: { session } } = await supabaseClient.auth.getSession();
  await updateAccountUI(session?.user || null);

  supabaseClient.auth.onAuthStateChange((_event, session) => {
    updateAccountUI(session?.user || null);
  });
}

function openAuthModal(mode){
  document.getElementById("authOverlay")?.remove();
  const overlay = document.createElement("div");
  overlay.id = "authOverlay";
  overlay.className = "auth-overlay";
  overlay.innerHTML = `
    <form class="auth-box" id="authForm">
      <h2>${mode === "signup" ? "Crear cuenta" : "Iniciar sesión"}</h2>
      <label for="authEmail">Correo electrónico</label>
      <input id="authEmail" type="email" autocomplete="email" required>
      <label for="authPassword">Contraseña${mode === "signup" ? " (mínimo 6 caracteres)" : ""}</label>
      <input id="authPassword" type="password" autocomplete="${mode === "signup" ? "new-password" : "current-password"}" minlength="6" required>
      <div class="auth-error" id="authError" role="alert"></div>
      <div class="auth-actions">
        <button type="button" class="auth-cancel" id="authCancel">Cancelar</button>
        <button type="submit" class="auth-submit">${mode === "signup" ? "Registrarse" : "Entrar"}</button>
      </div>
    </form>`;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.addEventListener("click", (event) => { if(event.target === overlay) close(); });
  overlay.querySelector("#authCancel").addEventListener("click", close);
  overlay.querySelector("#authEmail").focus();
  overlay.querySelector("#authForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = overlay.querySelector("#authEmail").value.trim();
    const password = overlay.querySelector("#authPassword").value;
    const errorBox = overlay.querySelector("#authError");
    const showError = (message) => {
      errorBox.textContent = message;
      errorBox.style.display = "block";
    };
    if(!supabaseClient){ showError("Supabase no está configurado todavía."); return; }
    const { error } = mode === "signup"
      ? await supabaseClient.auth.signUp({ email, password })
      : await supabaseClient.auth.signInWithPassword({ email, password });
    if(error){
      showError(error.message);
    }else if(mode === "signup"){
      showError("Cuenta creada. Revisa tu correo si se requiere confirmación.");
      errorBox.style.background = "rgba(46,204,113,.16)";
      errorBox.style.color = "#8fd9ad";
    }else{
      close();
      closeAccountMenu();
    }
  });
}

document.getElementById("btnLogin")?.addEventListener("click", () => openAuthModal("login"));
document.getElementById("btnSignup")?.addEventListener("click", () => openAuthModal("signup"));

document.getElementById("btnLogout")?.addEventListener("click", async () => {
  if(!supabaseClient) return;
  await supabaseClient.auth.signOut();
  closeAccountMenu();
});

document.getElementById("btnMyList")?.addEventListener("click", (e) => {
  e.preventDefault();
  if(!HISTORY_TABLES_READY){
    alert("Mi Lista estará disponible cuando se cree la tabla correspondiente en Supabase.");
    return;
  }
  location.href = "watchlist.html";
});

document.getElementById("btnHistory")?.addEventListener("click", (e) => {
  e.preventDefault();
  if(!HISTORY_TABLES_READY){
    alert("El Historial estará disponible cuando se cree la tabla correspondiente en Supabase.");
    return;
  }
  location.href = "historial.html";
});

/* ============================================================
   SUPABASE — HISTORIAL Y MI LISTA
   ------------------------------------------------------------
   AJUSTAR nombres de columnas a tu esquema real de TABLE_HISTORY.
   Se asume (ejemplo típico):
     user_id, tmdb_id, media_type ('movie'|'tv'),
     progress_seconds, duration_seconds,
     season_number, episode_number, episode_still_path,
     updated_at
   ============================================================ */

async function loadContinueWatching(){
  const section = document.getElementById("continueWatchingSection");
  const row = document.getElementById("continueWatching");

  if(!supabaseClient || !currentUser){
    section.classList.add("hidden");
    return;
  }

  try{
    const { data, error } = await supabaseClient
      .from(TABLE_HISTORY)
      .select("*")
      .eq("user_id", currentUser.id)
      .order("created_at", { ascending:false })
      .limit(20);

    if(error) throw error;

    if(!data || !data.length){
      section.classList.add("hidden");
      return;
    }

    section.classList.remove("hidden");
    row.innerHTML = "";

    for(const entry of data){
      const card = await continueWatchingCard(entry);
      if(card) row.appendChild(card);
    }

  }catch(err){
    console.error("No se pudo cargar 'Seguir viendo':", err);
    section.classList.add("hidden");
  }
}

async function continueWatchingCard(entry){
  const { item: tmdbItem, type } = await fetchTmdbByMovieId(entry.movie_id);
  if(!tmdbItem) return null;
  await window.PelisVidCatalog.loadCatalog().catch(() => []);
  if(!window.PelisVidCatalog.isAvailable(type, entry.movie_id)) return null;

  const title = titleOf(tmdbItem);
  const backdropUrl = backdrop(tmdbItem.backdrop_path) || fallbackPoster();

  const card = document.createElement("article");
  card.className = "continue-card animate-fadeIn";

  card.innerHTML = `
    <img class="backdrop" loading="lazy" src="${backdropUrl}" alt="${escapeHTML(title)}">
    <span class="fallback-title">${escapeHTML(title)}</span>
    <span class="play-hint">
      <span class="lci text-[14px]"><svg class="lucide lucide-play" viewBox="0 0 24 24"><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" fill="currentColor"/></svg></span>
    </span>
  `;

  /* Logo TMDB superpuesto en vez del título de respaldo, si existe */
  fetchLogo(tmdbItem).then(logoUrl => {
    if(!logoUrl) return;
    const logoImg = document.createElement("img");
    logoImg.src = logoUrl;
    logoImg.alt = title;
    logoImg.className = "logo";
    logoImg.onload = () => {
      card.querySelector(".fallback-title")?.remove();
      card.insertBefore(logoImg, card.querySelector(".play-hint"));
    };
  });

  card.addEventListener("click", () => {
    location.href = `player.html?id=${entry.movie_id}&type=${type}`;
  });

  return card;
}

/* Punto 10: "Porque viste X" usando recomendaciones TMDB a partir de un título del historial */
async function loadBecauseYouWatched(){
  const section = document.getElementById("becauseYouWatchedSection");
  const row = document.getElementById("becauseYouWatched");
  const titleEl = document.getElementById("becauseYouWatchedTitle");

  if(!supabaseClient || !currentUser){
    section.classList.add("hidden");
    return;
  }

  try{
    const { data, error } = await supabaseClient
      .from(TABLE_HISTORY)
      .select("*")
      .eq("user_id", currentUser.id)
      .order("created_at", { ascending:false })
      .limit(1);

    if(error) throw error;
    if(!data || !data.length){
      section.classList.add("hidden");
      return;
    }

    const seed = data[0];
    const { item: seedItem, type } = await fetchTmdbByMovieId(seed.movie_id);
    if(!seedItem){
      section.classList.add("hidden");
      return;
    }
    const seedTitle = titleOf(seedItem);

    const recs = await tmdbFetch(`/${type}/${seed.movie_id}/recommendations`, {});
    await window.PelisVidCatalog.loadCatalog().catch(() => []);
    const items = window.PelisVidCatalog.filterAvailable(recs.results || []).filter(x => x.poster_path);

    if(!items.length){
      section.classList.add("hidden");
      return;
    }

    titleEl.innerHTML = `
      <span class="lci text-accent text-[19px]"><svg class="lucide lucide-sparkles" viewBox="0 0 24 24"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 2v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 4h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="4" cy="20" r="2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
      Porque viste ${escapeHTML(seedTitle)}
    `;

    section.classList.remove("hidden");
    renderRow("becauseYouWatched", items);

  }catch(err){
    console.error("No se pudo cargar 'Porque viste...':", err);
    section.classList.add("hidden");
  }
}

/* ============================================================
   HERO — BOTÓN "AÑADIR A MI LISTA"
   ------------------------------------------------------------
   AJUSTAR nombres de columnas a tu esquema real de TABLE_MY_LIST.
   Se asume (ejemplo típico): user_id, tmdb_id, media_type, created_at
   ============================================================ */

const ICON_PLUS = '<svg class="lucide lucide-plus" viewBox="0 0 24 24"><path d="M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 5v14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_CHECK = '<svg class="lucide lucide-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

async function setupHeroMyListButton(item){
  const btn = document.getElementById("heroMyList");
  const iconWrap = document.getElementById("heroMyListIcon");
  if(!btn) return;

  btn.classList.remove("active");
  iconWrap.innerHTML = ICON_PLUS;
  btn.onclick = () => toggleMyList(item, btn, iconWrap);

  if(!supabaseClient || !currentUser || !HISTORY_TABLES_READY) return;

  try{
    const { data } = await supabaseClient
      .from(TABLE_MY_LIST)
      .select("id")
      .eq("user_id", currentUser.id)
      .eq("movie_id", item.id)
      .maybeSingle();

    if(data){
      btn.classList.add("active");
      iconWrap.innerHTML = ICON_CHECK;
    }
  }catch(err){
    console.warn("No se pudo verificar Mi Lista:", err);
  }
}

async function toggleMyList(item, btn, iconWrap){
  if(!supabaseClient){
    alert("Supabase no está configurado todavía.");
    return;
  }
  if(!currentUser){
    openAccountMenu();
    return;
  }
  if(!HISTORY_TABLES_READY){
    alert("La tabla \"Mi Lista\" todavía no está creada en Supabase.");
    return;
  }

  const isActive = btn.classList.contains("active");

  try{
    if(isActive){
      await supabaseClient
        .from(TABLE_MY_LIST)
        .delete()
        .eq("user_id", currentUser.id)
        .eq("movie_id", item.id);

      btn.classList.remove("active");
      iconWrap.innerHTML = ICON_PLUS;
    }else{
      const { count } = await supabaseClient
        .from(TABLE_MY_LIST)
        .select("*", { count: "exact", head: true })
        .eq("user_id", currentUser.id);

      if((count || 0) >= MAX_WATCHLIST_ITEMS){
        alert(`Tu lista puede contener hasta ${MAX_WATCHLIST_ITEMS} títulos. Elimina alguno para agregar uno nuevo.`);
        return;
      }

      await supabaseClient
        .from(TABLE_MY_LIST)
        .insert({
          user_id: currentUser.id,
          movie_id: item.id,
        });

      btn.classList.add("active");
      iconWrap.innerHTML = ICON_CHECK;
    }
  }catch(err){
    console.error("No se pudo actualizar Mi Lista:", err);
    alert("No se pudo actualizar Mi Lista. Revisa la consola para más detalles.");
  }
}

/* ============================================================
   INIT
   ============================================================ */

loadHome();
loadProviderChips();
initAuth();
