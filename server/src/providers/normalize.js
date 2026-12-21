// Every provider is normalised into this single shape so the client only
// ever deals with one kind of object.
//
// {
//   id: "tmdb:tt1375666"            stable, source-qualified
//   sourceId: "tt1375666"
//   mediaType: "movie" | "tv" | "anime"
//   title, altTitle, year, released (ISO or ""),
//   poster, posterLarge, backdrop,
//   genres: [], synopsis, score (0-10 | null), scoreSource: "IMDb" | "AniList",
//   runtime: "148 min", episodes: number | null, status: "Ended" | ...,
//   provider: "cinemeta" | "anilist"
// }

export const stripHtml = (value = '') =>
  String(value)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const toNumber = (value) => {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : null;
};

const cleanIds = (base, sourceId) => ({
  id: base + sourceId,
  sourceId,
  provider: 'cinemeta',
});

/* ------------------------------- Cinemeta (movies + series, IMDb data) ------------------------------- */

export function normalizeCinemeta(meta, fallbackType = 'movie') {
  if (!meta || !meta.id) return null;
  const isSeries = (meta.type || fallbackType) === 'series';
  const mediaType = isSeries ? 'tv' : 'movie';
  const year = meta.year ? String(meta.year) : meta.releaseInfo ? String(meta.releaseInfo).slice(0, 4) : '';
  const genres = Array.isArray(meta.genres)
    ? meta.genres
    : Array.isArray(meta.genre)
    ? meta.genre
    : [];
  const score = toNumber(meta.imdbRating);

  return {
    ...cleanIds('imdb:', meta.id),
    mediaType,
    title: meta.name || 'Untitled',
    altTitle: '',
    year,
    released: meta.released || '',
    poster: `https://images.metahub.space/poster/small/${meta.id}/img`,
    posterLarge: `https://images.metahub.space/poster/large/${meta.id}/img`,
    backdrop: meta.background || `https://images.metahub.space/background/medium/${meta.id}/img`,
    genres: genres.slice(0, 6),
    synopsis: meta.description || '',
    score,
    scoreSource: score !== null ? 'IMDb' : '',
    runtime: meta.runtime || '',
    episodes: isSeries ? null : 1,
    status: meta.status || (isSeries ? '' : 'Released'),
    cast: Array.isArray(meta.cast) ? meta.cast.slice(0, 6) : [],
    director: Array.isArray(meta.director) ? meta.director : meta.director ? [meta.director] : [],
    writers: Array.isArray(meta.writer) ? meta.writer.slice(0, 4) : [],
    country: meta.country || '',
    awards: meta.awards || '',
    trailer: meta.trailerStreams?.[0]?.ytId || meta.trailers?.[0]?.source || '',
  };
}

export function normalizeCinemetaVideo(video) {
  return {
    season: Number(video.season) || 0,
    number: Number(video.number ?? video.episode) || 0,
    title: video.name || video.title || '',
    overview: video.overview || video.description || '',
    aired: video.firstAired || video.released || '',
    rating: toNumber(video.rating),
    thumbnail: video.thumbnail || '',
  };
}

/* ------------------------------- AniList (anime) ------------------------------- */

const ANILIST_SEASON_YEAR = (media) => {
  const year = media.seasonYear || media.startDate?.year || '';
  return year ? String(year) : '';
};

const FORMAT_LABEL = {
  TV: 'TV',
  TV_SHORT: 'TV Short',
  MOVIE: 'Movie',
  SPECIAL: 'Special',
  OVA: 'OVA',
  ONA: 'ONA',
  MUSIC: 'Music',
  MANGA: 'Manga',
  NOVEL: 'Novel',
  ONE_SHOT: 'One Shot',
};

const STATUS_LABEL = {
  FINISHED: 'Finished',
  RELEASING: 'Airing',
  NOT_YET_RELEASED: 'Upcoming',
  CANCELLED: 'Cancelled',
  HIATUS: 'Hiatus',
};

export function normalizeAnilist(media) {
  if (!media || !media.id) return null;
  const title = media.title?.english || media.title?.romaji || media.title?.native || 'Untitled';
  const altTitle = media.title?.romaji && media.title.romaji !== title ? media.title.romaji : '';
  const score = media.averageScore != null ? Math.round(media.averageScore) / 10 : null;

  return {
    id: `anilist:${media.id}`,
    sourceId: String(media.id),
    provider: 'anilist',
    mediaType: 'anime',
    title,
    altTitle,
    year: ANILIST_SEASON_YEAR(media),
    released: media.startDate?.year
      ? `${media.startDate.year}-${String(media.startDate.month || 1).padStart(2, '0')}-${String(media.startDate.day || 1).padStart(2, '0')}`
      : '',
    poster: media.coverImage?.large || media.coverImage?.medium || '',
    posterLarge: media.coverImage?.extraLarge || media.coverImage?.large || '',
    backdrop: media.bannerImage || media.coverImage?.extraLarge || '',
    genres: (media.genres || []).slice(0, 6),
    synopsis: stripHtml(media.description || ''),
    score,
    scoreSource: score !== null ? 'AniList' : '',
    runtime: media.duration ? `${media.duration} min` : '',
    episodes: media.episodes ?? null,
    status: STATUS_LABEL[media.status] || media.status || '',
    format: FORMAT_LABEL[media.format] || media.format || '',
    season: media.season || '',
    studios: (media.studios?.nodes || []).map((s) => s.name).slice(0, 4),
    trailer: media.trailer?.site === 'youtube' ? media.trailer.id : '',
    siteUrl: media.siteUrl || '',
    popularity: media.popularity || 0,
  };
}

/* ------------------------------- Entry snapshot (what gets stored in Mongo) ------------------------------- */

export function toEntryMedia(media) {
  return {
    title: media.title,
    altTitle: media.altTitle || '',
    year: media.year || '',
    poster: media.posterLarge || media.poster || '',
    backdrop: media.backdrop || '',
    genres: media.genres || [],
    synopsis: (media.synopsis || '').slice(0, 1200),
    score: media.score ?? null,
    episodes: media.episodes ?? null,
    runtime: media.runtime || '',
  };
}
