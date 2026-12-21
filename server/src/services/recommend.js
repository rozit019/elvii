// "Because you watched …" — personalised picks derived from a user's vault.
//
// Signals used, in order of weight:
//   • genres of titles they rated highly / finished / favourited
//   • genres of titles they are currently watching
//   • what came before (direct AniList recommendations for anime entries)
// Candidates are pulled from the same catalog the rest of the site uses, then
// ranked against the taste profile and filtered to things not already in the vault.
import Entry from '../models/Entry.js';
import {
  popularCinemeta,
  searchCinemeta,
  metaCinemeta,
  popularAnime,
  animeDetail,
} from './providers.js';
import { mapLimit } from '../providers/http.js';
import { cached, TTL } from '../lib/cache.js';

const EMPTY = { seed: null, items: [], genres: [], because: 'Trending on Elvi' };

const norm = (t) => (t || '').toLowerCase().trim();

/** Build the taste profile (genre weights) from library entries. */
function tasteProfile(entries) {
  const weights = new Map();
  const bump = (g, w) => {
    if (!g) return;
    weights.set(g, (weights.get(g) || 0) + w);
  };
  for (const e of entries) {
    const base = e.rating ? e.rating / 10 : e.status === 'completed' ? 0.55 : e.status === 'watching' ? 0.45 : 0.2;
    const mult = e.favorite ? 1.35 : 1;
    for (const g of e.media?.genres || []) bump(g, base * mult);
  }
  return weights;
}

/** Pick the entry that best explains the next set of picks. */
function pickSeed(entries) {
  const scored = entries
    .map((e) => ({
      e,
      s:
        (e.favorite ? 3 : 0) +
        (e.rating || 0) / 4 +
        (e.status === 'watching' ? 2.4 : 0) +
        (e.status === 'completed' ? 1.2 : 0) +
        ((e.media?.genres || []).length ? 0.6 : 0),
    }))
    .filter((x) => (x.e.media?.genres || []).length > 0 || x.e.mediaType === 'anime')
    .sort((a, b) => b.s - a.s);
  return scored[0]?.e || null;
}

const shape = (m) => ({
  id: m.id,
  sourceId: m.sourceId,
  provider: m.provider,
  mediaType: m.mediaType,
  title: m.title,
  altTitle: m.altTitle || '',
  year: m.year || '',
  poster: m.poster || '',
  posterLarge: m.posterLarge || m.poster || '',
  backdrop: m.backdrop || '',
  genres: m.genres || [],
  synopsis: m.synopsis || '',
  score: m.score ?? null,
  scoreSource: m.scoreSource || '',
  episodes: m.episodes ?? null,
  runtime: m.runtime || '',
});

/**
 * @param {Array} entries  lean library entries for the user
 * @param {Object} opts    { limit }
 */
export async function recommendationsFor(entries, { limit = 12 } = {}) {
  if (!entries?.length) return EMPTY;

  const have = new Set(entries.map((e) => e.externalId));
  const haveTitles = new Set(entries.map((e) => norm(e.media?.title)));
  const seed = pickSeed(entries);
  if (!seed) return EMPTY;

  const key = `recs:${entries.length}:${seed.externalId}:${[...have].sort().join(',').slice(0, 400)}:${limit}`;
  return cached(key, TTL.SHORT, async () => {
    const weights = tasteProfile(entries);
    const topGenres = [...weights.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
    const seedGenres = seed.media?.genres || [];
    const pool = [];
    const push = (list, why) => (list || []).forEach((m) => m && pool.push({ ...shape(m), why }));

    // 1. direct relations — for anime the provider hands us curated picks
    if (seed.mediaType === 'anime' && /^anilist:/.test(seed.externalId)) {
      const d = await animeDetail(seed.externalId.slice(8)).catch(() => null);
      push((d?.recommendations || []).slice(0, 10), 'similar');
    }

    // 2. same medium, strongest genre of the seed
    const genre = seedGenres[0] || topGenres[0] || '';
    const tasks = [];
    // medium mix comes from the seed plus what the vault mostly watches
    const typesInVault = new Set(entries.map((e) => e.mediaType));
    const wantMovie = seed.mediaType === 'movie' || typesInVault.has('movie');
    const wantTv = seed.mediaType === 'tv' || typesInVault.has('tv');
    const wantAnime = seed.mediaType === 'anime' || typesInVault.has('anime');

    if (wantMovie) tasks.push(popularCinemeta('movie', seed.mediaType === 'movie' ? genre : '', 0).catch(() => []).then((l) => push(l.slice(0, 40), 'genre')));
    if (wantTv) tasks.push(popularCinemeta('tv', seed.mediaType === 'tv' ? genre : '', 0).catch(() => []).then((l) => push(l.slice(0, 40), 'genre')));
    if (wantAnime) tasks.push(popularAnime({ genre: seed.mediaType === 'anime' ? genre : '', perPage: 25 }).catch(() => []).then((l) => push(l.slice(0, 25), 'genre')));

    // 3. a title lookup by the seed's own name bridges providers (movie → its show, etc.)
    await Promise.all(tasks);

    // 4. broaden: second genre of the seed within the same medium
    const g2 = seedGenres[1];
    if (g2 && seed.mediaType !== 'anime') {
      const extra = await popularCinemeta(seed.mediaType, g2, 0).catch(() => []);
      push(extra.slice(0, 20), 'genre');
    }

    // rank: genre overlap with the whole taste profile + provider score + diversity by medium
    const seen = new Set();
    const ranked = pool
      .filter((m) => {
        if (!m.id || have.has(m.id) || haveTitles.has(norm(m.title))) return false;
        if (seen.has(m.id)) return false;
        seen.add(m.id);
        return true;
      })
      .map((m) => {
        const overlap = (m.genres || []).reduce((s, g) => s + (weights.get(g) || 0), 0);
        const seedOverlap = (m.genres || []).filter((g) => seedGenres.includes(g)).length;
        const why = m.why === 'similar' ? 'similar' : seedOverlap > 0 ? 'seed' : 'genre';
        // quality gate: nobody wants a 5.4 filler title next to their favourites
        const q = m.score == null ? 6.8 : m.score;
        return { m, why, quality: q, score: overlap * 1.6 + seedOverlap * 2.4 + q / 2.2 + (m.why === 'similar' ? 2.4 : 0) };
      })
      .filter((r) => r.quality >= 7.1 || r.why === 'similar')
      .sort((a, b) => b.score - a.score);

    // Round-robin across mediums so the row is a healthy mix, best pick first.
    const buckets = { movie: [], tv: [], anime: [] };
    for (const r of ranked) (buckets[r.m.mediaType] || buckets.movie).push(r);
    const picked = [];
    let added = true;
    while (picked.length < limit && added) {
      added = false;
      for (const t of ['movie', 'tv', 'anime']) {
        const next = buckets[t].shift();
        if (next) {
          picked.push(next);
          added = true;
        }
        if (picked.length >= limit) break;
      }
    }

    // thumbnails need ratings for the cards: enrich the first few movies/shows
    const head = picked.slice(0, 8);
    const tail = picked.slice(8);
    const enriched = await mapLimit(head, 8, async (r) => {
      if (r.m.mediaType === 'anime' || r.m.score) return r;
      const full = await metaCinemeta(r.m.sourceId || String(r.m.id).replace(/^imdb:/, ''), r.m.mediaType === 'tv' ? 'tv' : 'movie', { validate: false }).catch(() => null);
      if (!full) return r;
      return { ...r, m: { ...r.m, score: full.score ?? r.m.score, scoreSource: full.scoreSource || r.m.scoreSource, runtime: full.runtime || r.m.runtime, genres: full.genres?.length ? full.genres : r.m.genres, backdrop: r.m.backdrop || full.backdrop } };
    });

    const items = [...enriched, ...tail].map((r) => ({
      ...r.m,
      because: r.why === 'similar' ? 'more like this' : r.why === 'seed' ? `more like ${seed.media.title}` : 'picked for your taste',
    }));

    return {
      seed: { id: seed.externalId, title: seed.media.title, mediaType: seed.mediaType, poster: seed.media.poster, year: seed.media.year },
      genres: topGenres.slice(0, 5),
      because: `Because you watched ${seed.media.title}`,
      items,
    };
  });
}

/** Convenience: recommendations for a user id. */
export async function recommendationsForUser(userId, opts) {
  const entries = await Entry.find({ user: userId }).sort({ updatedAt: -1 }).limit(80).lean();
  return recommendationsFor(entries, opts);
}

