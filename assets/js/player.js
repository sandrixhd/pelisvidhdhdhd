/* PelisVidHD — lógica de player.html */
/* ============================================================
   PelisVidHD — Reproductor
   Mismo diseño que index.html / details.html.
   Fuentes: tabla playback_sources de Supabase (solo lectura).
   ============================================================ */
const TMDB_TOKEN = window.PELISVIDHD_CONFIG?.TMDB_ACCESS_TOKEN || "";
const SUPABASE_URL = window.PELISVIDHD_CONFIG?.SUPABASE_URL || "";
const SUPABASE_ANON_KEY = window.PELISVIDHD_CONFIG?.SUPABASE_ANON_KEY || "";
const API = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p/";

const params = new URLSearchParams(location.search);
const id = params.get("id");
const type = params.get("type") === "tv" ? "tv" : "movie";
let season = Math.max(1, Number(params.get("season")) || 1);
let episode = Math.max(1, Number(params.get("episode")) || 1);

const $ = (selector) => document.querySelector(selector);
const esc = (v) => String(v ?? "").replace(/[&<>\"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]));
const img = (path, size = "w500") => path ? IMG + size + path : "";
const yearOf = (date) => date ? date.slice(0, 4) : "—";
const runtimeOf = (minutes) => {
  if (!minutes) return "—";
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
};

let detail = null;
let sources = [];
let selected = null;
let selectedLanguage = null;
let loadingId = null;
let playToken = 0;
let hls = null;
let nextEpisodeInfo = null;

async function tmdb(path) {
  const response = await fetch(API + path, {
    headers: { Authorization: "Bearer " + TMDB_TOKEN, accept: "application/json" },
  });
  if (!response.ok) throw new Error("TMDB respondió con HTTP " + response.status);
  return response.json();
}

async function loadSources() {
  const query = new URLSearchParams({
    select: "*",
    tmdb_id: "eq." + id,
    media_type: "eq." + type,
    is_active: "eq.true",
    order: "priority.asc,created_at.asc",
  });
  if (type === "tv") {
    query.set("season_number", "eq." + season);
    query.set("episode_number", "eq." + episode);
  }
  const response = await fetch(`${SUPABASE_URL}/rest/v1/playback_sources?${query}`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + SUPABASE_ANON_KEY },
  });
  if (!response.ok) throw new Error("Supabase respondió con HTTP " + response.status);
  const rows = await response.json();
  return rows
    .filter((row) => /^https:\/\//i.test(row.embed_url || ""))
    .map((row) => ({
      id: row.id,
      server: row.server_name || "Servidor",
      language: row.language_label || row.language_code || "Latino",
      languageCode: row.language_code || "lat",
      quality: row.quality || "",
      url: row.embed_url,
      sourceType: row.source_type || "embed",
    }));
}

function setAccentFromImage(url) {
  if (!url) return;
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.onload = () => {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 24;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(image, 0, 0, 24, 24);
      const data = ctx.getImageData(0, 0, 24, 24).data;
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < data.length; i += 4) {
        const mx = Math.max(data[i], data[i + 1], data[i + 2]);
        const mn = Math.min(data[i], data[i + 1], data[i + 2]);
        if (mx < 40 || mx - mn < 25) continue;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
      }
      if (n > 8) {
        r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
        const dark = (v) => Math.round(v * 0.72);
        document.documentElement.style.setProperty("--accent-rgb", `${r} ${g} ${b}`);
        document.documentElement.style.setProperty("--accent2-rgb", `${dark(r)} ${dark(g)} ${dark(b)}`);
      }
    } catch { /* sin CORS: queda el acento por defecto */ }
  };
  image.src = url;
}

async function fetchLogo() {
  try {
    const data = await tmdb(`/${type}/${id}/images?include_image_language=es,en,null`);
    const logos = (data.logos || []).filter((logo) => logo.file_path);
    const rank = (logo) => logo.iso_639_1 === "es" ? 0 : logo.iso_639_1 === "en" ? 1 : 2;
    logos.sort((a, b) => rank(a) - rank(b) || (b.vote_average || 0) - (a.vote_average || 0));
    if (!logos.length) return;
    const logoEl = $("#logo");
    logoEl.src = img(logos[0].file_path, logos[0].file_path.endsWith(".svg") ? "original" : "w500");
    logoEl.alt = detail.title || detail.name || "";
    logoEl.classList.remove("hidden");
    $("#title").classList.add("hidden");
  } catch { /* el logo es opcional */ }
}

function facade() {
  playToken++;
  loadingId = null;
  destroyHls();
  const label = type === "tv"
    ? `${detail.title || detail.name} · Temporada ${season}, episodio ${episode}`
    : (detail.title || detail.name);
  const backdrop = img(detail.backdrop_path, "w1280") || img(detail.poster_path, "w780");
  $("#playerShell").innerHTML = `
    <button class="player-facade" id="facadePlay" type="button" aria-label="Reproducir ${esc(label)}"
      style="background-image:url('${esc(backdrop)}')">
      <span class="facade-inner">
        <span class="play-big">
          <span class="lci text-[30px]"><svg class="lucide lucide-play" viewBox="0 0 24 24"><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" fill="currentColor"/></svg></span>
        </span>
        <span class="font-extrabold text-[15px] sm:text-[17px] drop-shadow">${esc(label)}${selected ? ` · ${esc(selected.server)} · ${esc(selected.language)}` : ""}</span>
      </span>
    </button>`;
  $("#facadePlay").addEventListener("click", play);
}

function showSpinner() {
  $("#playerShell").insertAdjacentHTML("beforeend", `
    <div class="absolute inset-0 grid place-items-center bg-black/55 z-[3]" id="playerSpinner" role="status" aria-live="polite">
      <div class="flex flex-col items-center gap-4">
        <span class="spinner"></span>
        <span class="font-bold text-[14px]">Cargando servidor…</span>
      </div>
    </div>`);
}
function hideSpinner(token) {
  if (token !== playToken) return;
  loadingId = null;
  document.getElementById("playerSpinner")?.remove();
  renderPanel();
}
function destroyHls() {
  if (hls) { try { hls.destroy(); } catch { /* ya destruido */ } hls = null; }
}

function saveContinue() {
  try {
    const key = "pelisvidhd:continue";
    const list = JSON.parse(localStorage.getItem(key) || "[]")
      .filter((item) => !(item.type === type && String(item.id) === String(id)));
    list.unshift({
      id: Number(id), type,
      title: detail.title || detail.name,
      poster: img(detail.poster_path, "w342"),
      backdrop: img(detail.backdrop_path, "w780"),
      season: type === "tv" ? season : null,
      episode: type === "tv" ? episode : null,
      updatedAt: Date.now(),
    });
    localStorage.setItem(key, JSON.stringify(list.slice(0, 24)));
  } catch { /* sin almacenamiento */ }
}

function play() {
  if (!selected) return;
  const token = ++playToken;
  loadingId = selected.id;
  renderPanel();
  saveContinue();
  const shell = $("#playerShell");
  const isHls = selected.sourceType === "hls" || /\.m3u8(\?|$)/i.test(selected.url);
  const isDirect = selected.sourceType === "direct" || /\.(mp4|webm|mov)(\?|$)/i.test(selected.url);
  if (isHls || isDirect) {
    shell.innerHTML = `<video controls autoplay playsinline poster="${esc(img(detail.backdrop_path, "w1280"))}" aria-label="${esc(detail.title || detail.name)}"></video>`;
    showSpinner();
    const video = shell.querySelector("video");
    const done = () => hideSpinner(token);
    video.addEventListener("canplay", done, { once: true });
    video.addEventListener("playing", done, { once: true });
    video.addEventListener("error", done, { once: true });
    video.addEventListener("ended", () => {
      if (nextEpisodeInfo) goToEpisode(nextEpisodeInfo.season, nextEpisodeInfo.episode);
    });
    setTimeout(done, 20000);
    if (isHls && !video.canPlayType("application/vnd.apple.mpegurl") && window.Hls?.isSupported()) {
      destroyHls();
      hls = new window.Hls();
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}));
      hls.on(window.Hls.Events.ERROR, (_event, data) => { if (data?.fatal) done(); });
      hls.loadSource(selected.url);
      hls.attachMedia(video);
    } else {
      video.src = selected.url;
      video.play().catch(() => {});
    }
    return;
  }
  shell.innerHTML = `<iframe src="${esc(selected.url)}" title="Reproductor de ${esc(detail.title || detail.name)} en ${esc(selected.server)}"
    allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen
    referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  showSpinner();
  shell.querySelector("iframe").addEventListener("load", () => hideSpinner(token), { once: true });
  setTimeout(() => hideSpinner(token), 20000);
}

function serverFavicon(url) {
  try {
    const host = new URL(url).hostname;
    return `<img class="server-favicon" src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32" alt="" width="16" height="16" loading="lazy" onerror="this.remove()">`;
  } catch { return ""; }
}

function renderPanel() {
  const panel = $("#sourcePanel");
  if (!sources.length) {
    panel.innerHTML = `
      <div class="px-4 pt-4 text-[13px] text-[#b9bdc6]">
        Todavía no hay servidores para este ${type === "tv" ? "episodio" : "título"} en Supabase
        (<code>playback_sources</code>, <code>tmdb_id = ${esc(id)}</code>${type === "tv" ? `, temporada ${season}, episodio ${episode}` : ""}).
      </div>`;
    return;
  }
  const languages = [...new Map(sources.map((s) => [s.languageCode, s.language])).entries()];
  if (!languages.some(([code]) => code === selectedLanguage)) {
    selectedLanguage = selected?.languageCode || languages[0][0];
  }
  const languageSources = sources.filter((s) => s.languageCode === selectedLanguage);
  panel.innerHTML = `
    <div class="source-row">
      <h3>Idiomas</h3>
      <div class="source-list" role="listbox" aria-label="Idiomas disponibles">
        ${languages.map(([code, label]) => {
          const count = sources.filter((s) => s.languageCode === code).length;
          return `<button type="button" class="source-pill ${code === selectedLanguage ? "active" : ""}" data-language="${esc(code)}">
            ${esc(label)} <span class="tag-pill ${code === selectedLanguage ? "green" : "red"}">${count}</span></button>`;
        }).join("")}
      </div>
    </div>
    <div class="source-row">
      <h3>Servidores</h3>
      <div class="source-list" role="listbox" aria-label="Servidores disponibles">
        ${languageSources.map((s) => `
          <button type="button" class="source-pill ${selected?.id === s.id ? "active" : ""}" data-source="${esc(s.id)}" aria-busy="${String(loadingId) === String(s.id)}">
            ${String(loadingId) === String(s.id)
              ? `<span class="spinner" style="width:15px;height:15px;border-width:2px"></span>`
              : `<span class="server-dot"></span>${serverFavicon(s.url)}`}
            ${esc(s.server)}${s.quality ? ` <span class="opacity-60">${esc(s.quality)}</span>` : ""} <span class="tag-pill ${selected?.id === s.id ? "green" : "red"}">${esc(s.language)}</span>
          </button>`).join("")}
      </div>
    </div>`;
  panel.querySelectorAll("[data-language]").forEach((btn) => btn.addEventListener("click", () => {
    selectedLanguage = btn.dataset.language;
    if (selected?.languageCode !== selectedLanguage) {
      selected = sources.find((s) => s.languageCode === selectedLanguage) || selected;
      facade();
    }
    renderPanel();
  }));
  panel.querySelectorAll("[data-source]").forEach((btn) => btn.addEventListener("click", () => {
    selected = sources.find((s) => String(s.id) === btn.dataset.source);
    selectedLanguage = selected?.languageCode || selectedLanguage;
    play();
  }));
}

async function refreshSources() {
  $("#sourcePanel").innerHTML = `
    <div class="px-4 pt-4 flex items-center gap-3 text-[13px] font-bold text-[#b9bdc6]">
      <span class="spinner" style="width:18px;height:18px;border-width:3px"></span> Buscando servidores…
    </div>`;
  facade();
  try {
    sources = await loadSources();
  } catch (error) {
    sources = [];
    $("#sourcePanel").innerHTML = `<div class="px-4 pt-4 text-[13px] text-[#ff8a8a]">No se pudieron cargar los servidores: ${esc(error.message)}</div>`;
    return;
  }
  const prefs = (() => {
    try { return JSON.parse(localStorage.getItem("pelisvidhd:playback-prefs") || "{}"); } catch { return {}; }
  })();
  selected = sources.find((s) => s.languageCode === prefs.languageCode && s.server === prefs.serverName)
    || sources.find((s) => s.languageCode === prefs.languageCode)
    || sources.find((s) => s.server === prefs.serverName)
    || sources[0] || null;
  selectedLanguage = selected?.languageCode || null;
  renderPanel();
  facade();
}

function goToEpisode(nextSeason, nextEpisode) {
  location.href = `player.html?id=${encodeURIComponent(id)}&type=tv&season=${nextSeason}&episode=${nextEpisode}`;
}

async function setupEpisodes() {
  if (type !== "tv") return;
  const seasons = (detail.seasons || []).filter((s) => s.season_number > 0);
  if (!seasons.length) return;
  $("#episodesSection").classList.remove("hidden");
  const select = $("#seasonSelect");
  select.innerHTML = seasons.map((s) =>
    `<option value="${s.season_number}" ${s.season_number === season ? "selected" : ""}>${esc(s.name || "Temporada " + s.season_number)}</option>`).join("");
  const renderEpisodes = async (seasonNumber) => {
    const data = await tmdb(`/tv/${id}/season/${seasonNumber}?language=es-MX`);
    const episodes = data.episodes || [];
    $("#episodesList").innerHTML = episodes.map((ep) => `
      <button type="button" class="episode-pill ${seasonNumber === season && ep.episode_number === episode ? "active" : ""}"
        data-episode="${ep.episode_number}" title="${esc(ep.name || "")}">
        E${ep.episode_number}${ep.name ? ` · ${esc(ep.name.length > 28 ? ep.name.slice(0, 28) + "…" : ep.name)}` : ""}
      </button>`).join("");
    $("#episodesList").querySelectorAll("[data-episode]").forEach((btn) => btn.addEventListener("click", () => {
      goToEpisode(seasonNumber, Number(btn.dataset.episode));
    }));
    if (seasonNumber === season) {
      const current = episodes.find((ep) => ep.episode_number === episode + 1);
      if (current) nextEpisodeInfo = { season, episode: episode + 1 };
      else if (seasons.some((s) => s.season_number === season + 1)) nextEpisodeInfo = { season: season + 1, episode: 1 };
      const nextBtn = $("#nextEpisode");
      if (nextEpisodeInfo) {
        nextBtn.classList.remove("hidden");
        nextBtn.classList.add("inline-flex");
        nextBtn.firstChild.textContent = `Siguiente: T${nextEpisodeInfo.season} E${nextEpisodeInfo.episode} `;
      }
    }
  };
  select.addEventListener("change", () => renderEpisodes(Number(select.value)));
  await renderEpisodes(season);
}

function bindToolbar() {
  try {
    if (localStorage.getItem("pelisvidhd:server-warning") === "off") $("#serverWarning").remove();
  } catch { /* sin almacenamiento */ }
  $("#warningClose")?.addEventListener("click", () => {
    try { localStorage.setItem("pelisvidhd:server-warning", "off"); } catch { /* sin almacenamiento */ }
    $("#serverWarning")?.remove();
  });
  $("#shareBtn").addEventListener("click", async () => {
    const shareData = {
      title: `${detail.title || detail.name} — PelisVidHD`,
      text: detail.overview?.slice(0, 140) || detail.title || detail.name,
      url: location.href,
    };
    try {
      if (navigator.share) await navigator.share(shareData);
      else { await navigator.clipboard.writeText(location.href); alert("Enlace copiado"); }
    } catch { /* el usuario canceló */ }
  });
  $("#lightsBtn").addEventListener("click", (event) => {
    const active = document.body.classList.toggle("lights-off");
    event.currentTarget.setAttribute("aria-pressed", String(active));
    if (active) $("#playerCard").scrollIntoView({ behavior: "smooth", block: "center" });
  });
  $("#fullBtn").addEventListener("click", () => {
    const card = $("#playerCard");
    if (document.fullscreenElement) document.exitFullscreen?.();
    else card.requestFullscreen?.() || card.webkitRequestFullscreen?.();
  });
  $("#nextEpisode").addEventListener("click", () => {
    if (nextEpisodeInfo) goToEpisode(nextEpisodeInfo.season, nextEpisodeInfo.episode);
  });
  const accountBtn = document.getElementById("accountBtn");
  const accountMenu = document.getElementById("accountMenu");
  accountBtn?.addEventListener("click", (event) => {
    event.stopPropagation();
    accountMenu?.classList.toggle("closed");
  });
  document.addEventListener("click", (event) => {
    if (accountMenu && !accountMenu.contains(event.target)) accountMenu.classList.add("closed");
  });
  document.getElementById("miniSearchBtn")?.addEventListener("click", () => {
    location.href = "index.html";
  });
}


function renderBelowDetails(){
  const certification = (() => {
    if(type === "movie"){
      const results = detail.release_dates?.results || [];
      const region = results.find(r => r.iso_3166_1 === "AR") || results.find(r => r.iso_3166_1 === "US");
      return region?.release_dates?.find(d => d.certification)?.certification || "";
    }
    const results = detail.content_ratings?.results || [];
    return (results.find(r => r.iso_3166_1 === "AR") || results.find(r => r.iso_3166_1 === "US"))?.rating || "";
  })();
  const director = type === "movie"
    ? (detail.credits?.crew || []).filter(person => person.job === "Director").map(person => person.name).join(", ")
    : (detail.created_by || []).map(person => person.name).join(", ");
  const providers = (() => {
    const results = detail["watch/providers"]?.results || {};
    const region = results.AR || results.ES || results.MX || results.US || {};
    return [...new Map([...(region.flatrate || []), ...(region.rent || []), ...(region.buy || [])]
      .map(provider => [provider.provider_id, provider.provider_name])).values()].join(", ");
  })();
  const facts = [
    ["TMDB", detail.vote_average ? `${Number(detail.vote_average).toFixed(1)} / 10` : "—"],
    ["IMDb", detail.external_ids?.imdb_id || detail.imdb_id || "—"],
    ["País", (detail.production_countries || []).map(c => c.name).join(", ") || "—"],
    [type === "movie" ? "Dirección" : "Creadores", director || "—"],
    ["Plataformas", providers || "—"],
  ];
  if(certification) facts.splice(2, 0, ["Clasificación", certification]);
  document.getElementById("facts").innerHTML = facts.map(([label, value]) => `
    <div class="rounded-[14px] bg-white/[.05] border border-white/[.08] p-4">
      <div class="text-[11px] uppercase tracking-[.14em] text-[#8b909c] font-extrabold mb-1">${esc(label)}</div>
      <div class="font-bold text-[14px] leading-snug">${esc(value)}</div>
    </div>`).join("");

  const cast = (detail.credits?.cast || []).slice(0, 14);
  document.getElementById("cast").innerHTML = cast.map(person => `
    <div class="w-[92px] shrink-0 text-center">
      ${person.profile_path
        ? `<img class="w-[72px] h-[72px] rounded-full object-cover mx-auto" loading="lazy" src="${img(person.profile_path, "w185")}" alt="${esc(person.name)}">`
        : `<div class="w-[72px] h-[72px] rounded-full bg-white/[.08] grid place-items-center mx-auto font-extrabold">${esc((person.name || "?").slice(0, 1))}</div>`}
      <div class="mt-2 text-[12px] font-bold leading-tight">${esc(person.name)}</div>
      <div class="text-[11px] text-[#8b909c] leading-tight">${esc(person.character || "")}</div>
    </div>`).join("") || `<p class="text-[#8b909c] text-sm">Sin reparto disponible.</p>`;

  const trailer = (detail.videos?.results || []).find(v => v.site === "YouTube" && v.type === "Trailer")
    || (detail.videos?.results || []).find(v => v.site === "YouTube");
  document.getElementById("trailer").innerHTML = trailer
    ? `<iframe src="https://www.youtube.com/embed/${encodeURIComponent(trailer.key)}?rel=0" title="${esc(trailer.name)}" allowfullscreen></iframe>`
    : `<div class="absolute inset-0 grid place-items-center text-[#8b909c] font-bold">No hay trailer disponible.</div>`;

  const reviews = (detail.reviews?.results || []).slice(0, 6);
  document.getElementById("reviews").innerHTML = reviews.map(review => `
    <article class="rounded-[14px] bg-white/[.05] border border-white/[.08] p-5">
      <div class="flex items-center justify-between gap-3 mb-2">
        <strong class="text-[14px]">${esc(review.author || "Anónimo")}</strong>
        ${review.author_details?.rating ? `<span class="text-[#ffc82e] font-extrabold text-[13px]">★ ${review.author_details.rating}</span>` : ""}
      </div>
      <p class="text-[#c4c8d1] text-[13px] leading-[1.7]">${esc((review.content || "").slice(0, 700))}${(review.content || "").length > 700 ? "…" : ""}</p>
    </article>`).join("") || `<p class="text-[#8b909c] text-sm">Todavía no hay opiniones.</p>`;

  window.PelisVidCatalog.loadCatalog().then(() => {
    const items = window.PelisVidCatalog
      .filterAvailable(detail.recommendations?.results || [])
      .filter(item => item.poster_path).slice(0, 12);
    document.getElementById("recommendations").innerHTML = items.map(item => {
      const media = item.media_type === "tv" ? "tv" : "movie";
      const title = item.title || item.name || "Sin título";
      return `<a href="details.html?id=${item.id}&type=${media}" class="group">
        <img class="w-full aspect-[2/3] object-cover rounded-[12px] group-hover:scale-[1.03] transition" loading="lazy" src="${img(item.poster_path, "w342")}" alt="${esc(title)}">
        <div class="mt-2 text-[12px] font-bold leading-tight">${esc(title)}</div>
        <div class="text-[11px] text-[#8b909c]">${(item.release_date || item.first_air_date || "").slice(0, 4)} · ★ ${Number(item.vote_average || 0).toFixed(1)}</div>
      </a>`;
    }).join("") || `<p class="text-[#8b909c] text-sm col-span-full">No hay recomendados en el catálogo disponible.</p>`;
  }).catch(() => {});
}

async function init() {
  if (!id) {
    $("#title").textContent = "Falta el id del título";
    $("#overview").textContent = "Abrí el reproductor desde la ficha de una película o serie.";
    return;
  }
  $("#backLink").href = `details.html?id=${encodeURIComponent(id)}&type=${type}`;
  try {
    detail = await tmdb(`/${type}/${id}?language=es-MX&append_to_response=credits,videos,external_ids,reviews,recommendations,watch/providers,release_dates,content_ratings`);
  } catch (error) {
    $("#title").textContent = "No se pudo cargar el título";
    $("#overview").textContent = error.message;
    return;
  }
  const title = detail.title || detail.name || "Sin título";
  const date = detail.release_date || detail.first_air_date || "";
  document.title = `Ver ${title}${type === "tv" ? ` T${season}E${episode}` : ""} - PelisVidHD`;
  $("#kicker").textContent = type === "tv" ? `Serie · Temporada ${season} · Episodio ${episode}` : "Película · PelisVidHD";
  $("#title").textContent = title;
  const poster = $("#poster");
  poster.src = img(detail.poster_path, "w342");
  poster.alt = title;
  $("#meta").innerHTML = `
    <span>${yearOf(date)}</span><span class="opacity-30">•</span>
    <span>${type === "movie" ? runtimeOf(detail.runtime) : `${detail.number_of_seasons || 0} temporadas`}</span>
    <span class="opacity-30">•</span>
    <span class="text-[#ffc82e] font-bold">★ ${Number(detail.vote_average || 0).toFixed(1)} / 10</span>`;
  $("#overview").textContent = detail.overview || "No hay sinopsis disponible.";
  $("#genres").innerHTML = (detail.genres || []).map((g) => `<span class="genre-pill">${esc(g.name)}</span>`).join("");
  const backdrop = img(detail.backdrop_path, "w1280") || img(detail.poster_path, "w780");
  const pageBackdrop = document.getElementById("pageBackdrop");
  if (pageBackdrop && backdrop) pageBackdrop.style.backgroundImage = `url("${backdrop}")`;
  setAccentFromImage(backdrop);
  fetchLogo();
  renderBelowDetails();
  bindToolbar();
  await refreshSources();
  await setupEpisodes();
}

init();
