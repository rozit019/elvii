import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Icon from "../components/Icon.jsx";
import { useNavigate, useSearchParams } from "react-router-dom";
import { catalogApi, libraryApi } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import SearchBar from "../components/SearchBar.jsx";
import MediaCard, { RailSkeleton } from "../components/MediaCard.jsx";
import PageHero from "../components/PageHero.jsx";
import { SUGGESTIONS } from "../lib/format.js";

const TYPES = [
  { id: "all", label: "Everything", icon: "sparkles" },
  { id: "movie", label: "Movies", icon: "film" },
  { id: "tv", label: "TV Shows", icon: "screen" },
  { id: "anime", label: "Anime", icon: "sparkles" },
];

const RECENT_KEY = "mv_recent_searches";

const readRecent = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(raw) ? raw.slice(0, 8) : [];
  } catch {
    return [];
  }
};

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const initialQ = params.get("q") || "";
  const initialType = params.get("type") || "all";
  const [query, setQuery] = useState(initialQ);
  const [type, setType] = useState(
    TYPES.some((t) => t.id === initialType) ? initialType : "all",
  );
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searchedFor, setSearchedFor] = useState(initialQ);
  const [recent, setRecent] = useState(readRecent);
  const [libIds, setLibIds] = useState(new Set());
  const [adding, setAdding] = useState(null);
  const debounceRef = useRef(null);
  const inputRef = useRef(null);

  // Sync URL → state (back/forward navigation).
  useEffect(() => {
    const q = params.get("q") || "";
    const t = params.get("type") || "all";
    setQuery(q);
    setType(TYPES.some((x) => x.id === t) ? t : "all");
    setSearchedFor(q);
  }, [params]);

  const runSearch = useCallback((q, t) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setResults([]);
      setSearchedFor("");
      setError("");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    setSearchedFor(trimmed);
    catalogApi
      .search(trimmed, t)
      .then((res) => {
        setResults(res.results || []);
      })
      .catch((err) => {
        setError(err.message || "Search failed — try again in a moment");
        setResults([]);
      })
      .finally(() => setLoading(false));
  }, []);

  // Debounced live search as the user types (once there are ≥2 characters).
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const q = query.trim();
    if (q.length < 2) {
      if (!q) {
        setResults([]);
        setSearchedFor("");
        setError("");
      }
      return undefined;
    }
    debounceRef.current = setTimeout(() => runSearch(q, type), 420);
    return () => clearTimeout(debounceRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, type]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const remember = useCallback((q) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    const next = [
      trimmed,
      ...readRecent().filter((x) => x.toLowerCase() !== trimmed.toLowerCase()),
    ].slice(0, 8);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    setRecent(next);
  }, []);

  const submit = useCallback(
    (value) => {
      const q = String(value || "").trim();
      if (!q) return;
      remember(q);
      setParams({ q, ...(type !== "all" ? { type } : {}) }, { replace: true });
      runSearch(q, type);
    },
    [remember, setParams, type, runSearch],
  );

  const changeType = useCallback(
    (t) => {
      setType(t);
      if (query.trim()) {
        setParams(
          { q: query.trim(), ...(t !== "all" ? { type: t } : {}) },
          { replace: true },
        );
        runSearch(query.trim(), t);
      }
    },
    [query, setParams, runSearch],
  );

  // Library awareness for quick-add buttons.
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
        } else {
          toast.error(err.message || "Could not add that title");
        }
      } finally {
        setAdding(null);
      }
    },
    [user, navigate, toast],
  );

  const counts = useMemo(() => {
    const c = { all: results.length, movie: 0, tv: 0, anime: 0 };
    for (const r of results) c[r.mediaType] = (c[r.mediaType] || 0) + 1;
    return c;
  }, [results]);

  const showEmpty = !loading && !error && searchedFor && results.length === 0;
  const showIdle = !loading && !error && !searchedFor;

  return (
    <div className="page">
      <PageHero>
        <div className="phero-eyebrow">
          <Icon name="search" size={12} /> Search
        </div>
        <h1>
          Find your next <span className="gradient-text">obsession</span>
        </h1>
        <p>
          Movies, TV shows and anime — all in one search. Type a title and hit
          enter.
        </p>
        <div className="phero-search">
          <SearchBar
            ref={inputRef}
            value={query}
            onChange={setQuery}
            onSubmit={submit}
          />
        </div>
        <div className="phero-chips" role="tablist" aria-label="Filter by type">
          {TYPES.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={type === id}
              className={`chip ${type === id ? "active" : ""}`}
              onClick={() => changeType(id)}
            >
              <Icon name={icon} size={14} /> {label}
            </button>
          ))}
        </div>
      </PageHero>

      <div className="container sky-body">
        {showIdle && (
          <>
            {recent.length > 0 && (
              <section className="section">
                <div className="section-head">
                  <h2 className="section-title" style={{ fontSize: 18 }}>
                    <Icon name="clock" size={18} color="var(--muted)" /> Recent
                    searches
                  </h2>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      localStorage.removeItem(RECENT_KEY);
                      setRecent([]);
                    }}
                  >
                    <Icon name="cross-small" size={13} /> Clear
                  </button>
                </div>
                <div className="chips-row">
                  {recent.map((r) => (
                    <button
                      key={r}
                      type="button"
                      className="chip"
                      onClick={() => submit(r)}
                    >
                      <Icon name="clock" size={13} /> {r}
                    </button>
                  ))}
                </div>
              </section>
            )}
            <section className="section">
              <div className="section-head">
                <h2 className="section-title" style={{ fontSize: 18 }}>
                  <Icon name="sparkles" size={18} color="var(--muted)" />{" "}
                  Popular searches
                </h2>
              </div>
              <div className="chips-row">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="chip"
                    onClick={() => submit(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </section>
          </>
        )}

        {loading && (
          <section className="section">
            <div className="section-head">
              <div className="section-title" style={{ fontSize: 18 }}>
                <span
                  className="loader-ring"
                  style={{ width: 18, height: 18, borderWidth: 2 }}
                />
                Searching “{searchedFor}”…
              </div>
            </div>
            <RailSkeleton count={10} />
          </section>
        )}

        {error && !loading && (
          <div className="empty" style={{ marginTop: 34 }}>
            <div className="empty-icon">⚠️</div>
            <h3>Search hit a snag</h3>
            <p>{error}</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => runSearch(searchedFor, type)}
            >
              Try again
            </button>
          </div>
        )}

        {showEmpty && (
          <div className="empty" style={{ marginTop: 34 }}>
            <div className="empty-icon">
              <Icon name="search" size={26} />
            </div>
            <h3>No results for “{searchedFor}”</h3>
            <p>
              Check the spelling, or try a shorter title. Some titles are
              released under different names in different regions.
            </p>
            <div className="chips-row" style={{ justifyContent: "center" }}>
              {SUGGESTIONS.slice(0, 6).map((s) => (
                <button
                  key={s}
                  type="button"
                  className="chip"
                  onClick={() => submit(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {!loading && !error && results.length > 0 && (
          <section className="section">
            <div className="section-head">
              <div>
                <h2 className="section-title" style={{ fontSize: 19 }}>
                  Results for “{searchedFor}”
                </h2>
                <div className="section-sub">
                  {results.length} title{results.length === 1 ? "" : "s"} ·{" "}
                  {counts.movie} movies · {counts.tv} shows · {counts.anime}{" "}
                  anime
                </div>
              </div>
            </div>
            <div className="rail">
              {results.map((item, i) => (
                <MediaCard
                  key={item.id}
                  item={item}
                  index={i}
                  inLibrary={libIds.has(item.id)}
                  onAdd={quickAdd}
                  busy={adding === item.id}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
