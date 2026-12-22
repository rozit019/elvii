import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Icon from "../components/Icon.jsx";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { authApi, libraryApi } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import MediaCard, { RailSkeleton } from "../components/MediaCard.jsx";
import Avatar from "../components/Avatar.jsx";
import PageHero from "../components/PageHero.jsx";
import {
  STATUS_META,
  STATUS_ORDER,
  formatDate,
  monthLabel,
  timeAgo,
  typeBadge,
} from "../lib/format.js";

const TYPE_TABS = [
  { id: "all", label: "All", icon: "sparkles" },
  { id: "movie", label: "Movies", icon: "film" },
  { id: "tv", label: "TV Shows", icon: "screen" },
  { id: "anime", label: "Anime", icon: "flame" },
];

const SORTS = [
  { id: "recent", label: "Recently updated" },
  { id: "added", label: "Recently added" },
  { id: "rating", label: "Highest rated" },
  { id: "title", label: "Title A–Z" },
  { id: "year", label: "Newest release" },
];

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** How many vault cards render at once before "Show more". */
const VAULT_PAGE = 30;

// Remembers how far "Show more" was expanded on each profile, so a trip to a
// title page and back lands on the same vault window instead of resetting to 30.
const vaultWindows = new Map();

const ratingColor = (r) =>
  r >= 8 ? "#15803d" : r >= 6 ? "#b45309" : r >= 4 ? "#c2410c" : "#be123c";

export default function Profile() {
  const { username } = useParams();
  const { user, setUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const isOwn = Boolean(user && user.username === username);

  const [data, setData] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [entries, setEntries] = useState([]);
  const [feed, setFeed] = useState([]);
  const [editing, setEditing] = useState(false);
  const [recs, setRecs] = useState(null);

  // /api/library/feed is site-wide; this section promises "a trace of this vault",
  // so keep only rows belonging to the profile being viewed.
  const profileFeed = useMemo(
    () => feed.filter((item) => item.user?.username === username),
    [feed, username],
  );

  const [tab, setTab] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sort, setSort] = useState("recent");
  const [favOnly, setFavOnly] = useState(false);
  const [q, setQ] = useState("");
  // The vault renders 30 titles at a time — visitors don't have to drag through
  // hundreds of posters, and big libraries stay fast.
  const [showCount, setShowCount] = useState(
    () => vaultWindows.get(username) || VAULT_PAGE,
  );

  /* ------------------------------ load ------------------------------ */
  const load = useCallback(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");

    const profileReq =
      isOwn && user
        ? Promise.resolve(null)
        : libraryApi.publicProfile(username, controller.signal);

    Promise.all([
      profileReq,
      libraryApi.list({}, controller.signal).catch(() => ({ entries: [] })),
      libraryApi.stats(controller.signal).catch(() => null),
      libraryApi.feed(controller.signal).catch(() => ({ items: [] })),
    ])
      .then(([profile, lib, st, fd]) => {
        const nextEntries = isOwn ? lib.entries : profile.entries;
        setData({ user: isOwn ? user : profile.user, entries: nextEntries });
        setEntries(nextEntries);
        setStats(st);
        setFeed(fd.items || []);
      })
      .catch((err) => {
        if (err.name !== "AbortError")
          setError(err.message || "Could not load this profile");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username, isOwn, user?.id]);

  useEffect(() => {
    const cancel = load();
    return cancel;
  }, [load]);

  // Deep link: /u/you?edit=1 opens the edit dialog (used by the account menu).
  useEffect(() => {
    if (isOwn && new URLSearchParams(location.search).get("edit"))
      setEditing(true);
  }, [isOwn, location.search]);

  /* ------------------------------ actions ------------------------------ */
  const toggleFav = useCallback(
    async (entry) => {
      const next = !entry.favorite;
      setEntries((list) =>
        list.map((e) => (e._id === entry._id ? { ...e, favorite: next } : e)),
      );
      // The FAVOURITES stat card reads the server aggregate, so nudge it too —
      // otherwise the heart fills but the counter keeps the old number.
      setStats((st) =>
        st
          ? {
              ...st,
              favorites: Math.max(0, (st.favorites || 0) + (next ? 1 : -1)),
            }
          : st,
      );
      try {
        await libraryApi.update(entry._id, { favorite: next });
        toast.success(next ? "Added to favourites" : "Removed from favourites");
        libraryApi
          .stats()
          .then(setStats)
          .catch(() => {});
      } catch (err) {
        setEntries((list) =>
          list.map((e) =>
            e._id === entry._id ? { ...e, favorite: !next } : e,
          ),
        );
        setStats((st) =>
          st
            ? {
                ...st,
                favorites: Math.max(0, (st.favorites || 0) + (next ? -1 : 1)),
              }
            : st,
        );
        toast.error(err.message || "Could not update");
      }
    },
    [toast],
  );

  const remove = useCallback(
    async (entry) => {
      const snapshot = entries;
      setEntries((list) => list.filter((e) => e._id !== entry._id));
      try {
        await libraryApi.remove(entry._id);
        toast.success(`Removed “${entry.media.title}”`);
        libraryApi
          .stats()
          .then(setStats)
          .catch(() => {});
      } catch (err) {
        setEntries(snapshot);
        toast.error(err.message || "Could not remove");
      }
    },
    [entries, toast],
  );

  const cycleStatus = useCallback(
    async (entry) => {
      if (!isOwn) return;
      const next =
        entry.status === "watching"
          ? "completed"
          : entry.status === "completed"
            ? "planned"
            : entry.status === "planned"
              ? "watching"
              : "watching";
      setEntries((list) =>
        list.map((e) => (e._id === entry._id ? { ...e, status: next } : e)),
      );
      try {
        await libraryApi.update(entry._id, { status: next });
        toast.success(`Moved to ${STATUS_META[next].label.toLowerCase()}`);
        libraryApi
          .stats()
          .then(setStats)
          .catch(() => {});
      } catch (err) {
        setEntries((list) =>
          list.map((e) =>
            e._id === entry._id ? { ...e, status: entry.status } : e,
          ),
        );
        toast.error(err.message || "Could not update");
      }
    },
    [isOwn, toast],
  );

  const copyProfileLink = useCallback(async () => {
    const url = `${window.location.origin}/u/${username}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Profile link copied to clipboard");
    } catch {
      toast.info(url);
    }
  }, [username, toast]);

  /* ------------------------------ derived ------------------------------ */
  const filtered = useMemo(() => {
    let list = [...entries];
    if (tab !== "all") list = list.filter((e) => e.mediaType === tab);
    if (statusFilter !== "all")
      list = list.filter((e) => e.status === statusFilter);
    if (favOnly) list = list.filter((e) => e.favorite);
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter((e) => e.media.title.toLowerCase().includes(needle));
    }
    const cmp = {
      recent: (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt),
      added: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
      rating: (a, b) =>
        (b.rating || 0) - (a.rating || 0) ||
        new Date(b.updatedAt) - new Date(a.updatedAt),
      title: (a, b) => a.media.title.localeCompare(b.media.title),
      year: (a, b) => (b.media.year || "").localeCompare(a.media.year || ""),
    };
    return list.sort(cmp[sort] || cmp.recent);
  }, [entries, tab, statusFilter, favOnly, q, sort]);

  const typeCounts = useMemo(() => {
    const c = { all: entries.length, movie: 0, tv: 0, anime: 0 };
    for (const e of entries) c[e.mediaType] = (c[e.mediaType] || 0) + 1;
    return c;
  }, [entries]);

  const statusCounts = useMemo(() => {
    const c = { all: entries.length };
    for (const e of entries) c[e.status] = (c[e.status] || 0) + 1;
    return c;
  }, [entries]);

  const localStats = useMemo(() => {
    if (!entries.length)
      return { genres: [], timeline: [], avg: null, episodes: 0, favs: 0 };
    const genres = {};
    const months = {};
    let sum = 0;
    let rated = 0;
    let episodes = 0;
    let favs = 0;
    for (const e of entries) {
      for (const g of e.media?.genres || []) genres[g] = (genres[g] || 0) + 1;
      const key = new Date(e.createdAt).toISOString().slice(0, 7);
      months[key] = (months[key] || 0) + 1;
      if (e.rating) {
        sum += e.rating;
        rated += 1;
      }
      if (e.mediaType !== "movie") episodes += e.progress || 0;
      if (e.favorite) favs += 1;
    }
    const timeline = [];
    const now = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1),
      );
      const k = d.toISOString().slice(0, 7);
      timeline.push({ month: k, count: months[k] || 0 });
    }
    return {
      genres: Object.entries(genres)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([name, count]) => ({ name, count })),
      timeline,
      avg: rated ? Number((sum / rated).toFixed(1)) : null,
      episodes,
      favs,
    };
  }, [entries]);

  const profileUser = data?.user || (isOwn ? user : null);
  const useServerStats = isOwn && stats;
  const avgRating = useServerStats ? stats.averageRating : localStats.avg;
  const favCount = useServerStats ? stats.favorites : localStats.favs;
  const episodesWatched = useServerStats
    ? stats.episodesWatched
    : localStats.episodes;
  const topGenres = useServerStats ? stats.topGenres : localStats.genres;
  const timeline = useServerStats ? stats.timeline : localStats.timeline;

  const favorites = useMemo(
    () =>
      entries
        .filter((e) => e.favorite)
        .sort((a, b) => (b.rating || 0) - (a.rating || 0)),
    [entries],
  );
  // "Top rated" means top rated: only titles that actually carry a score, highest first.
  // Unrated additions never sneak in here — they belong in the vault / Recently watched.
  const topRated = useMemo(
    () =>
      entries
        .filter((e) => e.rating > 0)
        .sort(
          (a, b) =>
            b.rating - a.rating ||
            new Date(b.updatedAt) - new Date(a.updatedAt),
        )
        .slice(0, 4),
    [entries],
  );
  const hasRatings = useMemo(
    () => entries.some((e) => e.rating > 0),
    [entries],
  );
  const currentlyWatching = useMemo(
    () => entries.filter((e) => e.status === "watching"),
    [entries],
  );
  const recentlyWatched = useMemo(
    () => entries.filter((e) => e.status === "completed").slice(0, 10),
    [entries],
  );
  const highestRated = useMemo(
    () =>
      [...entries]
        .filter((e) => e.rating)
        .sort((a, b) => b.rating - a.rating)[0] || null,
    [entries],
  );

  const ratingHistogram = useMemo(() => {
    const buckets = { 10: 0, 8: 0, 6: 0, 4: 0, 2: 0 };
    let total = 0;
    for (const e of entries) {
      if (!e.rating) continue;
      total += 1;
      if (e.rating === 10) buckets[10] += 1;
      else if (e.rating >= 8) buckets[8] += 1;
      else if (e.rating >= 6) buckets[6] += 1;
      else if (e.rating >= 4) buckets[4] += 1;
      else buckets[2] += 1;
    }
    return { buckets, total };
  }, [entries]);

  const genreBreakdown = useMemo(() => {
    const map = {};
    let total = 0;
    for (const e of entries) {
      const gs = (e.media?.genres || []).slice(0, 3);
      for (const g of gs) {
        map[g] = (map[g] || 0) + 1;
        total += 1;
      }
    }
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, count]) => ({
        name,
        count,
        pct: total ? Math.round((count / total) * 100) : 0,
      }));
  }, [entries]);

  // Hall of fame lists every rated title — hearting one must not drop it from here.
  const topRatedList = useMemo(
    () =>
      [...entries]
        .filter((e) => e.rating)
        .sort(
          (a, b) =>
            b.rating - a.rating || (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0),
        )
        .slice(0, 5),
    [entries],
  );

  // Remember the expanded window per profile (tab session only).
  useEffect(() => {
    vaultWindows.set(username, showCount);
  }, [username, showCount]);

  // New filter/sort/search → start the window over at 30. Skipped on first
  // render so the restored window from a previous visit survives.
  const firstFilterRun = useRef(true);
  useEffect(() => {
    if (firstFilterRun.current) {
      firstFilterRun.current = false;
      return;
    }
    setShowCount(VAULT_PAGE);
  }, [tab, statusFilter, favOnly, q, sort]);

  /* ------------------------- recommendations ------------------------- */
  useEffect(() => {
    if (!isOwn || !user) {
      setRecs(null);
      return undefined;
    }
    const controller = new AbortController();
    libraryApi
      .recommendations(controller.signal)
      .then((res) => setRecs(res))
      .catch(() => {});
    return () => controller.abort();
  }, [isOwn, user, entries.length]);

  /* ------------------------------ render ------------------------------ */
  if (loading && !profileUser) {
    return (
      <div className="page container">
        <div className="profile-head">
          <div className="profile-banner" />
          <div className="profile-info">
            <div
              className="skeleton"
              style={{ width: 112, height: 112, borderRadius: "50%" }}
            />
            <div className="stack gap-8 grow">
              <div className="skeleton" style={{ width: 220, height: 24 }} />
              <div className="skeleton" style={{ width: 300, height: 16 }} />
            </div>
          </div>
        </div>
        <div className="stats-grid">
          {[0, 1, 2, 3].map((i) => (
            <div className="skeleton" key={i} style={{ height: 104 }} />
          ))}
        </div>
        <div className="section">
          <RailSkeleton count={6} />
        </div>
      </div>
    );
  }

  if (error && !profileUser) {
    return (
      <div className="page container">
        <div className="empty" style={{ marginTop: 60 }}>
          <div className="empty-icon">👤</div>
          <h3>@{username} isn't here</h3>
          <p>
            {error === "User not found"
              ? "We couldn't find an Elvi profile with that username."
              : error}
          </p>
          <Link to="/" className="btn btn-primary">
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  if (!profileUser) return null;

  const bannerPoster =
    entries.find((e) => e.media?.backdrop || e.media?.poster)?.media
      ?.backdrop ||
    entries[0]?.media?.poster ||
    "";
  const displayName = profileUser.displayName || profileUser.username;
  const maxTimeline = Math.max(1, ...timeline.map((t) => t.count));
  const empty = entries.length === 0;
  const hasFilters = tab !== "all" || statusFilter !== "all" || favOnly || q;

  const resetFilters = () => {
    setTab("all");
    setStatusFilter("all");
    setFavOnly(false);
    setQ("");
  };

  return (
    <div className="page">
      {/* ══════════════════ profile header on the shared sky ══════════════════ */}
      <section
        className="sky profile-sky"
        aria-label={`${displayName} profile header`}
      >
        <div className="sky-canvas" aria-hidden="true">
          <div className="sky-stars">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => (
              <span
                key={i}
                style={{
                  left: `${(i * 27.3 + 5) % 100}%`,
                  top: `${(i * 15.1 + 6) % 60}%`,
                  width: i % 4 === 0 ? 2.4 : 1.5,
                  height: i % 4 === 0 ? 2.4 : 1.5,
                  animationDuration: `${2.9 + (i % 5) * 0.75}s`,
                  animationDelay: `${(i % 6) * 0.47}s`,
                }}
              />
            ))}
          </div>
          <span className="cloud cloud-1" />
          <span className="cloud cloud-4" />
          <div className="sky-horizon" />
        </div>

        <div className="container profile-sky-inner">
          <Avatar
            avatar={profileUser.avatar}
            size="xl"
            className="profile-avatar"
            alt={profileUser.username}
          />
          <div className="profile-sky-main">
            <div className="phero-eyebrow">
              <Icon name="user" size={12} />{" "}
              {isOwn ? "Your profile" : "Profile"}
            </div>
            <h1 className="profile-name">
              {displayName}
              {isOwn && <span className="badge profile-you">You</span>}
            </h1>
            <div className="profile-handle">
              @{profileUser.username} · joined{" "}
              {formatDate(profileUser.createdAt)}
              {profileUser.isPublic === false && isOwn && (
                <span>
                  {" "}
                  · <Icon
                    name="lock"
                    size={11}
                    style={{ verticalAlign: -1 }}
                  />{" "}
                  private
                </span>
              )}
            </div>
            {profileUser.bio && (
              <p className="profile-bio">{profileUser.bio}</p>
            )}
            {profileUser.favoriteGenres?.length > 0 && (
              <div className="chips-row" style={{ marginTop: 10 }}>
                {profileUser.favoriteGenres.map((g) => (
                  <span key={g} className="genre-tag">
                    {g}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="profile-sky-actions">
            {isOwn ? (
              <>
                <Link to="/search" className="btn btn-primary">
                  <Icon name="add" size={15} /> Add titles
                </Link>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={copyProfileLink}
                >
                  <Icon name="share" size={14} /> Share
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setEditing(true)}
                >
                  <Icon name="edit" size={14} /> Edit profile
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={copyProfileLink}
              >
                <Icon name="share" size={14} /> Share profile
              </button>
            )}
          </div>
        </div>

        <div className="sky-mist" aria-hidden="true" />
        <span className="sky-noise" aria-hidden="true" />
        <span className="sky-beam" aria-hidden="true" />
      </section>

      <div className="container profile-body">
        {/* ══════════════════ stat strip ══════════════════ */}
        {/* ══════════════════ stat strip ══════════════════ */}
        <div className="stats-grid">
          <StatCard
            icon="bookmark"
            label="Titles"
            value={entries.length}
            sub={`${plural(typeCounts.movie, "movie")} · ${plural(typeCounts.tv, "show")} · ${plural(typeCounts.anime, "anime")}`}
          />
          <StatCard
            icon="star"
            label="Average rating"
            value={avgRating ?? "—"}
            sub={
              avgRating
                ? "across everything rated"
                : isOwn
                  ? "rate a title to see this"
                  : `${displayName} hasn't rated anything yet`
            }
          />
          <StatCard
            icon="flame"
            label="Episodes watched"
            value={episodesWatched}
            sub="across series & anime"
          />
          <StatCard
            icon="heart"
            label="Favourites"
            value={favCount}
            sub={
              isOwn
                ? "titles you loved most"
                : `titles ${displayName} loved most`
            }
          />
        </div>

        {empty ? (
          /* ══════════════════ empty state ══════════════════ */
          <div className="empty" style={{ marginTop: 28 }}>
            <div className="empty-icon">
              <Icon name="bookmark" size={22} />
            </div>
            <h3>
              {isOwn ? "Your profile is a blank canvas" : "Nothing here yet"}
            </h3>
            <p>
              {isOwn
                ? "Add a movie, show or anime you love and your profile starts telling your story — ratings, genres, timelines, favourites."
                : `${displayName} hasn't added anything to their vault yet.`}
            </p>
            {isOwn && (
              <div
                className="row gap-10 wrap"
                style={{ justifyContent: "center" }}
              >
                <Link to="/search" className="btn btn-primary">
                  <Icon name="search" size={15} /> Find your first title
                </Link>
                <Link to="/explore" className="btn btn-ghost">
                  <Icon name="sparkles" size={15} /> Explore trending
                </Link>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* ══════════════════ continue watching — your own profile only, never on a shared link ══════════════════ */}
            {isOwn && currentlyWatching.length > 0 && (
              <Section
                title="Continue watching"
                sub="In progress — pick up where you left off"
                icon="screen"
              >
                <div className="watching-grid">
                  {currentlyWatching.map((entry) => (
                    <WatchingCard key={entry._id} entry={entry} />
                  ))}
                </div>
              </Section>
            )}

            {/* ══════════════════ favourites (own section, never replaces Top rated) ══════════════════ */}
            {favorites.length > 0 && (
              <Section
                title="Favourites"
                sub={
                  isOwn
                    ? "The titles closest to your heart"
                    : `The titles closest to ${displayName}’s heart`
                }
                icon="heart"
              >
                <div className="featured-grid">
                  {favorites.slice(0, 4).map((entry) => (
                    <FeatureCard
                      key={entry._id}
                      entry={entry}
                      onFav={isOwn ? toggleFav : undefined}
                    />
                  ))}
                </div>
              </Section>
            )}

            {/* ══════════════════ top rated — its own rail, rated titles only ══════════════════ */}
            {topRated.length > 0 && (
              <Section
                title="Top rated"
                sub={
                  isOwn
                    ? "Your highest scores so far"
                    : `${displayName}'s highest scores so far`
                }
                icon="star"
              >
                <div className="featured-grid">
                  {topRated.map((entry) => (
                    <FeatureCard
                      key={entry._id}
                      entry={entry}
                      onFav={isOwn ? toggleFav : undefined}
                    />
                  ))}
                </div>
              </Section>
            )}

            {/* ══════════════════ recently watched + insights ══════════════════ */}
            <div className="profile-two-col">
              <Section
                title="Recently watched"
                sub={
                  isOwn
                    ? "Newest completed titles in your vault"
                    : `Newest completed titles in ${displayName}'s vault`
                }
                icon="clock"
                className="flush-top"
                right={
                  isOwn ? (
                    <Link to="#vault" className="btn btn-ghost btn-sm">
                      All titles
                    </Link>
                  ) : null
                }
              >
                {recentlyWatched.length === 0 ? (
                  <div className="mini-empty">
                    <div className="mini-empty-icon">🎬</div>
                    <div>
                      <b>Nothing completed yet</b>
                      <p>
                        Mark a title as “Completed” and it will show up here.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="recent-list">
                    {recentlyWatched.map((entry) => (
                      <RecentRow key={entry._id} entry={entry} />
                    ))}
                  </div>
                )}
              </Section>

              <div className="stack gap-16" style={{ marginTop: 44 }}>
                <div className="panel">
                  <div className="panel-title">
                    <Icon name="chart-histogram" size={14} /> Taste profile
                  </div>
                  <div className="type-bars">
                    {[
                      {
                        key: "movie",
                        label: "Movies",
                        icon: "film",
                        count: typeCounts.movie,
                      },
                      {
                        key: "tv",
                        label: "TV Shows",
                        icon: "screen",
                        count: typeCounts.tv,
                      },
                      {
                        key: "anime",
                        label: "Anime",
                        icon: "flame",
                        count: typeCounts.anime,
                      },
                    ].map(({ key, label, icon, count }) => {
                      const pct = entries.length
                        ? Math.round((count / entries.length) * 100)
                        : 0;
                      return (
                        <div className="type-bar-row" key={key}>
                          <div className="top">
                            <span className="row gap-6">
                              <Icon name={icon} size={13} /> {label}
                            </span>
                            <span className="muted">
                              {count} · {pct}%
                            </span>
                          </div>
                          <div className="type-bar-track">
                            <div
                              className={`type-bar-fill fill-${key}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="panel-title" style={{ marginTop: 22 }}>
                    <Icon name="star" size={14} /> Rating distribution
                  </div>
                  <div className="rating-hist">
                    {[
                      { label: "10", key: 10 },
                      { label: "8–9", key: 8 },
                      { label: "6–7", key: 6 },
                      { label: "4–5", key: 4 },
                      { label: "1–3", key: 2 },
                    ].map(({ label, key }) => {
                      const count = ratingHistogram.buckets[key] || 0;
                      const pct = ratingHistogram.total
                        ? Math.round((count / ratingHistogram.total) * 100)
                        : 0;
                      return (
                        <div className="rating-hist-row" key={key}>
                          <span className="rating-hist-label">{label}</span>
                          <div className="rating-hist-track">
                            <div
                              className="rating-hist-fill"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="rating-hist-count">{count}</span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="panel-title" style={{ marginTop: 22 }}>
                    <Icon name="clock" size={14} /> Added in the last 6 months
                  </div>
                  <div className="timeline">
                    {timeline.map((t) => (
                      <div
                        className="timeline-col"
                        key={t.month}
                        title={`${t.count} added in ${t.month}`}
                      >
                        <div
                          className={`timeline-bar ${t.count === 0 ? "empty-bar" : ""}`}
                          style={{
                            height: `${Math.max(6, (t.count / maxTimeline) * 100)}%`,
                          }}
                        >
                          {t.count > 0 && <span>{t.count}</span>}
                        </div>
                        <span className="timeline-label">
                          {monthLabel(t.month)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {genreBreakdown.length > 0 && (
                  <div className="panel">
                    <div className="panel-title">
                      <Icon name="arrow-trend-up" size={14} />{" "}
                      {isOwn
                        ? "Genres you gravitate to"
                        : `Genres ${displayName} gravitates to`}
                    </div>
                    <div className="genre-breakdown">
                      {genreBreakdown.map((g) => (
                        <div className="gb-row" key={g.name}>
                          <span className="gb-name">{g.name}</span>
                          <div className="gb-track">
                            <div
                              className="gb-fill"
                              style={{ width: `${Math.max(6, g.pct)}%` }}
                            />
                          </div>
                          <span className="gb-count">{g.count}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ══════════════════ the vault ══════════════════ */}
            <section className="section" id="vault">
              <div className="section-head">
                <div>
                  <h2 className="section-title">
                    {isOwn
                      ? "Everything you’ve watched"
                      : `Everything ${displayName} has watched`}
                  </h2>
                  <div className="section-sub">
                    {filtered.length === entries.length
                      ? `${plural(entries.length, "title")} in the vault`
                      : `${filtered.length} of ${plural(entries.length, "title")}`}
                  </div>
                </div>
                {isOwn && (
                  <Link to="/search" className="btn btn-ghost btn-sm">
                    <Icon name="add" size={14} /> Add more
                  </Link>
                )}
              </div>

              {/* toolbar */}
              <div className="toolbar">
                <div
                  className="tabs"
                  role="tablist"
                  aria-label="Filter by type"
                >
                  {TYPE_TABS.map(({ id, label, icon }) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={tab === id}
                      className={`tab ${tab === id ? "active" : ""}`}
                      onClick={() => setTab(id)}
                    >
                      <Icon name={icon} size={13} /> {label}
                      <span className="tab-count">{typeCounts[id] || 0}</span>
                    </button>
                  ))}
                </div>
                <div className="grow" />
                <label className="search-mini">
                  <Icon name="search" size={14} />
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={
                      isOwn
                        ? "Filter your vault…"
                        : `Filter ${displayName}'s vault…`
                    }
                    aria-label="Filter the vault"
                  />
                  {q && (
                    <button
                      type="button"
                      className="search-clear"
                      style={{ width: 22, height: 22 }}
                      onClick={() => setQ("")}
                      aria-label="Clear filter"
                    >
                      <Icon name="cross-small" size={11} />
                    </button>
                  )}
                </label>
                <select
                  className="input"
                  style={{
                    width: "auto",
                    height: 38,
                    padding: "0 36px 0 13px",
                    fontSize: 13.5,
                    borderRadius: 10,
                  }}
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  aria-label="Sort vault"
                >
                  {SORTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={`chip ${favOnly ? "active" : ""}`}
                  onClick={() => setFavOnly((v) => !v)}
                  aria-pressed={favOnly}
                >
                  <Icon name="heart" size={12} solid={favOnly} /> Favourites
                </button>
              </div>

              {/* status chips */}
              <div className="chips-row" style={{ marginBottom: 20 }}>
                <button
                  type="button"
                  className={`chip ${statusFilter === "all" ? "active" : ""}`}
                  onClick={() => setStatusFilter("all")}
                >
                  All statuses{" "}
                  <span style={{ opacity: 0.65 }}>{statusCounts.all || 0}</span>
                </button>
                {STATUS_ORDER.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={`chip ${statusFilter === key ? "active" : ""}`}
                    onClick={() =>
                      setStatusFilter(statusFilter === key ? "all" : key)
                    }
                  >
                    {STATUS_META[key].label}{" "}
                    <span style={{ opacity: 0.65 }}>
                      {statusCounts[key] || 0}
                    </span>
                  </button>
                ))}
              </div>

              {filtered.length === 0 ? (
                <div className="empty">
                  <div className="empty-icon">
                    <Icon name="search" size={20} />
                  </div>
                  <h3>No titles match these filters</h3>
                  <p>Try clearing the search or switching back to “All”.</p>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={resetFilters}
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                <div className="rail vault-grid">
                  {filtered.slice(0, showCount).map((entry, i) => (
                    <MediaCard
                      key={entry._id}
                      item={{
                        id: entry.externalId,
                        mediaType: entry.mediaType,
                        title: entry.media.title,
                        year: entry.media.year,
                        poster: entry.media.poster,
                        score: entry.media.score,
                        runtime: entry.media.runtime,
                        episodes: entry.media.episodes,
                      }}
                      entry={{ ...entry, totalEpisodes: entry.media.episodes }}
                      index={i}
                      inLibrary
                      onToggleFav={isOwn ? toggleFav : undefined}
                      onRemove={isOwn ? remove : undefined}
                    />
                  ))}
                </div>
              )}

              {filtered.length > showCount && (
                <div className="show-more-wrap">
                  <button
                    type="button"
                    className="show-more"
                    onClick={() => setShowCount((n) => n + VAULT_PAGE)}
                  >
                    <Icon name="angle-small-down" size={15} /> Show{" "}
                    {Math.min(VAULT_PAGE, filtered.length - showCount)} more
                    <span className="show-more-count">
                      ({showCount} of {filtered.length})
                    </span>
                  </button>
                </div>
              )}
            </section>

            {/* ══════════════════ recommendations, tied to this vault ══════════════════ */}
            {isOwn && recs?.items?.length > 0 && (
              <section className="section profile-recs">
                <div className="section-head">
                  <div>
                    <h2 className="section-title">
                      <Icon name="sparkles" size={18} color="var(--accent)" />{" "}
                      {recs.because || "Because you watched…"}
                    </h2>
                    <div className="section-sub">
                      Picked from your taste profile
                      {recs.genres?.length
                        ? ` · ${recs.genres.slice(0, 3).join(", ")}`
                        : ""}{" "}
                      — titles you haven’t added yet.
                    </div>
                  </div>
                  <Link to="/explore" className="btn btn-ghost btn-sm">
                    Explore more <Icon name="arrow-small-right" size={13} />
                  </Link>
                </div>
                <div className="rail">
                  {recs.items.map((item, i) => (
                    <MediaCard key={item.id} item={item} index={i} />
                  ))}
                </div>
              </section>
            )}

            {/* ══════════════════ top rated + activity ══════════════════ */}
            <div className="profile-two-col">
              <Section
                title={
                  isOwn ? "Your hall of fame" : `${displayName}’s hall of fame`
                }
                sub="Highest rated titles in this vault"
                icon="star"
                className="flush-top"
              >
                {topRatedList.length === 0 ? (
                  <div className="mini-empty">
                    <div className="mini-empty-icon">⭐</div>
                    <div>
                      <b>No ratings yet</b>
                      <p>Rate a title out of 10 to build this list.</p>
                    </div>
                  </div>
                ) : (
                  <div className="toplist">
                    {topRatedList.map((entry, i) => (
                      <TopRatedRow key={entry._id} entry={entry} rank={i + 1} />
                    ))}
                  </div>
                )}
              </Section>

              <Section
                title="Recent activity"
                sub="A live trace of this vault"
                icon="pulse"
                className="flush-top"
              >
                {profileFeed.length === 0 ? (
                  <div className="mini-empty">
                    <div className="mini-empty-icon">📡</div>
                    <div>
                      <b>Quiet in here</b>
                      <p>Activity from this vault will appear here.</p>
                    </div>
                  </div>
                ) : (
                  <div className="activity-list">
                    {profileFeed.slice(0, 8).map((item) => {
                      const mine =
                        isOwn && item.user?.username === profileUser.username;
                      return (
                        <div className="activity-item" key={item.id}>
                          {item.poster ? (
                            <Link
                              to={`/title/${encodeURIComponent(item.externalId || "")}`}
                              className="activity-thumb"
                            >
                              <img
                                src={item.poster}
                                alt=""
                                loading="lazy"
                                onError={fallbackImage}
                              />
                            </Link>
                          ) : (
                            <span className="activity-dot">
                              <Icon name="sparkles" size={13} />
                            </span>
                          )}
                          <span style={{ minWidth: 0 }}>
                            <b>
                              {mine
                                ? "You"
                                : item.user?.displayName || item.user?.username}
                            </b>{" "}
                            {item.type === "completed"
                              ? `finished ${item.title}`
                              : item.type === "rated"
                                ? `rated ${item.title} ${item.meta?.rating || ""}/10`
                                : item.type === "favorited"
                                  ? `favourited ${item.title}`
                                  : item.type === "profile_joined"
                                    ? "joined Elvi"
                                    : `added ${item.title}`}
                          </span>
                          <time>{timeAgo(item.createdAt)}</time>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Section>
            </div>
          </>
        )}
      </div>

      {editing && (
        <EditModal
          user={profileUser}
          onClose={() => {
            setEditing(false);
            if (new URLSearchParams(location.search).get("edit"))
              navigate(`/u/${username}`, { replace: true });
          }}
          onSaved={(updated) => {
            setUser(updated);
            setData((d) => (d ? { ...d, user: updated } : d));
            setEditing(false);
            if (new URLSearchParams(location.search).get("edit"))
              navigate(`/u/${username}`, { replace: true });
          }}
        />
      )}
    </div>
  );
}

/* ══════════════════════════════ pieces ══════════════════════════════ */

// neutral placeholder so a failed image request never shows a broken icon
const POSTER_FALLBACK =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300"><rect width="200" height="300" fill="#eef0f4"/><g fill="none" stroke="#c3c8d2" stroke-width="5" stroke-linejoin="round"><rect x="62" y="118" width="76" height="52" rx="8"/><path d="M62 132h76M62 156h76M78 118v-8h44v8"/></g><circle cx="100" cy="210" r="7" fill="#c3c8d2"/></svg>`,
  );

const fallbackImage = (e) => {
  const img = e.currentTarget;
  if (img.dataset.fb) return;
  img.dataset.fb = "1";
  img.src = POSTER_FALLBACK;
};

function Section({ title, sub, icon, right, children, className = "" }) {
  return (
    <section className={`section ${className}`}>
      <div className="section-head">
        <div>
          <h2 className="section-title">
            {icon && <Icon name={icon} size={17} color="var(--muted)" />}
            {title}
          </h2>
          {sub && <div className="section-sub">{sub}</div>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

function StatCard({ icon, label, value, sub }) {
  return (
    <div className="stat-card">
      <div className="stat-label">
        <Icon name={icon} size={13} /> {label}
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-sub">{sub}</div>
    </div>
  );
}

/** Big card for currently-watching items with episode progress. */
function WatchingCard({ entry }) {
  const total = entry.media?.episodes || 0;
  const pct =
    total > 0
      ? Math.min(100, Math.round(((entry.progress || 0) / total) * 100))
      : 0;
  return (
    <article className="watching-card">
      <Link
        to={`/title/${encodeURIComponent(entry.externalId)}?type=${entry.mediaType}`}
        className="watching-poster"
      >
        {entry.media.poster ? (
          <img
            src={entry.media.poster}
            alt={entry.media.title}
            loading="lazy"
            onError={fallbackImage}
          />
        ) : (
          <span className="fallback">🎬</span>
        )}
      </Link>
      <div className="watching-body">
        <div className="row gap-6 wrap">
          <span className={`badge badge-${entry.mediaType}`}>
            {typeBadge(entry.mediaType)}
          </span>
          {entry.media.year && (
            <span className="faint" style={{ fontSize: 12.5 }}>
              {entry.media.year}
            </span>
          )}
        </div>
        <Link
          to={`/title/${encodeURIComponent(entry.externalId)}?type=${entry.mediaType}`}
        >
          <h3 className="watching-title">{entry.media.title}</h3>
        </Link>
        <div className="watching-progress">
          <div className="watching-progress-top">
            <span>
              Episode <b>{entry.progress || 0}</b>
              {total > 0 ? ` of ${total}` : ""}
            </span>
            {total > 0 && <span className="faint">{pct}%</span>}
          </div>
          <div className="watching-track">
            <div
              className="watching-fill"
              style={{ width: `${total > 0 ? Math.max(4, pct) : 4}%` }}
            />
          </div>
        </div>
        <div className="watching-foot">
          <span
            className="status-pill"
            style={{
              background: `${STATUS_META.watching.color}14`,
              color: STATUS_META.watching.color,
              border: `1px solid ${STATUS_META.watching.color}33`,
            }}
          >
            {STATUS_META.watching.icon} Watching
          </span>
          {entry.rating ? (
            <span
              className="rating-badge"
              style={{ color: ratingColor(entry.rating) }}
            >
              <Icon name="star" size={12} solid /> {entry.rating}/10
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}

/** Large featured/favourite card. */
function FeatureCard({ entry, onFav }) {
  return (
    <article className="feature-card">
      <Link
        to={`/title/${encodeURIComponent(entry.externalId)}?type=${entry.mediaType}`}
        className="feature-poster"
      >
        {entry.media.poster ? (
          <img
            src={entry.media.poster}
            alt={entry.media.title}
            loading="lazy"
            onError={fallbackImage}
          />
        ) : (
          <span className="fallback">🎬</span>
        )}
        <span className="feature-shade" />
        {onFav && (
          <button
            type="button"
            className={`feature-fav ${entry.favorite ? "fav-on" : ""}`}
            title={
              entry.favorite ? "Remove from favourites" : "Add to favourites"
            }
            aria-label={
              entry.favorite ? "Remove from favourites" : "Add to favourites"
            }
            aria-pressed={Boolean(entry.favorite)}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onFav(entry);
            }}
          >
            <Icon name="heart" size={15} solid={Boolean(entry.favorite)} />
          </button>
        )}
      </Link>
      <div className="feature-body">
        <div className="row gap-6 wrap">
          <span className={`badge badge-${entry.mediaType}`}>
            {typeBadge(entry.mediaType)}
          </span>
          {entry.rating ? (
            <span
              className="rating-badge"
              style={{ color: ratingColor(entry.rating) }}
            >
              <Icon name="star" size={12} solid /> {entry.rating}/10
            </span>
          ) : null}
        </div>
        <Link
          to={`/title/${encodeURIComponent(entry.externalId)}?type=${entry.mediaType}`}
        >
          <h3 className="feature-title">{entry.media.title}</h3>
        </Link>
        <div className="faint" style={{ fontSize: 12.5 }}>
          {[entry.media.year, (entry.media.genres || [])[0]]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </div>
    </article>
  );
}

/** Compact row for a recently completed title. */
function RecentRow({ entry }) {
  return (
    <Link
      to={`/title/${encodeURIComponent(entry.externalId)}?type=${entry.mediaType}`}
      className="recent-row"
    >
      <span className="recent-poster">
        {entry.media.poster ? (
          <img
            src={entry.media.poster}
            alt=""
            loading="lazy"
            onError={fallbackImage}
          />
        ) : (
          "🎬"
        )}
      </span>
      <span className="recent-main">
        <span className="recent-title">{entry.media.title}</span>
        <span className="recent-sub">
          {[entry.media.year, typeBadge(entry.mediaType)]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      {entry.rating ? (
        <span
          className="rating-badge"
          style={{ color: ratingColor(entry.rating) }}
        >
          <Icon name="star" size={12} solid /> {entry.rating}
        </span>
      ) : (
        <span className="faint" style={{ fontSize: 12 }}>
          unrated
        </span>
      )}
    </Link>
  );
}

/** Numbered hall-of-fame row. */
function TopRatedRow({ entry, rank }) {
  return (
    <Link
      to={`/title/${encodeURIComponent(entry.externalId)}?type=${entry.mediaType}`}
      className="toplist-row"
    >
      <span className="toplist-rank">{rank}</span>
      <span className="toplist-poster">
        {entry.media.poster ? (
          <img
            src={entry.media.poster}
            alt=""
            loading="lazy"
            onError={fallbackImage}
          />
        ) : (
          "🎬"
        )}
      </span>
      <span className="toplist-main">
        <span className="toplist-title">{entry.media.title}</span>
        <span className="toplist-sub">
          {entry.favorite ? "♥ " : ""}
          {[entry.media.year, (entry.media.genres || [])[0]]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      <span className="toplist-rating">
        <Icon name="star" size={12} solid /> {entry.rating}
        <small>/10</small>
      </span>
    </Link>
  );
}

/* ══════════════════════════════ edit profile modal ══════════════════════════════ */

function EditModal({ user, onClose, onSaved }) {
  const toast = useToast();
  const [displayName, setDisplayName] = useState(user.displayName || "");
  const [bio, setBio] = useState(user.bio || "");
  const [avatar, setAvatar] = useState(user.avatar || "");
  const [genres, setGenres] = useState(user.favoriteGenres || []);
  const [isPublic, setIsPublic] = useState(user.isPublic !== false);
  // 23 default profile pictures shipped in client/public/avatars.
  const DEFAULT_AVATARS = Array.from(
    { length: 23 },
    (_, i) => `/avatars/avatar-${String(i + 1).padStart(2, "0")}.png`,
  );
  const [avatars, setAvatars] = useState(DEFAULT_AVATARS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const { updateProfile } = useAuth();
  const GENRES = [
    "Action",
    "Adventure",
    "Animation",
    "Comedy",
    "Crime",
    "Drama",
    "Fantasy",
    "Horror",
    "Mystery",
    "Romance",
    "Sci-Fi",
    "Thriller",
    "Slice of Life",
  ];

  useEffect(() => {
    authApi
      .avatars()
      .then((res) => res.avatars?.length && setAvatars(res.avatars))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const toggleGenre = (g) => {
    setGenres((list) =>
      list.includes(g)
        ? list.filter((x) => x !== g)
        : list.length >= 8
          ? list
          : [...list, g],
    );
  };

  const save = async () => {
    if (displayName.length > 40) {
      setError("Display name must be 40 characters or fewer");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const updated = await updateProfile({
        displayName,
        bio,
        avatar,
        favoriteGenres: genres,
        isPublic,
      });
      toast.success("Profile updated");
      onSaved(updated);
    } catch (err) {
      setError(err.message || "Could not save profile");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit profile"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 120,
        background: "rgba(20, 22, 26, 0.4)",
        backdropFilter: "blur(4px)",
        display: "grid",
        placeItems: "center",
        padding: 20,
        animation: "fadeIn 0.2s ease",
      }}
    >
      <div
        className="panel"
        style={{
          width: "100%",
          maxWidth: 560,
          maxHeight: "88vh",
          overflowY: "auto",
          background: "var(--surface)",
          boxShadow: "var(--shadow-lg)",
          padding: 26,
          animation: "popIn 0.22s ease",
        }}
      >
        <div
          className="row"
          style={{ justifyContent: "space-between", marginBottom: 18 }}
        >
          <h2
            style={{
              fontSize: 19,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Avatar avatar={avatar} size="md" alt="Selected picture" /> Edit
            profile
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <Icon name="cross-small" size={16} />
          </button>
        </div>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}

        <div className="field">
          <label htmlFor="dn">Display name</label>
          <input
            id="dn"
            className="input"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={40}
            placeholder="How should we call you?"
          />
        </div>

        <div className="field">
          <label htmlFor="bio">
            Bio <span className="faint">({bio.length}/280)</span>
          </label>
          <textarea
            id="bio"
            className="input"
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={280}
            placeholder="Tell people what you're into…"
          />
        </div>

        <div className="field">
          <label>Profile picture</label>
          <div className="avatar-grid">
            {avatars.map((a, i) => (
              <button
                key={a}
                type="button"
                className={`avatar-choice ${avatar === a ? "active" : ""}`}
                onClick={() => setAvatar(a)}
                aria-label={`Profile picture ${i + 1}`}
                aria-pressed={avatar === a}
                title={`Picture ${i + 1}`}
              >
                {/^(https?:)?\/\/|^\//.test(a) ? (
                  <img src={a} alt="" loading="lazy" />
                ) : (
                  <span
                    style={{
                      fontSize: 20,
                      display: "grid",
                      placeItems: "center",
                      width: "100%",
                      height: "100%",
                    }}
                  >
                    {a}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="faint" style={{ fontSize: 12, marginTop: 7 }}>
            Pick any of the {avatars.length} default pictures — saved to your
            profile.
          </div>
        </div>

        <div className="field">
          <label>Favourite genres ({genres.length}/8)</label>
          <div className="chips-row">
            {GENRES.map((g) => (
              <button
                key={g}
                type="button"
                className={`chip ${genres.includes(g) ? "active" : ""}`}
                onClick={() => toggleGenre(g)}
                aria-pressed={genres.includes(g)}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <label
          className="row gap-10"
          style={{
            cursor: "pointer",
            marginBottom: 20,
            fontSize: 13.5,
            fontWeight: 500,
          }}
        >
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
            style={{ accentColor: "var(--ink)", width: 16, height: 16 }}
          />
          {isPublic
            ? "Public profile — anyone with the link can see your vault"
            : "Private profile — only you can see your vault"}
        </label>

        <div className="row gap-10 wrap">
          <span className="grow" />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={save}
            disabled={busy}
          >
            {busy ? (
              <span className="spinner" />
            ) : (
              <Icon name="check" size={15} />
            )}{" "}
            {busy ? "Saving…" : "Save profile"}
          </button>
        </div>
      </div>
    </div>
  );
}
