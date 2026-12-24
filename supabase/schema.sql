-- ============================================================
-- PelisVidHD · Esquema de Supabase
-- Ejecutar completo en Supabase → SQL Editor → Run.
-- Es idempotente: puedes volver a ejecutarlo sin perder datos.
-- ============================================================

create extension if not exists pgcrypto;

create table if not exists public.playback_sources (
  id             uuid primary key default gen_random_uuid(),
  tmdb_id        bigint not null check (tmdb_id > 0),
  media_type     text not null check (media_type in ('movie', 'tv')),
  season_number  integer check (season_number >= 0),
  episode_number integer check (episode_number >= 1),
  server_name    text not null check (char_length(trim(server_name)) between 1 and 60),
  language_code  text not null default 'es-lat' check (char_length(language_code) between 2 and 12),
  language_label text not null default 'Latino' check (char_length(trim(language_label)) between 1 and 60),
  quality        text check (quality is null or char_length(quality) <= 20),
  embed_url      text not null check (embed_url ~* '^https://'),
  source_type    text not null default 'embed' check (source_type in ('embed', 'direct', 'hls')),
  priority       integer not null default 100,
  is_active      boolean not null default true,
  notes          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  -- Una película no lleva temporada/episodio; una serie siempre lleva ambos.
  constraint playback_sources_shape check (
    (media_type = 'movie' and season_number is null and episode_number is null)
    or
    (media_type = 'tv' and season_number is not null and episode_number is not null)
  )
);

-- Sin duplicados exactos del mismo servidor/idioma para el mismo episodio.
create unique index if not exists playback_sources_unique_source
  on public.playback_sources (
    tmdb_id, media_type,
    coalesce(season_number, -1), coalesce(episode_number, -1),
    lower(server_name), language_code, embed_url
  );

create index if not exists playback_sources_lookup_idx
  on public.playback_sources (media_type, tmdb_id, season_number, episode_number, priority)
  where is_active;

create index if not exists playback_sources_recent_idx
  on public.playback_sources (updated_at desc)
  where is_active;

-- updated_at automático
create or replace function public.touch_playback_sources()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists playback_sources_touch on public.playback_sources;
create trigger playback_sources_touch
  before update on public.playback_sources
  for each row execute function public.touch_playback_sources();

-- ------------------------------------------------------------
-- Seguridad (RLS)
-- La web lee con la clave anon/publishable SOLO desde Cloudflare
-- Pages Functions. El público puede leer fuentes activas y nada más:
-- sin políticas de escritura, nadie puede crear/editar/borrar con
-- esa clave. Tú administras desde el panel de Supabase (Table Editor)
-- o con SQL. NUNCA pongas la clave service_role en Cloudflare ni en
-- el frontend: esta app no la necesita.
-- ------------------------------------------------------------
alter table public.playback_sources enable row level security;

drop policy if exists "playback_sources_public_read" on public.playback_sources;
create policy "playback_sources_public_read"
  on public.playback_sources
  for select
  to anon, authenticated
  using (is_active = true);

-- ------------------------------------------------------------
-- Ejemplos (descomenta y cambia IDs/URLs por los tuyos)
-- El tmdb_id sale de la URL de TMDB o de la propia PelisVidHD:
-- /pelicula/550-... → tmdb_id 550 · /serie/1396-... → tmdb_id 1396
-- ------------------------------------------------------------
-- insert into public.playback_sources
--   (tmdb_id, media_type, server_name, language_code, language_label, quality, embed_url, source_type, priority)
-- values
--   (550, 'movie', 'Servidor 1', 'es-lat', 'Latino', 'HD', 'https://tu-servidor.example/embed/550', 'embed', 10),
--   (550, 'movie', 'Servidor 2', 'es-es',  'Castellano', 'HD', 'https://otro.example/e/550', 'embed', 20),
--   (550, 'movie', 'Directo',    'sub',    'Subtitulado', '1080p', 'https://cdn.example/550/master.m3u8', 'hls', 30)
-- on conflict do nothing;
--
-- insert into public.playback_sources
--   (tmdb_id, media_type, season_number, episode_number, server_name, language_code, language_label, quality, embed_url, priority)
-- values
--   (1396, 'tv', 1, 1, 'Servidor 1', 'es-lat', 'Latino', 'HD', 'https://tu-servidor.example/embed/1396/1/1', 10),
--   (1396, 'tv', 1, 2, 'Servidor 1', 'es-lat', 'Latino', 'HD', 'https://tu-servidor.example/embed/1396/1/2', 10)
-- on conflict do nothing;
