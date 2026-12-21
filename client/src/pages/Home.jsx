import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { catalogApi, libraryApi } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import Icon from "../components/Icon.jsx";
import SkyHero from "../components/SkyHero.jsx";
import MediaCard, { RailSkeleton, SeeAll } from "../components/MediaCard.jsx";
import MyVault from "../components/MyVault.jsx";
import { SUGGESTIONS, mediaHref, typeBadge } from "../lib/format.js";

const reveal = {
  hidden: { opacity: 0, y: 26 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] },
  },
};

const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
};

export default function Home() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [libIds, setLibIds] = useState(new Set());
  const [adding, setAdding] = useState(null);
  const [recs, setRecs] = useState(null);
  const [recsLoading, setRecsLoading] = useState(false);
  const [recsNonce, setRecsNonce] = useState(0);
  const [entries, setEntries] = useState(null);
  const [stats, setStats] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    catalogApi
      .trending(controller.signal)
      .then((res) => setData(res))
      .catch((err) => {
        if (err.name !== "AbortError")
          setError(err.message || "Could not load trending titles");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  // What's already in the vault + personalised picks.
  useEffect(() => {
    if (!user) {
      setLibIds(new Set());
      setRecs(null);
      return undefined;
    }
    const controller = new AbortController();
    libraryApi
      .list({}, controller.signal)
      .then((res) => {
        setEntries(res.entries || []);
        setLibIds(new Set((res.entries || []).map((e) => e.externalId)));
      })
      .catch(() => {});
    libraryApi
      .stats(controller.signal)
      .then((res) => setStats(res))
      .catch(() => {});
    setRecsLoading(true);
    libraryApi
      .recommendations(controller.signal)
      .then((res) => setRecs(res))
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setRecsLoading(false);
      });
    return () => controller.abort();
  }, [user, recsNonce]);

  const submitSearch = useCallback(
    (value) => {
      const q = String(value || "").trim();
      if (q) navigate(`/search?q=${encodeURIComponent(q)}`);
    },
    [navigate],
  );

  const quickAdd = useCallback(
    async (item, status = "completed") => {
      if (!user) {
        toast.info("Create a free account to build your vault");
        navigate("/register");
        return;
      }
      setAdding(item.id);
      try {
        await libraryApi.add({ id: item.id, status });
        setLibIds((set) => new Set(set).add(item.id));
        toast.success(
          status === "completed"
            ? `“${item.title}” added — every episode marked watched`
            : `“${item.title}” added to Plan to watch`,
        );
        setRecsNonce((n) => n + 1);
      } catch (err) {
        if (err.status === 409) {
          setLibIds((set) => new Set(set).add(item.id));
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

  const heroItems = data?.hero || [];
  const vaultCount = libIds.size;

  const rails = useMemo(() => {
    if (!data) return [];
    return [
      {
        key: "topMovies",
        title: "Critically Acclaimed Movies",
        sub: "Highest IMDb-rated films right now",
        icon: "star",
        items: data.topMovies,
        to: "/explore?type=movie",
      },
      {
        key: "topShows",
        title: "Binge-Worthy Shows",
        sub: "Top-rated series across every network",
        icon: "screen",
        items: data.topShows,
        to: "/explore?type=tv",
      },
      {
        key: "animeTrending",
        title: "Trending in Anime",
        sub: "What the anime world is watching this week",
        icon: "flame",
        items: data.animeTrending,
        to: "/explore?type=anime",
      },
      {
        key: "popularMovies",
        title: "Popular Movies",
        sub: "What everyone is pressing play on",
        icon: "arrow-trend-up",
        items: data.popularMovies,
        to: "/explore?type=movie",
      },
      {
        key: "animeSeason",
        title: `New This Season · ${data.season?.season || ""} ${data.season?.year || ""}`,
        sub: "Airing anime, hot off the press",
        icon: "bolt",
        items: data.animeSeason,
        to: "/explore?type=anime",
      },
      {
        key: "popularShows",
        title: "Popular Shows",
        sub: "Series everyone is talking about",
        icon: "play",
        items: data.popularShows,
        to: "/explore?type=tv",
      },
      {
        key: "animeTop",
        title: "Highest Rated Anime of All Time",
        sub: "Hall-of-fame scores from AniList",
        icon: "sparkles",
        items: data.animeTop,
        to: "/explore?type=anime",
      },
    ].filter((r) => r.items?.length);
  }, [data]);

  const featured = useMemo(() => {
    if (!data) return [];
    const pool = [
      ...(data.topMovies || []),
      ...(data.topShows || []),
      ...(data.animeTrending || []),
    ];
    const seen = new Set();
    return pool
      .filter((m) => (seen.has(m.id) ? false : seen.add(m.id)))
      .slice(0, 4);
  }, [data]);

  const recSeed = recs?.seed;

  return (
    <div className="page home-page">
      {/* ══════════════════════ sky hero ══════════════════════ */}
      <SkyHero hero={heroItems} onSearch={submitSearch} loading={loading} />

      {/* ══════════════════════ strip under the sky ══════════════════════ */}
      <div className="container">
        <motion.section
          className="home-statement"
          variants={reduce ? undefined : reveal}
          initial={reduce ? undefined : "hidden"}
          whileInView={reduce ? undefined : "show"}
          viewport={{ once: true, amount: 0.4 }}
        >
          <div className="eyebrow">
            {user
              ? `Welcome back, ${user.displayName || user.username}`
              : "Your personal watch journal"}
          </div>
          <h2 className="statement-title">
            {user ? (
              <>
                {vaultCount > 0
                  ? `You've got ${vaultCount} titles in your vault.`
                  : "Your vault is ready when you are."}{" "}
                <span className="hl hl-sky">Keep going</span> — every title you
                add <span className="hl hl-lime">shapes your profile.</span>
              </>
            ) : (
              <>
                Stop keeping watchlists in notes and screenshots.{" "}
                <span className="hl hl-sky">One clean profile</span> for every
                movie, show and anime{" "}
                <span className="hl hl-lime">you've ever finished.</span>
              </>
            )}
          </h2>
        </motion.section>

        {/* ══════════════════════ bento ══════════════════════ */}
        <motion.section
          className="bento"
          variants={reduce ? undefined : stagger}
          initial={reduce ? undefined : "hidden"}
          whileInView={reduce ? undefined : "show"}
          viewport={{ once: true, amount: 0.2 }}
        >
          {/* card 1 — big tile (your profile) */}
          <motion.div
            className="bento-tile bento-tall bento-sky"
            variants={reduce ? undefined : reveal}
          >
            <div className="bento-tile-top">
              <span className="bento-badge">
                {user ? "Your profile" : "Profile preview"}
              </span>
              <span className="bento-chip">
                <Icon name="user" size={13} />{" "}
                {user ? `@${user.username}` : "@demo"}
              </span>
            </div>
            {featured[0] && (
              <div className="bento-tall-art">
                <Link to={mediaHref(featured[0])}>
                  {featured[0].poster ? (
                    <img
                      src={featured[0].poster}
                      alt=""
                      onError={(e) => (e.currentTarget.style.opacity = 0)}
                    />
                  ) : null}
                  <span className="bento-tall-shade" />
                  <span className="bento-play">
                    <Icon name="play" size={17} solid />
                  </span>
                </Link>
              </div>
            )}
            <div className="bento-tall-foot">
              <div className="bento-big">
                {vaultCount > 0 ? vaultCount : "20+"}
              </div>
              <div className="bento-big-label">
                titles in the vault · stats, ratings &amp; a hall of fame
              </div>
              <Link
                to={user ? `/u/${user.username}` : "/u/demo"}
                className="btn btn-ink btn-sm"
              >
                {user ? "Open my profile" : "See a live profile"}{" "}
                <Icon name="arrow-small-right" size={14} />
              </Link>
            </div>
          </motion.div>

          {/* card 2 — statement number */}
          <motion.div
            className="bento-tile bento-paper"
            variants={reduce ? undefined : reveal}
          >
            <div className="bento-kicker">Only measurable thing</div>
            <div className="bento-huge">100%</div>
            <p className="bento-copy">
              of your watch history on your own page — status, rating out of 10,
              episode progress, favourites and the genres you gravitate to, all
              in one view.
            </p>
            <div className="bento-avatars">
              {["🍿", "🎬", "📺", "🍥", "🎞️"].map((a, i) => (
                <span
                  key={a}
                  className="bento-avatar"
                  style={{ zIndex: 5 - i }}
                >
                  {a}
                </span>
              ))}
              <span className="bento-avatar-note">Movies · Shows · Anime</span>
            </div>
          </motion.div>

          {/* card 3 — lime stat */}
          <motion.div
            className="bento-tile bento-lime"
            variants={reduce ? undefined : reveal}
          >
            <div className="bento-tile-top">
              <span className="bento-kicker">Catalog</span>
              <span className="bento-arrow">
                <Icon name="arrow-small-right" size={16} />
              </span>
            </div>
            <div className="bento-huge">13K+</div>
            <p className="bento-copy">
              titles searchable right now — IMDb movies &amp; series plus
              AniList&rsquo;s anime library, merged into one clean search.
            </p>
            <Link to="/search" className="bento-inline-link">
              Start searching <Icon name="arrow-small-right" size={13} />
            </Link>
          </motion.div>

          {/* card 4 — dark */}
          <motion.div
            className="bento-tile bento-ink"
            variants={reduce ? undefined : reveal}
          >
            <div className="bento-kicker">Try it now</div>
            <div className="bento-try-list">
              {SUGGESTIONS.slice(0, 4).map((s) => (
                <button
                  key={s}
                  type="button"
                  className="bento-try"
                  onClick={() => submitSearch(s)}
                >
                  <Icon name="search" size={13} /> {s}
                </button>
              ))}
            </div>
          </motion.div>

          {/* card 5 — lime square with icon */}
          <motion.div
            className="bento-tile bento-lime bento-square"
            variants={reduce ? undefined : reveal}
          >
            <span className="bento-icon-badge">
              <Icon name="bookmark" size={20} />
            </span>
            <p className="bento-copy bento-copy-strong">
              One tap to add anything you finish.
            </p>
            <Link to="/register" className="bento-inline-link">
              Build your vault <Icon name="arrow-small-right" size={13} />
            </Link>
          </motion.div>
        </motion.section>

        {/* ══════════════════════ your profile, right on the home page ══════════════════════ */}
        {user && (
          <motion.section
            className="home-vault"
            variants={reduce ? undefined : reveal}
            initial={reduce ? undefined : "hidden"}
            whileInView={reduce ? undefined : "show"}
            viewport={{ once: true, amount: 0.08 }}
          >
            <div className="home-vault-head">
              <div>
                <div className="eyebrow">Your profile so far</div>
                <h2 className="statement-title statement-title-sm">
                  This is what you&rsquo;ve watched.
                </h2>
              </div>
              <Link to={`/u/${user.username}`} className="btn btn-ink btn-sm">
                Open the full profile{" "}
                <Icon name="arrow-small-right" size={14} />
              </Link>
            </div>
            <MyVault
              user={user}
              entries={entries}
              stats={stats}
              loading={!entries}
            />
          </motion.section>
        )}

        {/* ══════════════════════ because you watched (logged in) ══════════════════════ */}
        {user && (recsLoading || recs?.items?.length > 0) && (
          <motion.section
            className="section recs-section"
            variants={reduce ? undefined : reveal}
            initial={reduce ? undefined : "hidden"}
            whileInView={reduce ? undefined : "show"}
            viewport={{ once: true, amount: 0.15 }}
          >
            <div className="section-head">
              <div>
                <h2 className="section-title">
                  <Icon name="sparkles" size={18} color="var(--accent)" />{" "}
                  {recs?.because || "Because you watched…"}
                </h2>
                <div className="section-sub">
                  {recSeed
                    ? `Picked from your taste profile against ${recSeed.title} — titles you haven't added yet.`
                    : "Loading picks matched to your vault…"}
                </div>
              </div>
              {recs?.seed && (
                <Link
                  to={`/u/${user.username}`}
                  className="btn btn-ghost btn-sm"
                >
                  Tune on your profile{" "}
                  <Icon name="arrow-small-right" size={13} />
                </Link>
              )}
            </div>
            {recsLoading && !recs?.items?.length ? (
              <RailSkeleton count={7} />
            ) : (
              <div className="rail">
                {recs.items.map((item, i) => (
                  <div key={item.id} className="rec-slot">
                    <MediaCard
                      item={item}
                      index={i}
                      inLibrary={libIds.has(item.id)}
                      onAdd={quickAdd}
                      busy={adding === item.id}
                    />
                    <span className={`rec-why rec-why-${item.mediaType}`}>
                      {typeBadge(item.mediaType)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </motion.section>
        )}

        {/* ══════════════════════ loading skeleton rails ══════════════════════ */}
        {loading && (
          <div className="container">
            {[0, 1].map((i) => (
              <section className="section" key={i}>
                <div className="section-head">
                  <div
                    className="skeleton"
                    style={{ width: 260, height: 28 }}
                  />
                </div>
                <RailSkeleton count={8} />
              </section>
            ))}
          </div>
        )}

        {error && (
          <div className="container">
            <div className="empty" style={{ marginTop: 26 }}>
              <div className="empty-icon">📡</div>
              <h3>Couldn&rsquo;t reach the catalog</h3>
              <p>{error}. Check your connection and try again.</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => window.location.reload()}
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {/* ══════════════════════ catalog rails ══════════════════════ */}
        {!loading && !error && (
          <div className="container">
            {rails.map((rail, idx) => (
              <motion.section
                className="section"
                key={rail.key}
                variants={reduce ? undefined : reveal}
                initial={reduce ? undefined : "hidden"}
                whileInView={reduce ? undefined : "show"}
                viewport={{ once: true, amount: 0.1 }}
                transition={{ delay: Math.min(idx, 2) * 0.04 }}
              >
                <div className="section-head">
                  <div>
                    <h2 className="section-title">
                      <Icon name={rail.icon} size={19} color="var(--muted)" />
                      {rail.title}
                    </h2>
                    <div className="section-sub">{rail.sub}</div>
                  </div>
                  <SeeAll to={rail.to} />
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
              </motion.section>
            ))}
          </div>
        )}

        {/* ══════════════════════ how it works ══════════════════════ */}
        <div className="container">
          <section className="section steps-section">
            <div className="section-head">
              <div>
                <div className="eyebrow">How it works</div>
                <h2 className="statement-title statement-title-sm">
                  Three steps between you and the cleanest watch profile on the
                  internet.
                </h2>
              </div>
            </div>
            <div className="steps-grid">
              {[
                {
                  icon: "search",
                  t: "Search anything",
                  d: "Movies, series and anime — merged from IMDb and AniList metadata in one instant search with live suggestions.",
                },
                {
                  icon: "bookmark",
                  t: "Add what you watched",
                  d: "One tap to add. Set status, rate out of 10, track episodes, mark favourites.",
                },
                {
                  icon: "chart-histogram",
                  t: "Watch your profile grow",
                  d: "Your vault becomes a living profile: stats, genres, timelines, recommendations and a public page to share.",
                },
              ].map((s, i) => (
                <motion.div
                  className="step-card"
                  key={s.t}
                  variants={reduce ? undefined : reveal}
                  initial={reduce ? undefined : "hidden"}
                  whileInView={reduce ? undefined : "show"}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ delay: i * 0.07 }}
                >
                  <span className="step-num">0{i + 1}</span>
                  <span className="step-icon">
                    <Icon name={s.icon} size={19} />
                  </span>
                  <h3>{s.t}</h3>
                  <p>{s.d}</p>
                </motion.div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
