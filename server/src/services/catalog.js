// Unified catalog service: merges movies + TV (Cinemeta/IMDb) and anime (AniList)
// into one consistent API surface used by the routes.
import {
  searchCinemeta,
  popularCinemeta,
  yearCinemeta,
  metaCinemeta,
  searchAllCinemeta,
} from "../providers/cinemeta.js";
import {
  searchAnime,
  trendingAnime,
  popularAnime,
  seasonalAnime,
  topAnime,
  animeDetail,
  currentSeason,
} from "../providers/anilist.js";
import { mapLimit } from "../providers/http.js";
import { cached, TTL } from "../lib/cache.js";

const dedupe = (items) => {
  const seen = new Set();
  return items.filter((item) => {
    if (!item || !item.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
};

const relevance = (query, item) => {
  const q = query.toLowerCase().trim();
  const title = (item.title || "").toLowerCase();
  const alt = (item.altTitle || "").toLowerCase();
  if (title === q || alt === q) return 3;
  if (title.startsWith(q) || alt.startsWith(q)) return 2;
  if (title.includes(q) || alt.includes(q)) return 1;
  return 0;
};

/**
 * Catalog payloads (search, popularity lists) are lightweight and sometimes miss
 * ratings / genres / runtimes. Bottleneck through the cached detail endpoint so
 * every card can show a score. Cached for hours, so this is cheap after warm-up.
 */
async function enrichCinemeta(items, limit = 12) {
  const targets = items.slice(0, limit);
  if (!targets.length) return items;
  const details = await mapLimit(targets, 8, (m) =>
    metaCinemeta(
      m.sourceId || String(m.id).replace(/^imdb:/, ""),
      m.mediaType === "tv" ? "tv" : "movie",
      { validate: false },
    ).catch(() => null),
  );
  return items.map((item, i) => {
    const full = details[i];
    if (!full) return item;
    return {
      ...item,
      score: full.score ?? item.score ?? null,
      scoreSource: full.scoreSource || item.scoreSource || "",
      runtime: full.runtime || item.runtime || "",
      genres: full.genres?.length ? full.genres : item.genres,
      episodes: full.episodes ?? item.episodes ?? null,
      backdrop: item.backdrop || full.backdrop,
    };
  });
}

const byScore = (a, b) => (b.score ?? 0) - (a.score ?? 0);

/**
 * Search across every provider in parallel.
 * `type` = all | movie | tv | anime
 */
export async function searchAll(query, type = "all") {
  const q = String(query || "").trim();
  if (!q) return [];
  return cached(`search:${type}:${q}`, TTL.SHORT, async () => {
    let results = [];
    if (type === "movie") {
      results = await searchCinemeta(q, "movie").catch(() => []);
    } else if (type === "tv") {
      results = await searchCinemeta(q, "tv").catch(() => []);
    } else if (type === "anime") {
      results = await searchAnime(q, 1, 18).catch(() => []);
    } else {
      const [cinemeta, anime] = await Promise.all([
        searchAllCinemeta(q).catch(() => []),
        searchAnime(q, 1, 12).catch(() => []),
      ]);
      results = [...cinemeta, ...anime];
    }
    results = dedupe(results);

    // Provider order is relevance-ish, so enrich the head of the list first:
    // search payloads from Cinemeta carry no rating, and we need one to tell a
    // real title from a 2.7-rated look-alike with the same name.
    if (type !== "anime") {
      const head = results.slice(0, 16);
      const tail = results.slice(16);
      results = [...(await enrichCinemeta(head, head.length)), ...tail];
    }

    // Rank: title relevance, gated by quality so an obscure exact-name match
    // never outranks the popular title people actually mean.
    const rank = (item) => {
      const rel = relevance(q, item);
      const scored = item.score != null;
      const quality = scored ? item.score : 6.5;
      const credible = !scored || item.score >= 6.8;
      let s = 0;
      if (rel === 3) s += credible ? 5 : 1.2;
      else if (rel === 2) s += credible ? 3.5 : 1.6;
      else if (rel === 1) s += 1.5;
      s += quality / 2;
      if (rel < 3 && scored && item.score < 6.5) s -= 3;
      return s;
    };

    results = results
      .map((item, index) => ({ item, index, rank: rank(item) }))
      .sort((a, b) => b.rank - a.rank || a.index - b.index)
      .map(({ item }) => item);

    return results;
  });
}

/** Home screen: curated rails from every provider, interleaved into a hero. */
export async function trending({ limit = 12 } = {}) {
  return cached(`home:trending:${limit}`, TTL.MEDIUM, async () => {
    const [moviesPool, showsPool, animeTrend, animeSeason, animeTop] =
      await Promise.all([
        popularCinemeta("movie", "", 0).catch(() => []),
        popularCinemeta("tv", "", 0).catch(() => []),
        trendingAnime(limit).catch(() => []),
        seasonalAnime(null, null, limit).catch(() => []),
        topAnime(limit).catch(() => []),
      ]);

    const topMoviesPool = [...moviesPool].sort(byScore).slice(0, limit);
    const topShowsPool = [...showsPool].sort(byScore).slice(0, limit);

    // Enrich the rails that get displayed (movies/shows — anime arrives fully formed).
    const [popularMovies, popularShows, topMovies, topShows] =
      await Promise.all([
        enrichCinemeta(moviesPool.slice(0, limit), limit),
        enrichCinemeta(showsPool.slice(0, limit), limit),
        enrichCinemeta(topMoviesPool, limit),
        enrichCinemeta(topShowsPool, limit),
      ]);

    const interleave = (a, b) => {
      const out = [];
      const max = Math.max(a.length, b.length);
      for (let i = 0; i < max; i += 1) {
        if (a[i]) out.push(a[i]);
        if (b[i]) out.push(b[i]);
      }
      return out;
    };

    const heroSource = interleave(
      topMovies.slice(0, 4),
      interleave(
        topShows.slice(0, 4),
        interleave(animeTrend.slice(0, 3), animeSeason.slice(0, 2)),
      ),
    );

    return {
      hero: dedupe(heroSource).slice(0, 8),
      popularMovies,
      popularShows,
      topMovies,
      topShows,
      animeTrending: animeTrend,
      animeSeason,
      animeTop,
      season: currentSeason(),
    };
  });
}

// Map the shared genre list onto AniList's genre vocabulary.
const ANIME_GENRE_MAP = {
  "Sci-Fi": "Sci-Fi",
  "Reality-TV": null,
  "Talk-Show": null,
  "Game-Show": null,
  Biography: null,
};
function animeGenreFor(genre) {
  if (!genre) return "";
  if (genre in ANIME_GENRE_MAP) return ANIME_GENRE_MAP[genre];
  return genre;
}

export const DISCOVER_PAGE = 18;

/**
 * Deeper discovery rails grouped by medium for the "Explore" page.
 *
 * Paged: `page` (1-based) returns the next DISCOVER_PAGE titles per rail, so the
 * first load only pays for 18 enrichment lookups per rail instead of the whole
 * catalog. Cinemeta catalogs carry ~100 titles each and honour `skip`; anime
 * comes from AniList, which pages natively in a single request.
 */
export async function discover({ type = "all", genre = "", page = 1 } = {}) {
  const pageNo = Math.max(1, Math.floor(Number(page) || 1));
  const size = DISCOVER_PAGE;

  return cached(`discover:${type}:${genre}:${pageNo}`, TTL.MEDIUM, async () => {
    const animeGenre = animeGenreFor(genre);
    const wantMovies = type === "all" || type === "movie";
    const wantTv = type === "all" || type === "tv";
    const wantAnime = type === "all" || type === "anime";
    const year = new Date().getFullYear();

    // Cinemeta's catalog is a flat ~100-title list, so page N starts at skip=(N-1)*size.
    const skip = (pageNo - 1) * size;

    const [movies, shows, anime, yearMovies, yearShows] = await Promise.all([
      wantMovies ? popularCinemeta("movie", genre, skip).catch(() => []) : [],
      wantTv ? popularCinemeta("tv", genre, skip).catch(() => []) : [],
      wantAnime
        ? popularAnime({
            genre: animeGenre,
            perPage: size,
            page: pageNo,
          }).catch(() => [])
        : [],
      wantMovies ? yearCinemeta("movie", year, skip).catch(() => []) : [],
      wantTv ? yearCinemeta("tv", year, skip).catch(() => []) : [],
    ]);

    const slice = (arr) => (arr || []).slice(0, size);
    const [enrichedMovies, enrichedShows, enrichedNewMovies, enrichedNewShows] =
      await Promise.all([
        enrichCinemeta(slice(movies), size),
        enrichCinemeta(slice(shows), size),
        enrichCinemeta(slice(yearMovies), size),
        enrichCinemeta(slice(yearShows), size),
      ]);

    // A rail that came back short (or empty) means the catalog ran out.
    const hasMore = {
      movies: wantMovies ? movies.length > size : false,
      shows: wantTv ? shows.length > size : false,
      anime: wantAnime ? anime.length >= size : false,
      newMovies: wantMovies ? yearMovies.length > size : false,
      newShows: wantTv ? yearShows.length > size : false,
    };

    return {
      movies: enrichedMovies,
      shows: enrichedShows,
      anime,
      newMovies: enrichedNewMovies,
      newShows: enrichedNewShows,
      genre,
      type,
      page: pageNo,
      pageSize: size,
      hasMore,
    };
  });
}

/** Normalise any incoming id ("imdb:tt123", "anilist:456", bare "tt123" or "456"). */
export function parseId(id) {
  const raw = String(id || "").trim();
  if (raw.startsWith("anilist:"))
    return { mediaType: "anime", sourceId: raw.slice(8) };
  if (raw.startsWith("imdb:"))
    return { mediaType: null, sourceId: raw.slice(5) };
  if (/^tt\d+$/.test(raw)) return { mediaType: null, sourceId: raw };
  if (/^\d+$/.test(raw)) return { mediaType: "anime", sourceId: raw };
  return null;
}

/** Canonical durable id stored in the database, e.g. "imdb:tt0903747" / "anilist:154587". */
export const canonicalId = (item) =>
  `${item.provider === "anilist" ? "anilist" : "imdb"}:${item.sourceId}`;

/** Full detail view for a movie, show or anime, plus "more like this". */
export async function detail(id, hintType = "") {
  const parsed = parseId(id);
  if (!parsed) return null;

  // AniList ids only ever resolve against AniList.
  if (parsed.mediaType === "anime") {
    const anime = await animeDetail(parsed.sourceId).catch(() => null);
    if (!anime) return null;
    const base = { ...anime, id: canonicalId(anime) };
    return {
      ...base,
      recommendations: (anime.recommendations || []).map((r) => ({
        ...r,
        id: canonicalId(r),
      })),
    };
  }

  // IMDb ids: try the hinted type first, then the other one. metaCinemeta verifies
  // every record, so a wrong-type lookup can never return a different title.
  const isTvHint = hintType === "tv" || hintType === "series";
  const order = isTvHint ? ["tv", "movie"] : ["movie", "tv"];
  let meta = null;
  for (const t of order) {
    // eslint-disable-next-line no-await-in-loop
    const found = await metaCinemeta(parsed.sourceId, t).catch(() => null);
    if (found) {
      meta = found;
      break;
    }
  }
  if (!meta) return null;

  // "More like this": same medium, shared genre, from the matching provider.
  let recommendations = [];
  try {
    const pool = await popularCinemeta(
      meta.mediaType,
      meta.genres?.[0] || "",
      0,
    ).catch(() => []);
    const norm = (t) => (t || "").toLowerCase().trim();
    const similar = pool
      .filter((m) => m.id !== meta.id && norm(m.title) !== norm(meta.title))
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, 8);
    recommendations = await enrichCinemeta(similar, 8);
  } catch {
    recommendations = [];
  }
  return { ...meta, id: canonicalId(meta), recommendations };
}

export { searchAnime, trendingAnime, seasonalAnime };
