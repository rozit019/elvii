import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { libraryApi } from "../api.js";
import Icon from "./Icon.jsx";
import MediaCard, { RailSkeleton } from "./MediaCard.jsx";
import Avatar from "./Avatar.jsx";
import { useToast } from "../context/ToastContext.jsx";

const POSTER_FALLBACK =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300"><rect width="200" height="300" fill="#eef0f4"/><g fill="none" stroke="#c3c8d2" stroke-width="5" stroke-linejoin="round"><rect x="62" y="118" width="76" height="52" rx="8"/><path d="M62 132h76M62 156h76M78 118v-8h44v8"/></g></svg>`,
  );
const fb = (e) => {
  if (!e.currentTarget.dataset.f) {
    e.currentTarget.dataset.f = "1";
    e.currentTarget.src = POSTER_FALLBACK;
  }
};

const ratingTone = (r) =>
  r >= 8 ? "#15803d" : r >= 6 ? "#b45309" : r >= 4 ? "#c2410c" : "#be123c";

/**
 * The signed-in home view: your own profile, straight on the landing page.
 * Shows the stats strip, what you're watching, favourites, and keeps the vault
 * grid + recommendations one click away.
 */
export default function MyVault({ user, entries, stats, loading }) {
  const toast = useToast();
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(null);

  // Local copy so optimistic favourite toggles feel instant.
  useEffect(() => {
    if (entries) setList(entries);
  }, [entries]);

  const rows = list || [];
  const watching = useMemo(
    () => rows.filter((e) => e.status === "watching"),
    [rows],
  );
  const favourites = useMemo(() => {
    const fav = rows.filter((e) => e.favorite);
    const pool = fav.length
      ? fav
      : [...rows].filter((e) => e.rating).sort((a, b) => b.rating - a.rating);
    return pool.slice(0, 4);
  }, [rows]);
  const topRated = useMemo(
    () =>
      [...rows]
        .filter((e) => e.rating)
        .sort(
          (a, b) =>
            b.rating - a.rating ||
            b.updatedAt?.localeCompare?.(a.updatedAt) ||
            0,
        )
        .slice(0, 5),
    [rows],
  );

  // A few recent titles for the preview grid.
  const preview = useMemo(
    () =>
      [...rows]
        .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))
        .slice(0, 8),
    [rows],
  );

  const toggleFav = useCallback(
    async (entry) => {
      setBusy(entry._id);
      const next = !entry.favorite;
      setList((prev) =>
        prev.map((e) => (e._id === entry._id ? { ...e, favorite: next } : e)),
      );
      try {
        await libraryApi.update(entry._id, { favorite: next });
        toast.success(
          next
            ? `“${entry.media.title}” is now a favourite`
            : `Removed from favourites`,
        );
      } catch (err) {
        setList((prev) =>
          prev.map((e) =>
            e._id === entry._id ? { ...e, favorite: !next } : e,
          ),
        );
        toast.error(err.message || "Could not update that title");
      } finally {
        setBusy(null);
      }
    },
    [toast],
  );

  const displayName = user.displayName || user.username;
  const total = stats?.total ?? rows.length;
  const avg = stats?.averageRating ?? null;
  const episodes = stats?.episodesWatched ?? 0;
  const favCount = stats?.favorites ?? rows.filter((e) => e.favorite).length;
  const byType = stats?.byType || { movie: 0, tv: 0, anime: 0 };
  const topGenres = stats?.topGenres || [];

  if (loading && !rows.length) {
    return (
      <div className="myvault">
        <div className="stats-grid">
          {[0, 1, 2, 3].map((i) => (
            <div className="skeleton" key={i} style={{ height: 104 }} />
          ))}
        </div>
        <div className="section">
          <RailSkeleton count={4} />
        </div>
      </div>
    );
  }

  return (
    <div className="myvault">
      {/* ── your header row (compact version of the profile header) ── */}
      <div className="mv-head">
        <div className="mv-head-left">
          <Avatar
            avatar={user.avatar}
            size="lg"
            className="mv-avatar"
            alt={user.username}
          />
          <div>
            <h2 className="mv-name">
              {displayName}
              <span className="mv-handle">@{user.username}</span>
            </h2>
            <p className="mv-sub">
              {total > 0 ? (
                <>
                  {total} title{total === 1 ? "" : "s"} watched · {episodes}{" "}
                  episode{episodes === 1 ? "" : "s"} ·{" "}
                  {topGenres.length
                    ? `into ${topGenres
                        .slice(0, 2)
                        .map((g) => g.name)
                        .join(" & ")}`
                    : "taste profile building"}
                </>
              ) : (
                "Nothing here yet — search for something you’ve watched and add it."
              )}
            </p>
          </div>
        </div>
        <div className="mv-head-actions">
          <Link to="/search" className="btn btn-primary btn-sm">
            <Icon name="add" size={15} /> Add titles
          </Link>
          <Link to={`/u/${user.username}`} className="btn btn-ghost btn-sm">
            Full profile <Icon name="arrow-small-right" size={13} />
          </Link>
        </div>
      </div>

      {/* ── stats ── */}
      <div className="stats-grid mv-stats">
        <div className="stat-card">
          <div className="stat-label">
            <Icon name="bookmark" size={13} /> Titles
          </div>
          <div className="stat-value">{total}</div>
          <div className="stat-sub">
            {byType.movie} movies · {byType.tv} shows · {byType.anime} anime
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">
            <Icon name="star" size={13} /> Average rating
          </div>
          <div className="stat-value">{avg ?? "—"}</div>
          <div className="stat-sub">
            {avg ? "across everything rated" : "rate a title to see this"}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">
            <Icon name="flame" size={13} /> Episodes watched
          </div>
          <div className="stat-value">{episodes}</div>
          <div className="stat-sub">across series &amp; anime</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">
            <Icon name="heart" size={13} /> Favourites
          </div>
          <div className="stat-value">{favCount}</div>
          <div className="stat-sub">titles you loved most</div>
        </div>
      </div>

      {total === 0 ? (
        <div className="mini-empty" style={{ marginTop: 22 }}>
          <span className="mini-empty-icon">🎬</span>
          <div>
            <b>Your vault is empty</b>
            <p>
              Search for a movie, show or anime above, add it, and this whole
              page comes alive.
            </p>
          </div>
          <Link
            to="/search"
            className="btn btn-primary btn-sm"
            style={{ marginLeft: "auto" }}
          >
            Start adding
          </Link>
        </div>
      ) : (
        <>
          {/* ── continue watching ── */}
          {watching.length > 0 && (
            <motion.section
              className="section"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="section-head">
                <div>
                  <h2 className="section-title">
                    <Icon name="screen" size={18} color="var(--muted)" />{" "}
                    Continue watching
                  </h2>
                  <div className="section-sub">
                    In progress — pick up where you left off
                  </div>
                </div>
                <Link
                  to={`/u/${user.username}#vault`}
                  className="btn btn-ghost btn-sm"
                >
                  All watching
                </Link>
              </div>
              <div className="watching-grid">
                {watching.slice(0, 3).map((entry) => {
                  const tot = entry.media?.episodes || 0;
                  const pct =
                    tot > 0
                      ? Math.min(
                          100,
                          Math.round(((entry.progress || 0) / tot) * 100),
                        )
                      : 0;
                  return (
                    <article className="watching-card" key={entry._id}>
                      <Link
                        to={`/title/${encodeURIComponent(entry.externalId)}?type=${entry.mediaType}`}
                        className="watching-poster"
                      >
                        {entry.media.poster ? (
                          <img
                            src={entry.media.poster}
                            alt={entry.media.title}
                            loading="lazy"
                            onError={fb}
                          />
                        ) : (
                          "🎬"
                        )}
                      </Link>
                      <div className="watching-body">
                        <div className="watching-title">
                          {entry.media.title}
                        </div>
                        <div className="watching-progress">
                          <div className="watching-progress-top">
                            <span>
                              Episode <b>{entry.progress || 0}</b>
                              {tot ? ` of ${tot}` : ""}
                            </span>
                            <span>{pct}%</span>
                          </div>
                          <div className="watching-track">
                            <div
                              className="watching-fill"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                        <div className="watching-foot">
                          <span className="badge badge-tv">
                            {entry.media.year || entry.mediaType}
                          </span>
                          {entry.rating ? (
                            <span
                              className="rating-badge"
                              style={{ color: ratingTone(entry.rating) }}
                            >
                              <Icon name="star" size={11} solid />{" "}
                              {entry.rating}/10
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </motion.section>
          )}

          {/* ── favourites + tight list ── */}
          <div className="profile-two-col" style={{ marginTop: 26 }}>
            <section className="section" style={{ margin: 0 }}>
              <div className="section-head">
                <div>
                  <h2 className="section-title">
                    <Icon name="heart" size={18} color="var(--muted)" />{" "}
                    {rows.some((e) => e.favorite)
                      ? "Favourites"
                      : "Top rated so far"}
                  </h2>
                  <div className="section-sub">
                    {rows.some((e) => e.favorite)
                      ? "The ones you loved most"
                      : "Your highest scores — heart a title to pin it here"}
                  </div>
                </div>
              </div>
              <div className="featured-grid">
                {favourites.map((entry) => (
                  <article className="feature-card" key={entry._id}>
                    <Link
                      to={`/title/${encodeURIComponent(entry.externalId)}?type=${entry.mediaType}`}
                      className="feature-poster"
                    >
                      {entry.media.poster ? (
                        <img
                          src={entry.media.poster}
                          alt=""
                          loading="lazy"
                          onError={fb}
                        />
                      ) : null}
                      <span className="feature-shade" />
                    </Link>
                    <button
                      type="button"
                      className="feature-fav"
                      onClick={() => toggleFav(entry)}
                      disabled={busy === entry._id}
                      aria-label={
                        entry.favorite
                          ? "Remove from favourites"
                          : "Add to favourites"
                      }
                    >
                      <Icon name="heart" size={15} solid={entry.favorite} />
                    </button>
                    <div className="feature-body">
                      <div className="row gap-6 wrap">
                        <span className={`badge badge-${entry.mediaType}`}>
                          {entry.mediaType === "tv"
                            ? "TV"
                            : entry.mediaType === "anime"
                              ? "Anime"
                              : "Movie"}
                        </span>
                        {entry.rating ? (
                          <span
                            className="rating-badge"
                            style={{ color: ratingTone(entry.rating) }}
                          >
                            <Icon name="star" size={11} solid /> {entry.rating}
                            /10
                          </span>
                        ) : null}
                      </div>
                      <div className="feature-title">{entry.media.title}</div>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            <section className="section" style={{ margin: 0 }}>
              <div className="section-head">
                <div>
                  <h2 className="section-title">
                    <Icon name="star" size={18} color="var(--muted)" /> Hall of
                    fame
                  </h2>
                  <div className="section-sub">
                    Your five highest-rated titles
                  </div>
                </div>
              </div>
              <div className="toplist">
                {topRated.map((entry, i) => (
                  <div className="toplist-row" key={entry._id}>
                    <span className="toplist-rank">{i + 1}</span>
                    <Link
                      to={`/title/${encodeURIComponent(entry.externalId)}?type=${entry.mediaType}`}
                      className="toplist-poster"
                    >
                      {entry.media.poster ? (
                        <img
                          src={entry.media.poster}
                          alt=""
                          loading="lazy"
                          onError={fb}
                        />
                      ) : (
                        "🎬"
                      )}
                    </Link>
                    <div className="toplist-main">
                      <div className="toplist-title">{entry.media.title}</div>
                      <div className="toplist-sub">
                        {entry.media.year} ·{" "}
                        {entry.mediaType === "tv"
                          ? "TV"
                          : entry.mediaType === "anime"
                            ? "Anime"
                            : "Movie"}
                      </div>
                    </div>
                    <span
                      className="toplist-rating"
                      style={{ color: ratingTone(entry.rating) }}
                    >
                      <Icon name="star" size={12} solid /> {entry.rating}
                      <small>/10</small>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* ── vault preview ── */}
          <section className="section">
            <div className="section-head">
              <div>
                <h2 className="section-title">
                  <Icon name="bookmark" size={18} color="var(--muted)" /> Your
                  vault
                </h2>
                <div className="section-sub">
                  {total} title{total === 1 ? "" : "s"} — newest first. Filter,
                  sort and edit everything on your profile.
                </div>
              </div>
              <Link
                to={`/u/${user.username}#vault`}
                className="btn btn-ghost btn-sm"
              >
                Open full vault <Icon name="arrow-small-right" size={13} />
              </Link>
            </div>
            <div className="rail">
              {preview.map((entry, i) => (
                <MediaCard
                  key={entry._id}
                  item={{
                    id: entry.externalId,
                    mediaType: entry.mediaType,
                    title: entry.media.title,
                    poster: entry.media.poster,
                    year: entry.media.year,
                    score: entry.media.score,
                    runtime: entry.media.runtime,
                    episodes: entry.media.episodes,
                  }}
                  entry={entry}
                  index={i}
                  inLibrary
                  onToggleFav={toggleFav}
                />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
