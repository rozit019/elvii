import { fetchJSON, mapLimit } from './http.js';
import { cached, TTL } from '../lib/cache.js';
import { normalizeCinemeta, normalizeCinemetaVideo } from './normalize.js';

const BASE = 'https://v3-cinemeta.strem.io';
const enc = encodeURIComponent;

const cleanMeta = (raw) =>
  raw.map((m) => ({
    id: `imdb:${m.imdb_id || m.id}`,
    sourceId: m.imdb_id || m.id,
    provider: 'cinemeta',
    mediaType: m.type === 'series' ? 'tv' : 'movie',
    title: m.name || 'Untitled',
    altTitle: '',
    year: m.releaseInfo ? String(m.releaseInfo).slice(0, 4) : m.year || '',
    released: m.released || '',
    poster: `https://images.metahub.space/poster/small/${m.imdb_id || m.id}/img`,
    posterLarge: `https://images.metahub.space/poster/large/${m.imdb_id || m.id}/img`,
    backdrop: m.background || `https://images.metahub.space/background/medium/${m.imdb_id || m.id}/img`,
    genres: (m.genres || m.genre || []).slice(0, 6),
    synopsis: m.description || '',
    score: m.imdbRating ? Number.parseFloat(m.imdbRating) : null,
    scoreSource: m.imdbRating ? 'IMDb' : '',
    runtime: '',
    episodes: m.type === 'series' ? null : 1,
    status: '',
  }));

function unwrap(payload) {
  return (payload?.metas || []).map((m) => ({
    ...m,
    id: m.imdb_id || m.id,
  }));
}

/** Search movies or series by title. */
export async function searchCinemeta(query, type = 'movie') {
  const catalogType = type === 'tv' ? 'series' : 'movie';
  return cached(`cm:search:${catalogType}:${query}`, TTL.SHORT, async () => {
    const data = await fetchJSON(`${BASE}/catalog/${catalogType}/top/search=${enc(query)}.json`);
    return cleanMeta(unwrap(data));
  });
}

/** Popular titles, optionally filtered by genre. */
export async function popularCinemeta(type = 'movie', genre = '', skip = 0) {
  const catalogType = type === 'tv' ? 'series' : 'movie';
  return cached(`cm:popular:${catalogType}:${genre}:${skip}`, TTL.MEDIUM, async () => {
    const extra = [genre ? `genre=${enc(genre)}` : '', skip ? `skip=${skip}` : ''].filter(Boolean).join('&');
    const url = `${BASE}/catalog/${catalogType}/top${extra ? `/${extra}` : ''}.json`;
    const data = await fetchJSON(url);
    return cleanMeta(unwrap(data));
  });
}

/** New / upcoming titles for a given year ("New" catalog, requires a year). */
export async function yearCinemeta(type = 'movie', year = new Date().getFullYear(), skip = 0) {
  const catalogType = type === 'tv' ? 'series' : 'movie';
  return cached(`cm:year:${catalogType}:${year}:${skip}`, TTL.MEDIUM, async () => {
    const extra = [`genre=${year}`, skip ? `skip=${skip}` : ''].filter(Boolean).join('&');
    const data = await fetchJSON(`${BASE}/catalog/${catalogType}/year/${extra}.json`);
    return cleanMeta(unwrap(data));
  });
}

/**
 * Cinemeta indexes its catalogs by the *numeric* part of an IMDb id, and a lookup
 * under the wrong content type silently returns a different title (asking for
 * /meta/movie/tt0903747 yields "Mirror", a 1975 film). So every response must be
 * verified before we trust it:
 *   - the returned `id` must match the requested IMDb id (or a tvmaze id we asked for)
 *   - the record must belong to a real catalog plus a video id, i.e. it must carry
 *     `popularities` or an episode list. Genuine records that miss this are checked
 *     against the type's "top" search list instead.
 */
async function isVerified(meta, imdbId, catalogType) {
  if (!meta || !meta.name) return false;
  const returnedId = String(meta.imdb_id || meta.id || '');
  if (returnedId !== imdbId) return false;
  const hasEpisodes = Array.isArray(meta.videos) && meta.videos.length > 0;
  if (meta.popularities || hasEpisodes) return true;

  // Fallback for thin records: is this id part of the requested type's catalog?
  const names = String(meta.name).toLowerCase();
  const lists = await Promise.allSettled([
    fetchJSON(`${BASE}/catalog/${catalogType}/top/search=${enc(names)}.json`),
    fetchJSON(`${BASE}/catalog/${catalogType}/year/genre=${Number(meta.releaseInfo) || Number(meta.year) || 2000}.json`),
  ]);
  return lists.some(
    (r) =>
      r.status === 'fulfilled' &&
      (r.value?.metas || []).some((m) => (m.imdb_id || m.id) === imdbId)
  );
}

/**
 * Full details for a movie or series, including episode list for series.
 * `validate: false` is used for items that came straight out of a typed catalog
 * list, where the content type is already guaranteed.
 */
export async function metaCinemeta(imdbId, hintType = 'movie', { validate = true } = {}) {
  return cached(`cm:meta:${imdbId}:${hintType}`, TTL.LONG, async () => {
    const catalogType = hintType === 'tv' ? 'series' : 'movie';
    let meta = null;
    try {
      const payload = await fetchJSON(`${BASE}/meta/${catalogType}/${enc(imdbId)}.json`);
      const candidate = payload?.meta;
      if (candidate && (validate ? await isVerified(candidate, imdbId, catalogType) : candidate.name)) {
        meta = candidate;
      }
    } catch {
      meta = null;
    }
    if (!meta) return null;

    const media = normalizeCinemeta(meta, hintType);
    const videos = Array.isArray(meta.videos) ? meta.videos : [];
    const episodes = videos
      .filter((v) => Number(v.season) > 0 && Number(v.number ?? v.episode) > 0)
      .map(normalizeCinemetaVideo)
      .sort((a, b) => a.season - b.season || a.number - b.number);
    media.episodes = media.mediaType === 'tv' ? episodes.length || null : 1;
    const seasons = [...new Set(episodes.map((e) => e.season))].map((season) => ({
      season,
      episodes: episodes.filter((e) => e.season === season),
    }));
    return {
      ...media,
      episodesList: episodes,
      seasons,
      seasonCount: seasons.length,
    };
  });
}

/** Search both movies and series at once, concurrently. */
export async function searchAllCinemeta(query) {
  const [movies, series] = await Promise.all([
    searchCinemeta(query, 'movie').catch(() => []),
    searchCinemeta(query, 'tv').catch(() => []),
  ]);
  return [...movies, ...series];
}

/** Fetch details for several ids at once (used by recommendations). */
export async function metaMany(ids, limit = 4) {
  return mapLimit(ids.slice(0, limit), limit, (id) => metaCinemeta(id).catch(() => null));
}
