import { useCallback, useEffect, useMemo, useState } from "react";
import Icon from "../components/Icon.jsx";
import { useNavigate, useSearchParams } from "react-router-dom";
import { catalogApi, libraryApi } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import MediaCard, { RailSkeleton } from "../components/MediaCard.jsx";
import PageHero from "../components/PageHero.jsx";

const TYPES = [
  { id: "all", label: "Everything", icon: "sparkles" },
  { id: "movie", label: "Movies", icon: "film" },
  { id: "tv", label: "TV Shows", icon: "screen" },
  { id: "anime", label: "Anime", icon: "flame" },
];

const GENRES = [
  "Action",
  "Adventure",
  "Animation",
  "Comedy",
  "Crime",
  "Documentary",
  "Drama",
  "Family",
  "Fantasy",
  "Horror",
  "Mystery",
  "Romance",
  "Sci-Fi",
  "Thriller",
  "War",
  "Western",
];

// Remember what each filter combination had loaded (page 1, 2, 3 …) for this
// browser session, so opening a title and coming back keeps every "Show more"
// page instead of starting again at 18.
const exploreCache = new Map();
const cacheKey = (type, genre) => `${type}|${genre}`;

export default function Explore() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const type = TYPES.some((t) => t.id === params.get("type"))
    ? params.get("type")
    : "all";
  const genre = params.get("genre") || "";

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [libIds, setLibIds] = useState(new Set());
  const [adding, setAdding] = useState(null);
  // paging: page 1 on mount, then "Show more" pulls page 2, 3, … per rail
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState({});
  const [moreBusy, setMoreBusy] = useState(null);

  useEffect(() => {
    const cached = exploreCache.get(cacheKey(type, genre));
    if (cached) {
      // Back from a title page: restore exactly the pages we had open.
      setData(cached.data);
      setHasMore(cached.hasMore || {});
      setPage(cached.page || 1);
      setLoading(false);
      setError("");
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);
    setError("");
    setPage(1);
    setData(null);
    catalogApi
      .discover({ type, genre, page: 1 }, controller.signal)
      .then((res) => {
        setData(res);
        setHasMore(res.hasMore || {});
        exploreCache.set(cacheKey(type, genre), {
          data: res,
          page: 1,
          hasMore: res.hasMore || {},
        });
      })
      .catch((err) => {
        if (err.name !== "AbortError")
          setError(err.message || "Could not load the catalog");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [type, genre]);

  /** Append the next page of one rail (18 more titles). */
  const loadMoreRail = useCallback(
    async (railKey) => {
      if (moreBusy) return;
      setMoreBusy(railKey);
      const nextPage = page + 1;
      try {
        const res = await catalogApi.discover({ type, genre, page: nextPage });
        setData((prev) => {
          if (!prev) return prev;
          const merge = (key) => {
            const seen = new Set((prev[key] || []).map((it) => it.id));
            return [
              ...(prev[key] || []),
              ...(res[key] || []).filter((it) => !seen.has(it.id)),
            ];
          };
          const next = {
            ...prev,
            movies: merge("movies"),
            shows: merge("shows"),
            anime: merge("anime"),
            newMovies: merge("newMovies"),
            newShows: merge("newShows"),
          };
          exploreCache.set(cacheKey(type, genre), {
            data: next,
            page: nextPage,
            hasMore: res.hasMore || {},
          });
          return next;
        });
        setHasMore(res.hasMore || {});
        setPage(nextPage);
      } catch (err) {
        toast.error(err.message || "Could not load more titles");
      } finally {
        setMoreBusy(null);
      }
    },
    [moreBusy, page, type, genre, toast],
  );

  useEffect(() => {
    if (!user) {
      setLibIds(new Set());
      return undefined;
    }
    const controller = new AbortController();
    libraryApi
      .list({}, controller.signal)
      .then((res) => setLibIds(new Set(res.entries.map((e) => e.externalId))))
      .catch(() => {});
    return () => controller.abort();
  }, [user]);

  const setFilter = useCallback(
    (nextType, nextGenre) => {
      const sp = new URLSearchParams();
      if (nextType && nextType !== "all") sp.set("type", nextType);
      if (nextGenre) sp.set("genre", nextGenre);
      setParams(sp, { replace: true });
    },
    [setParams],
  );

  const quickAdd = useCallback(
    async (item, status = "completed") => {
      if (!user) {
        toast.info("Create a free account to save titles");
        navigate("/register");
        return;
      }
      setAdding(item.id);
      try {
        await libraryApi.add({ id: item.id, status });
        setLibIds((s) => new Set(s).add(item.id));
        toast.success(
          status === "completed"
            ? `“${item.title}” added — every episode marked watched`
            : `“${item.title}” added to Plan to watch`,
        );
      } catch (err) {
        if (err.status === 409) {
          setLibIds((s) => new Set(s).add(item.id));
          toast.info("Already in your vault");
        } else toast.error(err.message || "Could not add that title");
      } finally {
        setAdding(null);
      }
    },
    [user, navigate, toast],
  );

  const rails = useMemo(() => {
    if (!data) return [];
    return [
      {
        key: "movies",
        title: genre ? `${genre} Movies` : "Popular Movies",
        icon: "film",
        items: data.movies,
        accent: "var(--muted)",
      },
      {
        key: "shows",
        title: genre ? `${genre} Shows` : "Popular Shows",
        icon: "screen",
        items: data.shows,
        accent: "var(--cyan)",
      },
      {
        key: "anime",
        title: genre ? `${genre} Anime` : "Popular Anime",
        icon: "flame",
        items: data.anime,
        accent: "var(--muted)",
      },
      {
        key: "newMovies",
        title: `New Movies · ${new Date().getFullYear()}`,
        icon: "film",
        items: data.newMovies,
        accent: "var(--muted)",
      },
      {
        key: "newShows",
        title: `New Shows · ${new Date().getFullYear()}`,
        icon: "screen",
        items: data.newShows,
        accent: "var(--cyan)",
      },
    ].filter((r) => r.items?.length);
  }, [data, genre]);

  const genreList =
    type === "anime"
      ? [
          "Action",
          "Adventure",
          "Comedy",
          "Drama",
          "Fantasy",
          "Horror",
          "Mystery",
          "Romance",
          "Sci-Fi",
          "Slice of Life",
          "Sports",
          "Supernatural",
          "Thriller",
        ]
      : GENRES;

  return (
    <div className="page">
      <PageHero>
        <div className="phero-eyebrow">
          <Icon name="compass-alt" size={12} /> Discover
        </div>
        <h1>
          Explore the <span className="gradient-text">whole catalog</span>
        </h1>
        <p>
          Popular and brand-new movies, shows and anime — filtered by type and
          genre.
        </p>

        <div className="phero-chips">
          {TYPES.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              className={`chip ${type === id ? "active" : ""}`}
              onClick={() => setFilter(id, "")}
            >
              <Icon name={icon} size={14} /> {label}
            </button>
          ))}
        </div>

        <div className="phero-chips" style={{ marginTop: 8 }}>
          <button
            type="button"
            className={`chip ${!genre ? "active" : ""}`}
            onClick={() => setFilter(type, "")}
          >
            All genres
          </button>
          {genreList.map((g) => (
            <button
              key={g}
              type="button"
              className={`chip ${genre === g ? "active" : ""}`}
              onClick={() => setFilter(type, genre === g ? "" : g)}
            >
              {g}
            </button>
          ))}
        </div>
      </PageHero>

      <div className="container sky-body">
        {loading && (
          <>
            {[0, 1].map((i) => (
              <section className="section" key={i}>
                <div
                  className="skeleton"
                  style={{ width: 240, height: 28, marginBottom: 18 }}
                />
                <RailSkeleton count={8} />
              </section>
            ))}
          </>
        )}

        {error && !loading && (
          <div className="empty" style={{ marginTop: 30 }}>
            <div className="empty-icon">📡</div>
            <h3>Catalog unavailable</h3>
            <p>{error}</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.reload()}
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && rails.length === 0 && (
          <div className="empty" style={{ marginTop: 30 }}>
            <div className="empty-icon">
              <Icon name="compass-alt" size={24} />
            </div>
            <h3>Nothing to show for these filters</h3>
            <p>Try a different combination of type and genre.</p>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setFilter("all", "")}
            >
              Reset filters
            </button>
          </div>
        )}

        {!loading &&
          !error &&
          rails.map((rail) => (
            <section className="section" key={rail.key}>
              <div className="section-head">
                <div>
                  <h2 className="section-title">
                    <span className="dot" />
                    <Icon name={rail.icon} size={20} color={rail.accent} />
                    {rail.title}
                  </h2>
                  <div className="section-sub">
                    {rail.items.length} titles
                    {hasMore[rail.key] ? " · more below" : ""} · tap a poster
                    for details
                  </div>
                </div>
              </div>
              <div className="rail">
                {rail.items.map((item, i) => (
                  <MediaCard
                    key={`${rail.key}-${item.id}`}
                    item={item}
                    index={i}
                    inLibrary={libIds.has(item.id)}
                    onAdd={quickAdd}
                    busy={adding === item.id}
                  />
                ))}
              </div>

              {hasMore[rail.key] && (
                <div className="show-more-wrap rail-more">
                  <button
                    type="button"
                    className="show-more"
                    onClick={() => loadMoreRail(rail.key)}
                    disabled={Boolean(moreBusy)}
                  >
                    {moreBusy === rail.key ? (
                      <>
                        <span
                          className="spinner"
                          style={{ width: 14, height: 14 }}
                        />{" "}
                        Loading…
                      </>
                    ) : (
                      <>
                        <Icon name="add" size={15} /> Show more
                        <span className="show-more-count">
                          ({rail.items.length} so far)
                        </span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </section>
          ))}
      </div>
    </div>
  );
}
