import { fetchJSON, mapLimit } from './http.js';
import { cached, TTL } from '../lib/cache.js';
import { normalizeAnilist } from './normalize.js';

const ENDPOINT = 'https://graphql.anilist.co';

const MEDIA_FIELDS = `
  id
  title { romaji english native }
  description(asHtml: false)
  coverImage { extraLarge large medium }
  bannerImage
  averageScore meanScore popularity
  episodes duration status season seasonYear format
  genres
  studios(isMain: true) { nodes { name } }
  startDate { year month day }
  trailer { id site }
  siteUrl
`;

const PAGE_QUERY = `
  query ($page: Int, $perPage: Int, $search: String, $genre: String, $season: MediaSeason, $seasonYear: Int, $format: MediaFormat, $sort: [MediaSort]) {
    Page(page: $page, perPage: $perPage) {
      pageInfo { total currentPage lastPage hasNextPage }
      media(search: $search, type: ANIME, genre: $genre, season: $season, seasonYear: $seasonYear, format: $format, sort: $sort, isAdult: false) {
        ${MEDIA_FIELDS}
      }
    }
  }
`;

const DETAIL_QUERY = `
  query ($id: Int) {
    Media(id: $id, type: ANIME) {
      ${MEDIA_FIELDS}
      nextAiringEpisode { episode airingAt timeUntilAiring }
      relations { edges { relationType node { id type } } }
      recommendations(perPage: 10, sort: RATING_DESC) { nodes { mediaRecommendation { ${MEDIA_FIELDS} } } }
      externalLinks { site url }
      source
    }
  }
`;

/* ---------- polite rate limiting ----------
 * AniList allows ~30 requests/minute per IP and answers 429 with a `retry-after`
 * header once you exceed it. Rather than letting bursts fail (which used to make
 * titles silently vanish), we space requests out client-side and wait out 429s.
 */
const RATE = { limit: 26, windowMs: 60_000, minGapMs: 650 };
const MAX_RETRIES = 3;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let timestamps = [];
let lastCallAt = 0;

async function waitForSlot() {
  for (;;) {
    const now = Date.now();
    timestamps = timestamps.filter((t) => now - t < RATE.windowMs);
    const gapWait = Math.max(0, lastCallAt + RATE.minGapMs - now);
    const windowWait = timestamps.length >= RATE.limit ? RATE.windowMs - (now - timestamps[0]) + 100 : 0;
    const wait = Math.max(gapWait, windowWait);
    if (wait <= 0) {
      lastCallAt = Date.now();
      timestamps.push(lastCallAt);
      return;
    }
    await sleep(Math.min(wait, 4000));
  }
}

async function gql(query, variables) {
  for (let attempt = 0; ; attempt += 1) {
    await waitForSlot();
    try {
      const payload = await fetchJSON(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }),
        timeout: 12000,
      });
      if (payload.errors?.length) {
        const err = new Error(payload.errors[0].message || 'AniList query failed');
        err.status = payload.errors[0].status === 404 ? 404 : 502;
        throw err;
      }
      return payload.data;
    } catch (err) {
      if (err.status === 429 && attempt < MAX_RETRIES) {
        // Reset our window and back off; retry-after is typically a few seconds.
        timestamps = [];
        lastCallAt = 0;
        await sleep(2500 + attempt * 2000);
        continue;
      }
      throw err;
    }
  }
}

const mapPage = (media) => (media || []).map(normalizeAnilist).filter(Boolean);

export async function searchAnime(query, page = 1, perPage = 12) {
  return cached(`al:search:${query}:${page}`, TTL.SHORT, async () => {
    const data = await gql(PAGE_QUERY, { search: query, page, perPage, sort: ['SEARCH_MATCH'] });
    return mapPage(data.Page.media);
  });
}

export async function trendingAnime(perPage = 12) {
  return cached(`al:trending:${perPage}`, TTL.MEDIUM, async () => {
    const data = await gql(PAGE_QUERY, { page: 1, perPage, sort: ['TRENDING_DESC'] });
    return mapPage(data.Page.media);
  });
}

export async function popularAnime({ genre = '', perPage = 12, page = 1, format = null } = {}) {
  return cached(`al:popular:${genre}:${perPage}:${page}:${format}`, TTL.MEDIUM, async () => {
    const data = await gql(PAGE_QUERY, {
      page,
      perPage,
      genre: genre || undefined,
      format: format || undefined,
      sort: ['POPULARITY_DESC'],
    });
    return mapPage(data.Page.media);
  });
}

/** Current anime season, e.g. FALL 2026. */
export function currentSeason(date = new Date()) {
  const m = date.getUTCMonth() + 1;
  const season = m <= 3 ? 'WINTER' : m <= 6 ? 'SPRING' : m <= 9 ? 'SUMMER' : 'FALL';
  return { season, year: date.getUTCFullYear() };
}

export async function seasonalAnime(season = null, year = null, perPage = 12) {
  const current = currentSeason();
  const s = season || current.season;
  const y = year || current.year;
  return cached(`al:season:${s}:${y}:${perPage}`, TTL.MEDIUM, async () => {
    const data = await gql(PAGE_QUERY, { page: 1, perPage, season: s, seasonYear: y, sort: ['POPULARITY_DESC'] });
    return mapPage(data.Page.media);
  });
}

export async function topAnime(perPage = 12) {
  return cached(`al:top:${perPage}`, TTL.MEDIUM, async () => {
    const data = await gql(PAGE_QUERY, { page: 1, perPage, sort: ['SCORE_DESC'] });
    return mapPage(data.Page.media);
  });
}

export async function animeDetail(id) {
  const numericId = Number.parseInt(String(id).replace(/\D/g, ''), 10);
  if (!numericId) return null;
  return cached(`al:detail:${numericId}`, TTL.LONG, async () => {
    const data = await gql(DETAIL_QUERY, { id: numericId });
    const media = normalizeAnilist(data.Media);
    if (!media) return null;
    const recommendations = (data.Media.recommendations?.nodes || [])
      .map((n) => normalizeAnilist(n.mediaRecommendation))
      .filter((m) => m && m.id !== media.id)
      .slice(0, 10);
    return {
      ...media,
      nextAiring: data.Media.nextAiringEpisode || null,
      recommendations,
      episodeCount: media.episodes,
      source: data.Media.source || '',
    };
  });
}

export async function animeRecommendations(id) {
  const detail = await animeDetail(id);
  return detail?.recommendations || [];
}

export const anilistBatch = (ids, limit = 3) => mapLimit(ids, limit, (id) => animeDetail(id).catch(() => null));
