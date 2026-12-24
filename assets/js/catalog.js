/* PelisVidHD — catálogo limitado a Supabase + buscador en página.
   Solo se muestran títulos con al menos una fuente activa en
   playback_sources; TMDB aporta los metadatos. */
(function () {
  const config = window.PELISVIDHD_CONFIG || {};
  let catalogPromise = null;
  let catalogItems = [];
  let availableRefs = new Set();

  const refKey = (type, id) => `${type}:${id}`;
  const normalize = (value) => String(value || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  async function tmdb(path) {
    const response = await fetch("https://api.themoviedb.org/3" + path, {
      headers: { Authorization: "Bearer " + config.TMDB_ACCESS_TOKEN, accept: "application/json" },
    });
    if (!response.ok) throw new Error("TMDB respondió con HTTP " + response.status);
    return response.json();
  }

  async function loadCatalog() {
    if (catalogPromise) return catalogPromise;
    catalogPromise = (async () => {
      const query = new URLSearchParams({
        select: "tmdb_id,media_type,updated_at",
        is_active: "eq.true",
        order: "updated_at.desc",
        limit: "1000",
      });
      const response = await fetch(`${config.SUPABASE_URL}/rest/v1/playback_sources?${query}`, {
        headers: {
          apikey: config.SUPABASE_ANON_KEY,
          Authorization: "Bearer " + config.SUPABASE_ANON_KEY,
        },
      });
      if (!response.ok) throw new Error("Supabase respondió con HTTP " + response.status);
      const rows = await response.json();
      const refs = [];
      const seen = new Set();
      for (const row of rows) {
        const key = refKey(row.media_type, row.tmdb_id);
        if (seen.has(key)) continue;
        seen.add(key);
        refs.push({ type: row.media_type, id: row.tmdb_id, updatedAt: row.updated_at });
      }
      availableRefs = seen;
      const items = [];
      for (let i = 0; i < refs.length; i += 12) {
        const batch = refs.slice(i, i + 12);
        const settled = await Promise.allSettled(batch.map(async (ref) => {
          const data = await tmdb(`/${ref.type}/${ref.id}?language=es-MX&append_to_response=watch/providers`);
          const providers = data["watch/providers"]?.results || {};
          const region = providers.ES || providers.AR || providers.MX || providers.US || {};
          const providerIds = [...(region.flatrate || []), ...(region.rent || []), ...(region.buy || [])]
            .map((provider) => provider.provider_id);
          return {
            ...data,
            media_type: ref.type,
            genre_ids: (data.genres || []).map((genre) => genre.id),
            provider_ids: [...new Set(providerIds)],
            updated_at: ref.updatedAt,
          };
        }));
        for (const result of settled) {
          if (result.status === "fulfilled") items.push(result.value);
        }
      }
      catalogItems = items;
      return items;
    })();
    return catalogPromise;
  }

  function isAvailable(type, id) {
    return availableRefs.has(refKey(type, id));
  }

  function filterAvailable(items) {
    return (items || []).filter((item) => {
      const type = item.media_type || (item.first_air_date ? "tv" : "movie");
      return isAvailable(type, item.id);
    });
  }

  /* ---------- Buscador en página (sin popup del navegador) ---------- */
  function ensureSearchBox() {
    if (document.getElementById("searchOverlay")) return;
    const overlay = document.createElement("div");
    overlay.id = "searchOverlay";
    overlay.className = "search-overlay";
    overlay.hidden = true;
    overlay.innerHTML = `
      <div class="search-box" role="dialog" aria-modal="true" aria-label="Buscar en PelisVidHD">
        <div class="search-box-head">
          <span class="lci text-[20px]"><svg class="lucide lucide-search" viewBox="0 0 24 24"><path d="m21 21-4.34-4.34" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="11" cy="11" r="8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          <input id="searchInput" type="search" placeholder="Buscar películas y series…" autocomplete="off" enterkeyhint="search">
          <button id="searchClose" type="button" aria-label="Cerrar buscador">Esc</button>
        </div>
        <div id="searchResults" class="search-results" role="listbox"></div>
      </div>`;
    document.body.appendChild(overlay);
    const input = overlay.querySelector("#searchInput");
    const results = overlay.querySelector("#searchResults");
    const close = () => { overlay.hidden = true; document.body.style.overflow = ""; };
    overlay.addEventListener("click", (event) => { if (event.target === overlay) close(); });
    overlay.querySelector("#searchClose").addEventListener("click", close);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !overlay.hidden) close();
      if (event.key === "/" && overlay.hidden && !/input|textarea|select/i.test(document.activeElement?.tagName || "")) {
        event.preventDefault();
        openSearch();
      }
    });
    const render = async () => {
      const query = normalize(input.value.trim());
      results.innerHTML = `<div class="search-empty">Buscando en el catálogo…</div>`;
      let items = [];
      try { items = await loadCatalog(); } catch { items = []; }
      const matches = (query
        ? items.filter((item) => normalize(item.title || item.name).includes(query)
            || normalize(item.original_title || item.original_name).includes(query))
        : [...items].sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
      ).slice(0, 12);
      if (!matches.length) {
        results.innerHTML = `<div class="search-empty">${query
          ? "Sin resultados en el catálogo disponible."
          : "Todavía no hay títulos en Supabase."}</div>`;
        return;
      }
      results.innerHTML = matches.map((item) => {
        const title = item.title || item.name || "Sin título";
        const year = (item.release_date || item.first_air_date || "").slice(0, 4);
        const poster = item.poster_path ? `https://image.tmdb.org/t/p/w185${item.poster_path}` : "";
        return `<a class="search-result" role="option" href="details.html?id=${item.id}&type=${item.media_type}">
          ${poster ? `<img src="${poster}" alt="" loading="lazy">` : `<span class="search-result-poster"></span>`}
          <span class="search-result-text"><strong>${title}</strong>
          <small>${item.media_type === "tv" ? "Serie" : "Película"}${year ? " · " + year : ""} · ★ ${Number(item.vote_average || 0).toFixed(1)}</small></span>
        </a>`;
      }).join("");
    };
    input.addEventListener("input", render);
    overlay._render = render;
    overlay._close = close;
  }

  function openSearch() {
    ensureSearchBox();
    const overlay = document.getElementById("searchOverlay");
    overlay.hidden = false;
    document.body.style.overflow = "hidden";
    overlay._render();
    setTimeout(() => overlay.querySelector("#searchInput")?.focus(), 30);
  }

  document.addEventListener("DOMContentLoaded", () => {
    ensureSearchBox();
    document.getElementById("miniSearchBtn")?.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      openSearch();
    }, true);
  });

  window.PelisVidCatalog = { loadCatalog, isAvailable, filterAvailable, openSearch,
    get items() { return catalogItems; } };
})();
