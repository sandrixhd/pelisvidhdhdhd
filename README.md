# PelisVidHD

Versión HTML fragmentada: cada página tiene su HTML, su CSS y su JS.

## Estructura

```text
index.html              Home
details.html            Ficha de película/serie
player.html             Reproductor
assets/css/home.css     Estilos del home
assets/css/details.css  Estilos de la ficha
assets/css/player.css   Estilos del reproductor
assets/js/home.js       Lógica del home (Supabase Auth, filas, hero)
assets/js/details.js    Lógica de la ficha
assets/js/player.js     Lógica del reproductor (fuentes de Supabase)
assets/js/tailwind.config.js  Configuración compartida de Tailwind
assets/js/config.js     Generado desde .env (no se sube a Git)
scripts/build-config.mjs      Genera config.js desde .env o el entorno
.env                    Variables reales (no se sube a Git)
.env.example            Plantilla de variables
```

Los iconos son Lucide inline en los HTML, sin CDN de iconos.

## Variables de entorno

```bash
cp .env.example .env   # completar TMDB_ACCESS_TOKEN, SUPABASE_URL, SUPABASE_ANON_KEY
npm run build          # genera assets/js/config.js
```

En Cloudflare Pages: cargar `TMDB_ACCESS_TOKEN`, `SUPABASE_URL` y
`SUPABASE_ANON_KEY` en **Settings → Variables and Secrets**, usar
`npm run build` como comando de build y la raíz del proyecto como
directorio de salida.

> Nota: como es un sitio estático, `config.js` llega al navegador.
> La anon key de Supabase está pensada para eso (con RLS activado);
> el token de TMDB conviene rotarlo si circuló y, a futuro, moverlo
> detrás de Pages Functions.

## Catálogo solo Supabase y reproductor en página

- El home, el buscador, las plataformas, Continuar viendo, "Porque
  viste…", las recomendaciones y los recomendados del reproductor
  muestran solo títulos con fuentes activas en `playback_sources`
  (`assets/js/catalog.js`); TMDB aporta los metadatos. Las filas sin
  títulos disponibles se ocultan.
- La ficha (`details.html`) trae la caja del reproductor en la misma
  página (`#reproductor`), con idiomas/servidores, aviso Brave/uBlock,
  compartir, luces y pantalla completa.
- `player.html` suma debajo del reproductor las tarjetas
  TMDB/IMDb/País/Dirección-Creadores/Plataformas, reparto circular,
  trailer, opiniones y recomendados del catálogo disponible.
- Sin popups del navegador: el buscador es una caja en la página
  (lupa o tecla `/`) y login/registro usan un modal propio.
- `supabase/schema.sql` crea la tabla `playback_sources` con RLS de
  solo lectura; ejecutarlo en el proyecto de Supabase del `.env`.
