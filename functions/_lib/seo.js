import { escapeHtml } from "./http.js";

function truncate(text, max = 160) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trim()}…`;
}

export function seoTags({ title, description, canonical, image, type = "website", robots = "index,follow", jsonLd = [] }) {
  const desc = truncate(description);
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(desc)}">`,
    `<meta name="robots" content="${robots}">`,
    `<link rel="canonical" href="${escapeHtml(canonical)}">`,
    `<meta property="og:site_name" content="PelisVidHD">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(desc)}">`,
    `<meta property="og:url" content="${escapeHtml(canonical)}">`,
    `<meta property="og:locale" content="es_ES">`,
    `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`,
    `<meta name="twitter:title" content="${escapeHtml(title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(desc)}">`,
  ];
  if (image) {
    tags.push(`<meta property="og:image" content="${escapeHtml(image)}">`);
    tags.push(`<meta name="twitter:image" content="${escapeHtml(image)}">`);
  }
  for (const item of jsonLd) {
    tags.push(`<script type="application/ld+json">${JSON.stringify(item).replaceAll("<", "\\u003c")}</script>`);
  }
  return tags.join("\n    ");
}

export function titleJsonLd(detail, canonical, origin) {
  const isMovie = detail.type === "movie";
  const item = {
    "@context": "https://schema.org",
    "@type": isMovie ? "Movie" : "TVSeries",
    name: detail.title,
    alternateName: detail.originalTitle,
    description: truncate(detail.overview, 500),
    url: canonical,
    image: detail.poster || undefined,
    datePublished: detail.releaseDate || undefined,
    genre: (detail.genres || []).map((g) => g.name),
    inLanguage: "es",
    actor: (detail.cast || []).slice(0, 10).map((p) => ({ "@type": "Person", name: p.name })),
  };
  if (isMovie && detail.runtime) item.duration = `PT${detail.runtime}M`;
  if (!isMovie && detail.seasonsCount) item.numberOfSeasons = detail.seasonsCount;
  if (detail.directors?.length) item.director = detail.directors.map((name) => ({ "@type": "Person", name }));
  if (detail.creators?.length) item.creator = detail.creators.map((name) => ({ "@type": "Person", name }));
  if (detail.voteCount > 0 && detail.rating) {
    item.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: detail.rating,
      ratingCount: detail.voteCount,
      bestRating: 10,
      worstRating: 0,
    };
  }
  if (detail.trailer) {
    item.trailer = {
      "@type": "VideoObject",
      name: detail.trailer.name || `Tráiler de ${detail.title}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${detail.trailer.key}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${detail.trailer.key}/hqdefault.jpg`,
    };
  }
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Inicio", item: `${origin}/` },
      { "@type": "ListItem", position: 2, name: isMovie ? "Películas" : "Series", item: `${origin}/${isMovie ? "peliculas" : "series"}` },
      { "@type": "ListItem", position: 3, name: detail.title, item: canonical },
    ],
  };
  return [item, breadcrumb];
}

export function websiteJsonLd(origin) {
  return [{
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "PelisVidHD",
    url: `${origin}/`,
    inLanguage: "es",
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${origin}/buscar?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  }];
}
