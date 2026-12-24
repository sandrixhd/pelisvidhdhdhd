# PelisVidHD

Plataforma de películas y series en **HTML, CSS y JavaScript** (sin frameworks),
pensada para **Cloudflare Pages** con **Pages Functions** como backend ligero.

- **Supabase** define el catálogo público: solo se muestran películas y series
  con al menos una fuente activa en `playback_sources`, junto con sus enlaces
  de reproducción por servidor e idioma.
- **TMDB** aporta los metadatos de esos títulos: fichas, reparto, temporadas,
  episodios, imágenes y tráilers.
- **Iconaut** (MIT) va empaquetado localmente: cero peticiones a CDNs de iconos.
- Ninguna clave llega al navegador: TMDB y Supabase se consultan desde las
  Functions con variables de entorno.

## Estructura

```
pelisvidhd/
├── public/                  ← lo que sirve Cloudflare Pages (build output)
│   ├── index.html           ← shell + huecos de SEO que rellena la Function
│   ├── _routes.json         ← las Functions atienden todo menos /assets
│   ├── _headers             ← caché y cabeceras de los estáticos
│   ├── manifest.webmanifest
│   └── assets/
│       ├── css/styles.css
│       ├── tmdb-logo.svg    ← logo oficial de TMDB para el carrusel
│       └── fonts/           ← Sora local (woff2 + licencia OFL)
│       └── js/  app.js (router + vistas) · api.js · icons.js (Iconaut)
├── functions/
│   ├── [[path]].js          ← router: /api/*, páginas con SEO, sitemap, robots
│   └── _lib/  tmdb.js · supabase.js · seo.js · http.js
├── supabase/schema.sql      ← tabla playback_sources + RLS (ejecutar una vez)
├── tests/run.mjs            ← pruebas con TMDB/Supabase simulados
├── wrangler.jsonc
└── .dev.vars.example
```

## Puesta en marcha (15 minutos)

### 1. Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. **SQL Editor** → pega y ejecuta `supabase/schema.sql` completo.
3. **Project Settings → API**: copia la **Project URL** y la clave
   **anon** (o la **publishable** si tu proyecto usa claves nuevas).
   Nunca uses la `service_role`: esta app no la necesita.
4. Carga tus enlaces en **Table Editor → `playback_sources`** (ver abajo).

### 2. TMDB

1. Cuenta en [themoviedb.org](https://www.themoviedb.org) → **Settings → API**.
2. Copia el **API Read Access Token** (el largo, tipo JWT).

### 3. Cloudflare Pages

Opción A, desde Git (recomendada):

1. Sube esta carpeta a un repo de GitHub/GitLab.
2. Cloudflare → **Workers & Pages → Create → Pages → Connect to Git**.
3. Build command: *(vacío)* · Build output directory: `public`.
4. **Settings → Variables and Secrets → Add**: crea cada valor como **secreto cifrado**
   (marca **Encrypt**) en **Production** y también en **Preview**. No los cargues como
   variables comunes de texto plano: `wrangler.jsonc` es la fuente de verdad de la
   configuración y un despliegue puede pisar las variables comunes creadas solo en
   el panel; los secretos cifrados se conservan.

   | Variable | Valor |
   |---|---|
   | `TMDB_ACCESS_TOKEN` | token de lectura de TMDB |
   | `SUPABASE_URL` | `https://tu-proyecto.supabase.co` |
   | `SUPABASE_ANON_KEY` | clave anon (o `SUPABASE_PUBLISHABLE_KEY`) |
   | `SITE_URL` | *(opcional)* `https://www.tudominio.com` |

5. Vuelve a desplegar (Deployments → Retry deployment) para que tome las variables.

Opción B, con Wrangler:

```bash
npm install
npx wrangler login
npx wrangler pages project create pelisvidhd
npx wrangler pages secret put TMDB_ACCESS_TOKEN --project-name pelisvidhd
npx wrangler pages secret put SUPABASE_URL --project-name pelisvidhd
npx wrangler pages secret put SUPABASE_ANON_KEY --project-name pelisvidhd
npm run deploy
```

### 4. Desarrollo local

```bash
cp .dev.vars.example .dev.vars   # completa tus claves
npm install
npm run dev                      # http://localhost:8788
npm test                         # pruebas sin claves (mocks)
```

## Cómo cargar servidores en Supabase

Cada fila de `playback_sources` es un servidor para un título (o episodio):

| Columna | Ejemplo | Notas |
|---|---|---|
| `tmdb_id` | `550` | Sale de la URL: `/pelicula/550-…` o `/serie/1396-…` |
| `media_type` | `movie` / `tv` | |
| `season_number` | `1` | Solo series (películas: vacío) |
| `episode_number` | `3` | Solo series |
| `server_name` | `Servidor 1` | Nombre visible del botón |
| `language_code` | `es-lat` | Agrupa los botones: `es-lat`, `es-es`, `sub`, `en`… |
| `language_label` | `Latino` | Nombre visible del idioma |
| `quality` | `HD` / `1080p` | Opcional |
| `embed_url` | `https://…/embed/…` | Debe ser HTTPS |
| `source_type` | `embed` | `embed` = iframe · `direct` = mp4/webm · `hls` = .m3u8 |
| `priority` | `10` | Menor = aparece primero y es el preseleccionado |
| `is_active` | `true` | Apaga un servidor sin borrarlo |

En cuanto guardas la fila, el título pasa a formar parte del catálogo: puede
aparecer en el inicio, en Películas/Series, en el buscador y en el sitemap.
Si un título no tiene ninguna fuente activa en Supabase, no se muestra en la
web y su ficha devuelve 404.

## Rutas

| Ruta | Qué es |
|---|---|
| `/` | Inicio: carrusel centrado + filas del catálogo disponible |
| `/peliculas`, `/series` | Solo títulos de Supabase, con filtros (género, año, puntuación, orden) |
| `/buscar?q=…&tipo=movie\|tv` | Buscador dentro del catálogo de Supabase (con sugerencias en el header) |
| `/pelicula/{id}-{slug}` | Ficha + reproductor |
| `/serie/{id}-{slug}?temporada=1&episodio=2` | Ficha + episodios + reproductor |
| `/mi-lista` | Favoritos y «seguir viendo» (localStorage) |
| `/sitemap.xml`, `/robots.txt` | Dinámicos, con tu dominio |
| `/api/health` | Comprueba si TMDB/Supabase están configurados (sin exponer claves) |

## SEO y rendimiento

- Las Functions inyectan en el HTML **title, meta description, canonical,
  Open Graph, Twitter Cards y JSON-LD** (Movie/TVSeries + BreadcrumbList) por
  título, con un resumen legible para rastreadores sin JavaScript.
- Sitemap dinámico: rutas base + únicamente los títulos con servidores
  activos en Supabase.
- Imágenes TMDB con `srcset`, `loading="lazy"` y dimensiones fijas (sin CLS);
  tráiler y reproductor con fachada (no cargan hasta el clic).
- Respuestas de API cacheadas en el borde de Cloudflare
  (`s-maxage` + `stale-while-revalidate`). El HTML, CSS y JS se revalidan en
  cada visita y sus URLs van versionadas (`?v=`) para que un despliegue nunca
  mezcle HTML nuevo con CSS viejo guardado en el navegador.
- HTML semántico, foco visible, `prefers-reduced-motion`, navegación móvil
  inferior y objetivos táctiles amplios.

## Seguridad

- Claves solo en variables de entorno de Pages; el frontend habla con `/api/*`.
- Supabase con RLS: la clave anon/publishable solo puede **leer** fuentes
  activas. No hay políticas de escritura.
- Cabeceras de seguridad + CSP en cada página; solo se aceptan URLs HTTPS
  de reproducción y se validan en servidor y en la base de datos.

## Notas

- Idioma/región de TMDB: `TMDB_LANGUAGE=es-ES`, `TMDB_REGION=AR`
  (en `wrangler.jsonc` o como variables de entorno).
- HLS (`.m3u8`) se reproduce nativo en Safari y con hls.js cargado bajo
  demanda en el resto de navegadores.
- Fondo negro AMOLED puro (`#000`) con acentos en rojo sólido (`#f4203d`):
  tipografía Sora local, barra superior flotante y redonda, menú lateral,
  buscador móvil reducido a un icono arriba a la derecha, barras superior
  e inferior con transparencia sin blur, iconos equilibrados, animaciones
  ligeras, escala compacta de botones/tipografía/tarjetas y catálogo
  alineado a la izquierda. Solo el carrusel principal va centrado y usa el logo del
  título desde TMDB Images en reemplazo del título de texto, con preferencia
  español → inglés → sin idioma → cualquier otro idioma.
- Atribución TMDB incluida en el menú lateral y en el pie, como pide su licencia.

- Correcciones móviles v14: el póster de la ficha ya no se estira en
  celulares (altura automática con proporción 2/3), la barra inferior
  flotante queda centrada dentro de la pantalla (la animación de entrada
  pisaba el centrado) y el icono de menú pasa a la izquierda del logo.
- Ficha v13 modelo captura: reproductor grande arriba en tarjeta negra con
  idiomas/servidores en píldoras (punto verde y favicon del servidor),
  aviso descartable de servidores externos/Brave/uBlock Origin y barra con
  compartir, apagar las luces y pantalla completa; debajo póster, logo del
  título, géneros, año/duración/certificación/rating, botón circular de
  Mi lista, sinopsis y tarjetas TMDB/IMDb/País/Dirección/Plataformas;
  pestañas Reparto/Trailer/Opiniones (opiniones y plataformas reales de
  TMDB) y Recomendados en grilla. Sin contador "en línea". Ver ahora y
  Continuar viendo vuelven a esta ficha; `/ver/...` sigue disponible.
- Reproductor v12 clonado de la versión PHP: ruta pantalla completa
  `/ver/pelicula/{id}` y `/ver/serie/{id}/{temporada}/{episodio}` (noindex),
  controles propios para directo/HLS (play/pausa, ±10 s, anterior/siguiente,
  volumen, seek con buffered, pantalla completa, doble toque, teclado,
  UI que se oculta), menú de ajustes con idioma, servidor, calidad HLS y
  velocidad, embeds a pantalla completa con engranaje para cambiar
  idioma/servidor, cambio automático de servidor si uno falla (hasta 4),
  resume/progreso y siguiente episodio automático al terminar. Las fuentes
  siguen saliendo de Supabase; no se portaron los extractores/MediaFlow del
  PHP ni el resplandor ambiente que Nicolás había excluido.
- Diseño v11 portado desde la versión PHP de Nicolás (`web-editado-ui.zip`):
  Inter local, fondo `#0F1115`, backdrop ambiental con blur de 8 px y
  opacidad .75, acento dinámico extraído del backdrop activo (con caché
  `pvh_acc`, por eso puede verse azul/rojo según la película), hero sin
  cajas oscuras con máscara inferior, header que se oculta al bajar,
  categorías y filas del PHP y Continuar viendo con nombre a la derecha.
  Se conserva el catálogo solo Supabase y el menú junto al logo.
- Home v10 clonado del modelo enviado por Nicolás: kicker de tipo con
  tracking amplio, logo del título, rating verde, botones grandes
  Ver ahora/Agregar a mi lista en azul petróleo y oscuro, selector
  «Todas las categorías» funcional con géneros del catálogo, Continuar
  viendo con tarjetas backdrop y título encima, encabezados con barra azul
  y navegación móvil flotante de 4 iconos sin etiquetas. El logo play/P
  sigue rojo.
- Header v9 tipo imagen: logo play/P sin nombre de la web, menú al lado,
  búsqueda y Mi lista a la derecha, sin píldora ni blur; el backdrop del
  título del carrusel o de la ficha elegida queda como fondo de toda la
  página con crossfade y velo oscuro; en celulares el carrusel y los
  detalles de la ficha bajan más.
- Experiencia premium v8 (sin modo ambiente): hero con movimiento y progreso,
  tarjetas con acción rápida, filas con flechas/arrastre, header adaptativo,
  transición póster→ficha, buscador Spotlight con historial y descubrimiento,
  filtros móviles en bottom sheet con conteos, densidad compacta/cómoda,
  ficha con parallax y reparto circular, modo teatro, memoria de
  idioma/servidor, siguiente episodio, Seguir viendo ancho con progreso en
  fuentes directas/HLS, toasts con Deshacer y PWA instalable con shell offline.
