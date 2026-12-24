/* PelisVidHD — lógica de details.html */
/* ============================================================
   CONFIG
   ============================================================ */
const TMDB_TOKEN = window.PELISVIDHD_CONFIG?.TMDB_ACCESS_TOKEN || "";
const API = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p/";

const params = new URLSearchParams(location.search);
const id = params.get("id");
const type = params.get("type") === "tv" ? "tv" : "movie";

/* ============================================================
   HELPERS
   ============================================================ */
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]));
const img = (path, size="w500") => path ? IMG+size+path : "data:image/svg+xml;charset=UTF-8,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="750"><rect width="100%" height="100%" fill="#151720"/></svg>');
const year = date => date ? date.slice(0,4) : "—";
const pct = value => Math.round((Number(value)||0)*10);
const runtime = minutes => { if(!minutes) return "—"; const h=Math.floor(minutes/60), m=minutes%60; return h?`${h}h ${m}m`:`${m}m`; };
const money = n => n ? new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(n) : "—";

async function api(path){
  if(!TMDB_TOKEN || TMDB_TOKEN.includes("PON_AQUI")) throw new Error("Añade tu TMDB Read Access Token.");
  const response = await fetch(API+path, { headers:{ Authorization:"Bearer "+TMDB_TOKEN, accept:"application/json" } });
  if(!response.ok) throw new Error("TMDB respondió con HTTP "+response.status);
  return response.json();
}

/* ============================================================
   RENDER HERO
   ============================================================ */
function renderMain(data, credits){
  const title = data.title || data.name || "Sin título";
  const date = data.release_date || data.first_air_date || "";
  const score = pct(data.vote_average);

  document.title = title + " - PelisVidHD";

  const backdropUrl = data.backdrop_path ? img(data.backdrop_path,"original") : img(data.poster_path,"original");
  document.getElementById("pageBackdrop").style.backgroundImage = 'url("'+backdropUrl+'")';

  document.getElementById("heroContent").innerHTML = `
    <img class="hero-poster w-[150px] sm:w-[190px] md:w-[220px] mx-auto md:mx-0 aspect-[2/3] object-cover rounded-[13px]" src="${img(data.poster_path)}" alt="${esc(title)}">
    <div class="text-center md:text-left">
      <div class="text-[#b9beca] uppercase tracking-[2px] text-[11px] font-extrabold mb-3">${type==="tv"?"Serie":"Película"} · PelisVidHD</div>
      <h1 id="heroTitle" class="text-[32px] sm:text-[52px] md:text-[62px] leading-[.98] tracking-[-1.5px] sm:tracking-[-2.5px] font-black mb-4">${esc(title)}</h1>
      <img id="heroLogo" class="hidden max-w-[260px] sm:max-w-[380px] md:max-w-[440px] max-h-[80px] sm:max-h-[120px] md:max-h-[140px] w-auto object-contain object-center mx-auto md:mx-0 mb-4 drop-shadow-[0_8px_30px_rgba(0,0,0,.5)]" alt="${esc(title)}">
      <div class="flex flex-wrap items-center justify-center md:justify-start gap-x-4 gap-y-2 text-[#c4c8d1] text-[13px] mb-4">
        <span class="flex items-center gap-1.5"><span class="lci text-[13px]"><svg class="lucide lucide-calendar" viewBox="0 0 24 24"><path d="M8 2v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M16 2v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 9h18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>${year(date)}</span>
        <span class="opacity-30">•</span>
        <span class="flex items-center gap-1.5"><span class="lci text-[13px]"><svg class="lucide lucide-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 6v6l4 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>${type==="movie" ? runtime(data.runtime) : `${data.number_of_seasons||0} temporadas`}</span>
        <span class="opacity-30">•</span>
        <span class="flex items-center gap-1.5 text-[#ffc82e] font-bold"><span class="lci text-[13px]"><svg class="lucide lucide-star" viewBox="0 0 24 24"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z" fill="currentColor"/></svg></span>${Number(data.vote_average||0).toFixed(1)} / 10</span>
        <div class="score-donut" style="--score:${score}%"><span>${score}%</span></div>
      </div>
      <div id="genres" class="flex gap-2 flex-wrap justify-center md:justify-start mb-6">${(data.genres||[]).map(g=>`<span class="genre-pill">${esc(g.name)}</span>`).join("")}</div>
      <div class="flex items-center justify-center md:justify-start gap-3 flex-wrap">
        <a class="btn-play inline-flex items-center justify-center gap-2 px-[27px] py-[13px] rounded-full text-[13px] font-extrabold text-white transition duration-200 hover:-translate-y-0.5 active:scale-95" href="#reproductor">
          <span class="lci text-[14px]"><svg class="lucide lucide-play" viewBox="0 0 24 24"><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" fill="currentColor"/></svg></span>
          Reproducir
        </a>
        <button id="btnWatchlist" onclick="saveItem('watchlist')" class="icon-btn" title="Watchlist" aria-label="Watchlist">
          <span class="lci text-[19px]"><svg class="lucide lucide-plus" viewBox="0 0 24 24"><path d="M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 5v14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
        </button>
        <button id="btnFavorite" onclick="saveItem('favorite')" class="icon-btn" title="Favorito" aria-label="Favorito">
          <span class="lci text-[19px]"><svg class="lucide lucide-heart" viewBox="0 0 24 24"><path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
        </button>
      </div>
    </div>
  `;

  document.getElementById("story").textContent = data.overview || "No hay sinopsis disponible.";

  document.getElementById("facts").innerHTML = `
    <div class="fact-row"><b>Estado</b><span>${esc(data.status||"—")}</span></div>
    <div class="fact-row"><b>Idioma original</b><span>${esc((data.original_language||"—").toUpperCase())}</span></div>
    <div class="fact-row"><b>Popularidad</b><span>${Number(data.popularity||0).toFixed(0)}</span></div>
    <div class="fact-row"><b>Votos</b><span>${Number(data.vote_count||0).toLocaleString()}</span></div>
  `;

  const companies = (data.production_companies||[]).map(x=>x.name).filter(Boolean);
  const countries = (data.production_countries||[]).map(x=>x.name).filter(Boolean);
  document.getElementById("extraInfo").innerHTML = `
    <div class="detail-box"><div class="detail-label">Presupuesto</div><div class="detail-value">${money(data.budget)}</div></div>
    <div class="detail-box"><div class="detail-label">Recaudación</div><div class="detail-value">${money(data.revenue)}</div></div>
    <div class="detail-box"><div class="detail-label">Producción</div><div class="detail-value">${esc(companies.join(", ")||"—")}</div></div>
    <div class="detail-box"><div class="detail-label">Países</div><div class="detail-value">${esc(countries.join(", ")||"—")}</div></div>
  `;

  document.getElementById("cast").innerHTML = (credits.cast||[]).slice(0,7).map(person => `
    <div class="cast-card">
      <img loading="lazy" src="${img(person.profile_path,"w185")}" alt="${esc(person.name)}">
      <div class="cast-name">${esc(person.name)}</div>
      <div class="cast-role">${esc(person.character||"")}</div>
    </div>`).join("") || '<span class="text-[#777f8b] text-xs">No hay reparto disponible.</span>';

  fetchLogo(data).then(logoUrl => {
    if(!logoUrl) return;
    const logoImg = document.getElementById("heroLogo");
    const titleEl = document.getElementById("heroTitle");
    if(!logoImg) return;
    logoImg.src = logoUrl;
    logoImg.onload = () => {
      logoImg.classList.remove("hidden");
      titleEl?.classList.add("hidden");
    };
  });
}

/* ============================================================
   LOGO TMDB (reemplaza el título por el logo oficial cuando existe)
   ============================================================ */
async function fetchLogo(data){
  try{
    const endpoint = type==="tv" ? "tv" : "movie";
    const imagesData = await api(`/${endpoint}/${encodeURIComponent(id)}/images?include_image_language=es,en,null`);
    const logos = imagesData.logos || [];
    if(!logos.length) return null;

    const pick =
      logos.find(l => l.iso_639_1 === "es") ||
      logos.find(l => l.iso_639_1 === "en") ||
      logos.find(l => !l.iso_639_1) ||
      logos[0];

    return pick ? img(pick.file_path, "w500") : null;
  }catch(err){
    console.warn("No se pudo obtener el logo TMDB:", err);
    return null;
  }
}

/* ============================================================
   PROVIDERS
   ============================================================ */
function renderProviders(data){
  const region = data.results?.AR || data.results?.US || Object.values(data.results||{})[0];
  const providers = [...(region?.flatrate||[]), ...(region?.free||[])];
  const unique = providers.filter((x,i,a)=>a.findIndex(y=>y.provider_id===x.provider_id)===i).slice(0,8);

  document.getElementById("providers").innerHTML = unique.length ? `
    <div class="flex gap-4 flex-wrap">${unique.map(x=>`
      <div class="provider-chip-static">
        <img loading="lazy" src="${img(x.logo_path,"w92")}" alt="${esc(x.provider_name)}">
        <span>${esc(x.provider_name)}</span>
      </div>`).join("")}</div>
    ${region?.link ? `<a class="inline-flex items-center gap-1.5 mt-4 text-accent text-xs font-semibold" target="_blank" rel="noopener" href="${esc(region.link)}">Ver opciones en TMDB <span class="lci text-[11px]"><svg class="lucide lucide-arrow-up-right" viewBox="0 0 24 24"><path d="M7 7h10v10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 17 17 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span></a>` : ""}
  ` : '<span class="text-[#777f8b] text-xs">No hay plataformas disponibles para esta región.</span>';
}

/* ============================================================
   TRAILER
   ============================================================ */
function renderTrailer(data){
  const video = (data.results||[]).find(x=>x.site==="YouTube"&&x.type==="Trailer") || (data.results||[]).find(x=>x.site==="YouTube");
  document.getElementById("trailer").innerHTML = video
    ? `<iframe src="https://www.youtube.com/embed/${encodeURIComponent(video.key)}?rel=0" title="${esc(video.name)}" allowfullscreen></iframe>`
    : '<div class="no-trailer">No hay trailer disponible.</div>';
}

/* ============================================================
   RECOMENDACIONES
   ============================================================ */
function renderRecommendations(items){
  document.getElementById("recommendations").innerHTML = (items||[]).filter(x=>x.poster_path).slice(0,14).map(item=>{
    const title = item.title || item.name || "Sin título";
    const media = item.media_type==="tv" ? "tv" : item.media_type==="movie" ? "movie" : type;
    const score = pct(item.vote_average);
    return `
    <a class="card-wrap" href="details.html?id=${encodeURIComponent(item.id)}&type=${media}">
      <div class="card">
        <img loading="lazy" src="${img(item.poster_path)}" alt="${esc(title)}">
        <div class="score" style="--score:${score}%"><span>${score}%</span></div>
      </div>
      <div class="card-meta">
        <div class="card-title" style="font-size:11px;line-height:14px;font-weight:800;width:100%;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;">${esc(title)}</div>
        <div class="card-sub" style="font-size:10px;line-height:13px;width:100%;min-width:0;overflow:hidden;">${year(item.release_date||item.first_air_date)}</div>
      </div>
    </a>`;
  }).join("") || '<span class="text-[#777f8b] text-xs">No hay recomendaciones.</span>';
}

/* ============================================================
   EPISODIOS (series)
   ============================================================ */
async function loadSeason(seasonNumber){
  const list = document.getElementById("episodesList");
  list.innerHTML = '<div class="episode-loading">Cargando episodios…</div>';
  try{
    const season = await api(`/tv/${encodeURIComponent(id)}/season/${encodeURIComponent(seasonNumber)}?language=es-ES`);
    const episodes = season.episodes || [];
    if(!episodes.length){
      list.innerHTML = '<div class="episode-empty">No hay episodios disponibles para esta temporada.</div>';
      return;
    }
    list.innerHTML = episodes.map(ep=>{
      const image = ep.still_path ? img(ep.still_path,"w300") : img(null);
      const score = Number(ep.vote_average||0);
      const date = ep.air_date ? new Date(ep.air_date+"T00:00:00").toLocaleDateString("es-ES",{day:"2-digit",month:"short",year:"numeric"}) : "Sin fecha";
      return `<a class="episode" href="player.html?id=${encodeURIComponent(id)}&type=tv&season=${encodeURIComponent(seasonNumber)}&episode=${encodeURIComponent(ep.episode_number)}">
        <img class="episode-thumb" loading="lazy" src="${image}" alt="${esc(ep.name||"Episodio")}">
        <div class="episode-info">
          <div class="episode-number">Episodio ${ep.episode_number}</div>
          <div class="episode-title">${esc(ep.name||"Sin título")}</div>
          <div class="episode-overview">${esc(ep.overview||"Sin descripción disponible.")}</div>
        </div>
        <div class="episode-meta">
          <span class="flex items-center gap-1"><span class="lci text-[11px]"><svg class="lucide lucide-calendar" viewBox="0 0 24 24"><path d="M8 2v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M16 2v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 9h18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>${esc(date)}</span>
          ${ep.runtime?`<span class="flex items-center gap-1"><span class="lci text-[11px]"><svg class="lucide lucide-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 6v6l4 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>${ep.runtime}m</span>`:""}
          ${score?`<span class="episode-score"><span class="lci text-[9px]"><svg class="lucide lucide-star" viewBox="0 0 24 24"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z" fill="currentColor"/></svg></span>${score.toFixed(1)}</span>`:""}
        </div>
      </a>`;
    }).join("");
  }catch(error){
    console.error(error);
    list.innerHTML = `<div class="episode-empty">No se pudieron cargar los episodios.</div>`;
  }
}

function setupSeasons(data){
  if(type!=="tv") return;
  const section = document.getElementById("episodesSection");
  const select = document.getElementById("seasonSelect");
  const seasons = (data.seasons||[]).filter(season=>season.episode_count>0);
  if(!seasons.length) return;
  section.classList.remove("hidden");
  select.innerHTML = seasons.map(season=>`<option value="${season.season_number}">${esc(season.name||`Temporada ${season.season_number}`)}</option>`).join("");
  select.addEventListener("change", ()=>loadSeason(select.value));
  const preferred = seasons.find(x=>x.season_number===1) || seasons.find(x=>x.season_number===0) || seasons[0];
  select.value = preferred.season_number;
  loadSeason(preferred.season_number);
}

/* ============================================================
   MI LISTA / FAVORITOS (localStorage simple)
   ============================================================ */
function saveItem(kind){
  const key = "pelisvidhd_"+kind;
  const list = JSON.parse(localStorage.getItem(key)||"[]");
  const numericId = Number(id);
  const next = list.includes(numericId) ? list.filter(x=>x!==numericId) : [...list, numericId];
  localStorage.setItem(key, JSON.stringify(next));

  const btnId = kind==="watchlist" ? "btnWatchlist" : "btnFavorite";
  const btn = document.getElementById(btnId);
  if(btn) btn.classList.toggle("active", next.includes(numericId));
}

/* ============================================================
   NAV: cuenta / búsqueda (mismo comportamiento que index.html)
   ============================================================ */
const accountBtn = document.getElementById("accountBtn");
const accountMenu = document.getElementById("accountMenu");
accountBtn?.addEventListener("click", (e)=>{
  e.stopPropagation();
  accountMenu.classList.toggle("closed");
});
document.addEventListener("click", (e)=>{
  if(!accountMenu.classList.contains("closed") && !accountMenu.contains(e.target) && e.target!==accountBtn){
    accountMenu.classList.add("closed");
  }
});

/* El buscador en página lo maneja assets/js/catalog.js */

/* ============================================================
   INIT
   ============================================================ */
(async()=>{
  if(!id){
    document.getElementById("heroContent").innerHTML = '<div class="error-box col-span-full"><h2 class="text-lg font-bold mb-2">Falta el ID</h2><p class="text-sm text-[#8b909c]">Ejemplo: details.html?id=550&type=movie</p></div>';
    return;
  }
  try{
    const endpoint = type==="tv" ? "tv" : "movie";
    const [details, credits, recommendations, providers, videos] = await Promise.all([
      api(`/${endpoint}/${encodeURIComponent(id)}?language=es-ES`),
      api(`/${endpoint}/${encodeURIComponent(id)}/credits?language=es-ES`),
      api(`/${endpoint}/${encodeURIComponent(id)}/recommendations?language=es-ES&page=1`),
      api(`/${endpoint}/${encodeURIComponent(id)}/watch/providers`),
      api(`/${endpoint}/${encodeURIComponent(id)}/videos?language=es-ES`)
    ]);
    let catalog = [];
    try{ catalog = await window.PelisVidCatalog.loadCatalog(); }catch(error){ console.error(error); }
    renderMain(details, credits);
    setupSeasons(details);
    renderProviders(providers);
    renderTrailer(videos);
    renderRecommendations(window.PelisVidCatalog.filterAvailable(recommendations.results));
    initInlinePlayer(details);
  }catch(error){
    console.error(error);
    document.getElementById("heroContent").innerHTML = `<div class="error-box col-span-full"><h2 class="text-lg font-bold mb-2">No se pudo cargar</h2><p class="text-sm text-[#8b909c]">${esc(error.message)}</p></div>`;
  }
})();

/* ============================================================
   REPRODUCTOR EN LA PÁGINA (caja inline, fuentes de Supabase)
   ============================================================ */
const SUPABASE_URL = window.PELISVIDHD_CONFIG?.SUPABASE_URL || "";
const SUPABASE_ANON_KEY = window.PELISVIDHD_CONFIG?.SUPABASE_ANON_KEY || "";
let inlineSources = [];
let inlineSelected = null;
let inlineLanguage = null;
let inlineLoadingId = null;
let inlineToken = 0;
let inlineHls = null;
const inlineSeason = Math.max(1, Number(params.get("season")) || 1);
const inlineEpisode = Math.max(1, Number(params.get("episode")) || 1);

function inlineDestroyHls(){
  if(inlineHls){ try{ inlineHls.destroy(); }catch{ /* ya destruido */ } inlineHls = null; }
}
function inlineFavicon(url){
  try{
    const host = new URL(url).hostname;
    return `<img class="server-favicon" src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32" alt="" width="16" height="16" loading="lazy" onerror="this.remove()">`;
  }catch{ return ""; }
}
function inlineFacade(detail){
  inlineToken++;
  inlineLoadingId = null;
  inlineDestroyHls();
  const title = detail.title || detail.name || "Sin título";
  const label = type==="tv" ? `${title} · Temporada ${inlineSeason}, episodio ${inlineEpisode}` : title;
  const backdrop = detail.backdrop_path ? img(detail.backdrop_path,"w1280") : img(detail.poster_path,"w780");
  document.getElementById("playerShell").innerHTML = `
    <button class="player-facade" id="facadePlay" type="button" aria-label="Reproducir ${esc(label)}"
      style="background-image:url('${esc(backdrop)}')">
      <span class="facade-inner">
        <span class="play-big"><span class="lci text-[30px]"><svg class="lucide lucide-play" viewBox="0 0 24 24"><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" fill="currentColor"/></svg></span></span>
        <span class="font-extrabold text-[15px] sm:text-[17px] drop-shadow">${esc(label)}${inlineSelected ? ` · ${esc(inlineSelected.server)} · ${esc(inlineSelected.language)}` : ""}</span>
      </span>
    </button>`;
  document.getElementById("facadePlay").addEventListener("click", ()=>inlinePlay(detail));
}
function inlineSpinner(detail){
  document.getElementById("playerShell").insertAdjacentHTML("beforeend", `
    <div class="absolute inset-0 grid place-items-center bg-black/55 z-[3]" id="playerSpinner" role="status" aria-live="polite">
      <div class="flex flex-col items-center gap-4">
        <span class="spinner"></span>
        <span class="font-bold text-[14px]">Cargando servidor…</span>
      </div>
    </div>`);
}
function inlineHideSpinner(token, detail){
  if(token !== inlineToken) return;
  inlineLoadingId = null;
  document.getElementById("playerSpinner")?.remove();
  inlineRenderPanel(detail);
}
function inlinePlay(detail){
  if(!inlineSelected) return;
  const token = ++inlineToken;
  inlineLoadingId = inlineSelected.id;
  inlineRenderPanel(detail);
  try{
    localStorage.setItem("pelisvidhd:playback-prefs", JSON.stringify({
      languageCode: inlineSelected.languageCode, serverName: inlineSelected.server,
    }));
    const key = "pelisvidhd:continue";
    const list = JSON.parse(localStorage.getItem(key)||"[]")
      .filter(item=>!(item.type===type && String(item.id)===String(id)));
    list.unshift({
      id: Number(id), type,
      title: detail.title || detail.name,
      poster: img(detail.poster_path,"w342"),
      backdrop: img(detail.backdrop_path,"w780"),
      season: type==="tv" ? inlineSeason : null,
      episode: type==="tv" ? inlineEpisode : null,
      updatedAt: Date.now(),
    });
    localStorage.setItem(key, JSON.stringify(list.slice(0,24)));
  }catch{ /* sin almacenamiento */ }
  const shell = document.getElementById("playerShell");
  const title = detail.title || detail.name || "";
  const isHls = inlineSelected.sourceType==="hls" || /\.m3u8(\?|$)/i.test(inlineSelected.url);
  const isDirect = inlineSelected.sourceType==="direct" || /\.(mp4|webm|mov)(\?|$)/i.test(inlineSelected.url);
  if(isHls || isDirect){
    shell.innerHTML = `<video controls autoplay playsinline poster="${esc(img(detail.backdrop_path,"w1280"))}" aria-label="${esc(title)}"></video>`;
    inlineSpinner(detail);
    const video = shell.querySelector("video");
    const done = ()=>inlineHideSpinner(token, detail);
    video.addEventListener("canplay", done, { once:true });
    video.addEventListener("playing", done, { once:true });
    video.addEventListener("error", done, { once:true });
    setTimeout(done, 20000);
    if(isHls && !video.canPlayType("application/vnd.apple.mpegurl") && window.Hls?.isSupported()){
      inlineDestroyHls();
      inlineHls = new window.Hls();
      inlineHls.on(window.Hls.Events.MANIFEST_PARSED, ()=>video.play().catch(()=>{}));
      inlineHls.on(window.Hls.Events.ERROR, (_e, data)=>{ if(data?.fatal) done(); });
      inlineHls.loadSource(inlineSelected.url);
      inlineHls.attachMedia(video);
    }else{
      video.src = inlineSelected.url;
      video.play().catch(()=>{});
    }
    return;
  }
  shell.innerHTML = `<iframe src="${esc(inlineSelected.url)}" title="Reproductor de ${esc(title)} en ${esc(inlineSelected.server)}"
    allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen
    referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  inlineSpinner(detail);
  shell.querySelector("iframe").addEventListener("load", ()=>inlineHideSpinner(token, detail), { once:true });
  setTimeout(()=>inlineHideSpinner(token, detail), 20000);
}
function inlineRenderPanel(detail){
  const panel = document.getElementById("sourcePanel");
  if(!inlineSources.length){
    panel.innerHTML = `
      <div class="px-4 pt-4 text-[13px] text-[#b9bdc6]">
        Todavía no hay servidores para este ${type==="tv" ? "episodio" : "título"} en Supabase
        (<code>playback_sources</code>, <code>tmdb_id = ${esc(id)}</code>${type==="tv" ? `, temporada ${inlineSeason}, episodio ${inlineEpisode}` : ""}).
      </div>`;
    return;
  }
  const languages = [...new Map(inlineSources.map(s=>[s.languageCode, s.language])).entries()];
  if(!languages.some(([code])=>code===inlineLanguage)){
    inlineLanguage = inlineSelected?.languageCode || languages[0][0];
  }
  const languageSources = inlineSources.filter(s=>s.languageCode===inlineLanguage);
  panel.innerHTML = `
    <div class="source-row">
      <h3>Idiomas</h3>
      <div class="source-list" role="listbox" aria-label="Idiomas disponibles">
        ${languages.map(([code,label])=>{
          const count = inlineSources.filter(s=>s.languageCode===code).length;
          return `<button type="button" class="source-pill ${code===inlineLanguage ? "active" : ""}" data-language="${esc(code)}">
            ${esc(label)} <span class="opacity-60">(${count})</span></button>`;
        }).join("")}
      </div>
    </div>
    <div class="source-row">
      <h3>Servidores</h3>
      <div class="source-list" role="listbox" aria-label="Servidores disponibles">
        ${languageSources.map(s=>`
          <button type="button" class="source-pill ${inlineSelected?.id===s.id ? "active" : ""}" data-source="${esc(s.id)}" aria-busy="${String(inlineLoadingId)===String(s.id)}">
            ${String(inlineLoadingId)===String(s.id)
              ? `<span class="spinner" style="width:15px;height:15px;border-width:2px"></span>`
              : `<span class="server-dot"></span>${inlineFavicon(s.url)}`}
            ${esc(s.server)}${s.quality ? ` <span class="opacity-60">${esc(s.quality)}</span>` : ""}
          </button>`).join("")}
      </div>
    </div>`;
  panel.querySelectorAll("[data-language]").forEach(btn=>btn.addEventListener("click", ()=>{
    inlineLanguage = btn.dataset.language;
    if(inlineSelected?.languageCode !== inlineLanguage){
      inlineSelected = inlineSources.find(s=>s.languageCode===inlineLanguage) || inlineSelected;
      inlineFacade(detail);
    }
    inlineRenderPanel(detail);
  }));
  panel.querySelectorAll("[data-source]").forEach(btn=>btn.addEventListener("click", ()=>{
    inlineSelected = inlineSources.find(s=>String(s.id)===btn.dataset.source);
    inlineLanguage = inlineSelected?.languageCode || inlineLanguage;
    inlinePlay(detail);
  }));
}
async function initInlinePlayer(detail){
  const panel = document.getElementById("sourcePanel");
  inlineFacade(detail);
  panel.innerHTML = `
    <div class="px-4 pt-4 flex items-center gap-3 text-[13px] font-bold text-[#b9bdc6]">
      <span class="spinner" style="width:18px;height:18px;border-width:3px"></span> Buscando servidores…
    </div>`;
  try{
    const query = new URLSearchParams({
      select: "*", tmdb_id: "eq."+id, media_type: "eq."+type,
      is_active: "eq.true", order: "priority.asc,created_at.asc",
    });
    if(type==="tv"){
      query.set("season_number", "eq."+inlineSeason);
      query.set("episode_number", "eq."+inlineEpisode);
    }
    const response = await fetch(`${SUPABASE_URL}/rest/v1/playback_sources?${query}`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer "+SUPABASE_ANON_KEY },
    });
    if(!response.ok) throw new Error("Supabase respondió con HTTP "+response.status);
    const rows = await response.json();
    inlineSources = rows
      .filter(row=>/^https:\/\//i.test(row.embed_url||""))
      .map(row=>({
        id: row.id,
        server: row.server_name || "Servidor",
        language: row.language_label || row.language_code || "Latino",
        languageCode: row.language_code || "lat",
        quality: row.quality || "",
        url: row.embed_url,
        sourceType: row.source_type || "embed",
      }));
  }catch(error){
    inlineSources = [];
    panel.innerHTML = `<div class="px-4 pt-4 text-[13px] text-[#ff8a8a]">No se pudieron cargar los servidores: ${esc(error.message)}</div>`;
    return;
  }
  const prefs = (()=>{ try{ return JSON.parse(localStorage.getItem("pelisvidhd:playback-prefs")||"{}"); }catch{ return {}; } })();
  inlineSelected = inlineSources.find(s=>s.languageCode===prefs.languageCode && s.server===prefs.serverName)
    || inlineSources.find(s=>s.languageCode===prefs.languageCode)
    || inlineSources.find(s=>s.server===prefs.serverName)
    || inlineSources[0] || null;
  inlineLanguage = inlineSelected?.languageCode || null;
  inlineRenderPanel(detail);
  inlineFacade(detail);

  try{
    if(localStorage.getItem("pelisvidhd:server-warning")==="off") document.getElementById("serverWarning")?.remove();
  }catch{ /* sin almacenamiento */ }
  document.getElementById("warningClose")?.addEventListener("click", ()=>{
    try{ localStorage.setItem("pelisvidhd:server-warning","off"); }catch{ /* sin almacenamiento */ }
    document.getElementById("serverWarning")?.remove();
  });
  document.getElementById("shareBtn")?.addEventListener("click", async ()=>{
    const title = detail.title || detail.name || "PelisVidHD";
    try{
      if(navigator.share) await navigator.share({ title: title+" — PelisVidHD", url: location.href });
      else { await navigator.clipboard.writeText(location.href); alert("Enlace copiado"); }
    }catch{ /* el usuario canceló */ }
  });
  document.getElementById("lightsBtn")?.addEventListener("click", (event)=>{
    const active = document.body.classList.toggle("lights-off");
    event.currentTarget.setAttribute("aria-pressed", String(active));
    if(active) document.getElementById("reproductor").scrollIntoView({ behavior:"smooth", block:"center" });
  });
  document.getElementById("fullBtn")?.addEventListener("click", ()=>{
    const card = document.getElementById("reproductor");
    if(document.fullscreenElement) document.exitFullscreen?.();
    else card.requestFullscreen?.() || card.webkitRequestFullscreen?.();
  });
}
