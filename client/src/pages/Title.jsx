import {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Icon from "../components/Icon.jsx";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { catalogApi, libraryApi } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import MediaCard, { RailSkeleton } from "../components/MediaCard.jsx";
import PageHero from "../components/PageHero.jsx";
import {
  STATUS_META,
  STATUS_ORDER,
  formatScore,
  typeBadge,
  TYPE_LABEL,
} from "../lib/format.js";

const STATUS_BG = {
  watching: "#0e7490",
  completed: "#15803d",
  planned: "#4338ca",
  dropped: "#be123c",
  on_hold: "#b45309",
};

export default function Title() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const typeHint = params.get("type") || "";
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [media, setMedia] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [entry, setEntry] = useState(null); // library entry if saved
  const [panelOpen, setPanelOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [openSeason, setOpenSeason] = useState(null);
  const [trailerOn, setTrailerOn] = useState(false);
  const [recs, setRecs] = useState([]);
  const [libIds, setLibIds] = useState(new Set());
  const panelRef = useRef(null);

  // Load the title.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setMedia(null);
    setEntry(null);
    setPanelOpen(false);
    setTrailerOn(false);
    setOpenSeason(null);

    catalogApi
      .detail(id, controller.signal)
      .then((res) => {
        setMedia(res);
        setRecs(res.recommendations || []);
        if (res.seasons?.length) setOpenSeason(res.seasons[0].season);
      })
      .catch((err) => {
        if (err.name !== "AbortError")
          setError(err.message || "Could not load this title");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [id]);

  // Is it already in the user's vault?
  useEffect(() => {
    if (!user) {
      setEntry(null);
      setLibIds(new Set());
      return undefined;
    }
    const controller = new AbortController();
    libraryApi
      .statusFor(id, controller.signal)
      .then((res) => setEntry(res.entry || null))
      .catch(() => {});
    libraryApi
      .list({}, controller.signal)
      .then((res) => setLibIds(new Set(res.entries.map((e) => e.externalId))))
      .catch(() => {});
    return () => controller.abort();
  }, [id, user]);

  const requireAuth = useCallback(() => {
    if (user) return true;
    toast.info("Create a free account to save titles");
    navigate("/login", { state: { from: `/title/${encodeURIComponent(id)}` } });
    return false;
  }, [user, navigate, toast, id]);

  const openPanel = useCallback(() => {
    if (!requireAuth()) return;
    setPanelOpen(true);
    setTimeout(
      () =>
        panelRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        }),
      60,
    );
  }, [requireAuth]);

  /** Save (create or update) the entry from the panel's fields. */
  const saveEntry = useCallback(
    async ({ status, rating, progress, favorite, notes }) => {
      if (!requireAuth()) return;
      setSaving(true);
      try {
        if (entry) {
          const res = await libraryApi.update(entry._id, {
            status,
            rating,
            progress,
            favorite,
            notes,
          });
          setEntry(res.entry);
          toast.success("Entry updated");
        } else {
          const res = await libraryApi.add({
            id: media.id,
            status,
            rating,
            progress,
            favorite,
            notes,
          });
          setEntry(res.entry);
          setLibIds((s) => new Set(s).add(media.id));
          toast.success(`“${media.title}” added to your vault`);
        }
        setPanelOpen(false);
      } catch (err) {
        toast.error(err.message || "Could not save");
      } finally {
        setSaving(false);
      }
    },
    [entry, media, requireAuth, toast],
  );

  const removeEntry = useCallback(async () => {
    if (!entry) return;
    setSaving(true);
    try {
      await libraryApi.remove(entry._id);
      setEntry(null);
      setLibIds((s) => {
        const next = new Set(s);
        next.delete(media.id);
        return next;
      });
      setPanelOpen(false);
      toast.success("Removed from your vault");
    } catch (err) {
      toast.error(err.message || "Could not remove");
    } finally {
      setSaving(false);
    }
  }, [entry, media, toast]);

  const quickFavorite = useCallback(async () => {
    if (!requireAuth() || !entry) return;
    try {
      const res = await libraryApi.update(entry._id, {
        favorite: !entry.favorite,
      });
      setEntry(res.entry);
      toast.success(
        res.entry.favorite ? "Added to favourites" : "Removed from favourites",
      );
    } catch (err) {
      toast.error(err.message || "Could not update");
    }
  }, [entry, requireAuth, toast]);

  const quickAdd = useCallback(
    async (item, status = "completed") => {
      if (!user) {
        toast.info("Create a free account to save titles");
        return;
      }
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
        } else toast.error(err.message || "Could not add");
      }
    },
    [user, toast],
  );

  const isSeries = media?.mediaType === "tv" && media?.seasons?.length > 0;
  const totalEpisodes = useMemo(() => {
    if (!media) return 0;
    if (media.mediaType === "movie") return 0;
    return media.episodes || media.episodesList?.length || 0;
  }, [media]);

  /* ---------------------------------- loading / error ---------------------------------- */
  if (loading) {
    return (
      <div className="page container">
        <div className="detail-backdrop" style={{ padding: 40 }}>
          <div className="row gap-16" style={{ flexWrap: "wrap" }}>
            <div
              className="skeleton"
              style={{ width: 250, aspectRatio: "2/3", borderRadius: 18 }}
            />
            <div className="stack gap-12" style={{ flex: 1, minWidth: 260 }}>
              <div className="skeleton" style={{ width: 110, height: 24 }} />
              <div className="skeleton" style={{ width: "70%", height: 48 }} />
              <div className="skeleton" style={{ width: "40%", height: 20 }} />
              <div className="skeleton" style={{ width: "90%", height: 90 }} />
              <div className="row gap-10">
                <div
                  className="skeleton"
                  style={{ width: 170, height: 48, borderRadius: 14 }}
                />
                <div
                  className="skeleton"
                  style={{ width: 140, height: 48, borderRadius: 14 }}
                />
              </div>
            </div>
          </div>
        </div>
        <div className="section">
          <RailSkeleton count={6} />
        </div>
      </div>
    );
  }

  if (error || !media) {
    return (
      <div className="page container">
        <div className="empty" style={{ marginTop: 60 }}>
          <div className="empty-icon">🎞️</div>
          <h3>{error || "We couldn't find that title"}</h3>
          <p>
            It may have been removed upstream, or the link is off. Try searching
            for it instead.
          </p>
          <div className="row gap-10 wrap" style={{ justifyContent: "center" }}>
            <Link to="/search" className="btn btn-primary">
              Search titles
            </Link>
            <Link to="/" className="btn btn-ghost">
              Back home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const status = STATUS_META[entry?.status];
  const facts = buildFacts(media);

  return (
    <div className="page">
      <PageHero className="title-sky" compact>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => navigate(-1)}
        >
          <Icon name="arrow-small-left" size={15} /> Back
        </button>
      </PageHero>

      <div
        className="container"
        style={{
          marginTop: -56,
          position: "relative",
          zIndex: 9,
          paddingBottom: 80,
        }}
      >
        {/* ---------------- hero ---------------- */}
        <section className="detail-backdrop">
          <div
            className="detail-bg"
            style={{
              backgroundImage: `url(${media.backdrop || media.poster})`,
            }}
          />
          <div className="detail-inner">
            <div className="detail-poster">
              {media.posterLarge || media.poster ? (
                <img
                  src={media.posterLarge || media.poster}
                  alt={media.title}
                />
              ) : (
                <span className="fallback">🎬</span>
              )}
            </div>

            <div className="detail-main">
              <div className="row gap-8 wrap">
                <span className={`badge badge-${media.mediaType}`}>
                  {typeBadge(media.mediaType)}
                </span>
                {media.format && <span className="badge">{media.format}</span>}
                {media.status && <span className="badge">{media.status}</span>}
                {media.source && (
                  <span className="badge">Source: {media.source}</span>
                )}
              </div>

              <h1 className="detail-title">{media.title}</h1>
              {media.altTitle && (
                <div className="detail-alt">{media.altTitle}</div>
              )}

              <div className="detail-meta">
                {media.score != null && (
                  <span className="score-big">
                    <Icon name="star" size={18} solid />{" "}
                    {formatScore(media.score)}
                    <small>/10 {media.scoreSource}</small>
                  </span>
                )}
                {media.year && (
                  <span className="row gap-6">
                    <Icon name="calendar" size={15} /> {media.year}
                  </span>
                )}
                {media.runtime && (
                  <span className="row gap-6">
                    <Icon name="clock" size={15} /> {media.runtime}
                  </span>
                )}
                {media.mediaType === "movie" && media.episodes === 1 && (
                  <span className="row gap-6">
                    <Icon name="film" size={15} /> Feature film
                  </span>
                )}
                {isSeries && (
                  <span className="row gap-6">
                    <Icon name="layers" size={15} /> {media.seasonCount} season
                    {media.seasonCount === 1 ? "" : "s"} · {totalEpisodes}{" "}
                    episodes
                  </span>
                )}
                {media.mediaType === "anime" && media.episodes > 1 && (
                  <span className="row gap-6">
                    <Icon name="layers" size={15} /> {media.episodes} episodes
                  </span>
                )}
                {media.mediaType === "anime" && media.episodes === 1 && (
                  <span className="row gap-6">
                    <Icon name="film" size={15} /> Anime film
                  </span>
                )}
              </div>

              {media.genres?.length > 0 && (
                <div className="chips-row" style={{ marginBottom: 18 }}>
                  {media.genres.map((g) => (
                    <Link
                      key={g}
                      to={`/explore?genre=${encodeURIComponent(g)}`}
                      className="genre-tag"
                    >
                      {g}
                    </Link>
                  ))}
                </div>
              )}

              {media.synopsis && (
                <p className="detail-synopsis">{media.synopsis}</p>
              )}

              <div className="detail-actions">
                {entry ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={openPanel}
                  >
                    <Icon name="bookmark" size={17} /> In your vault · Edit
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={openPanel}
                  >
                    <Icon name="bookmark" size={17} /> Add to your vault
                  </button>
                )}
                {entry && (
                  <button
                    type="button"
                    className={`icon-btn ${entry.favorite ? "fav-on" : ""}`}
                    style={{ width: 46, height: 46 }}
                    onClick={quickFavorite}
                    title="Toggle favourite"
                  >
                    <Icon name="heart" size={18} />
                  </button>
                )}
                {media.trailer && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      setTrailerOn(true);
                      setTimeout(
                        () =>
                          document
                            .getElementById("trailer")
                            ?.scrollIntoView({
                              behavior: "smooth",
                              block: "center",
                            }),
                        50,
                      );
                    }}
                  >
                    <Icon name="play" size={16} /> Watch trailer
                  </button>
                )}
                {media.siteUrl && (
                  <a
                    href={media.siteUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-ghost"
                  >
                    <Icon name="info" size={15} /> AniList page
                  </a>
                )}
              </div>

              {entry && (
                <div className="row gap-10 wrap" style={{ marginBottom: 6 }}>
                  <span
                    className="status-pill"
                    style={{
                      background: `${status.color}22`,
                      color: status.color,
                      border: `1px solid ${status.color}55`,
                    }}
                  >
                    {status.icon} {status.label}
                  </span>
                  {entry.rating ? (
                    <span className="lib-rating">
                      <Icon name="star" size={13} solid /> Your rating:{" "}
                      {entry.rating}/10
                    </span>
                  ) : null}
                  {entry.mediaType !== "movie" && entry.progress > 0 ? (
                    <span className="muted" style={{ fontSize: 13 }}>
                      {entry.progress}{" "}
                      {entry.progress === 1 ? "episode" : "episodes"} watched
                      {totalEpisodes ? ` of ${totalEpisodes}` : ""}
                    </span>
                  ) : null}
                </div>
              )}

              {/* ---------------- add / edit panel ---------------- */}
              {panelOpen && (
                <AddPanel
                  ref={panelRef}
                  media={media}
                  entry={entry}
                  saving={saving}
                  totalEpisodes={totalEpisodes}
                  onSave={saveEntry}
                  onRemove={removeEntry}
                  onClose={() => setPanelOpen(false)}
                />
              )}

              {facts.length > 0 && (
                <div className="detail-facts">
                  {facts.map((f) => (
                    <div key={f.label}>
                      <div className="fact-label">{f.label}</div>
                      <div className="fact-value">{f.value}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ---------------- trailer ---------------- */}
        {media.trailer && (
          <section className="section" id="trailer">
            <div className="section-head">
              <div>
                <h2 className="section-title">
                  <span className="dot" />
                  <Icon name="play" size={19} color="var(--muted)" /> Trailer
                </h2>
                <div className="section-sub">Official trailer via YouTube</div>
              </div>
            </div>
            <div
              className="trailer-wrap"
              onClick={() => setTrailerOn(true)}
              role={trailerOn ? undefined : "button"}
              aria-label="Play trailer"
            >
              {trailerOn ? (
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${media.trailer}?autoplay=1&rel=0`}
                  title={`${media.title} trailer`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <>
                  <img
                    src={`https://i.ytimg.com/vi/${media.trailer}/hqdefault.jpg`}
                    alt={`${media.title} trailer thumbnail`}
                    loading="lazy"
                  />
                  <span className="trailer-play">
                    <span>
                      <Icon name="play" size={26} solid />
                    </span>
                  </span>
                </>
              )}
            </div>
          </section>
        )}

        {/* ---------------- episodes ---------------- */}
        {isSeries && (
          <section className="section">
            <div className="section-head">
              <div>
                <h2 className="section-title">
                  <span className="dot" />
                  <Icon name="screen" size={19} color="var(--muted)" /> Episodes
                </h2>
                <div className="section-sub">
                  {media.seasonCount} season{media.seasonCount === 1 ? "" : "s"}{" "}
                  · {totalEpisodes} episodes
                </div>
              </div>
            </div>
            {media.seasons.map(({ season, episodes }) => {
              const open = openSeason === season;
              return (
                <div className="season-block" key={season}>
                  <button
                    type="button"
                    className="season-head"
                    onClick={() => setOpenSeason(open ? null : season)}
                    aria-expanded={open}
                  >
                    <Icon name="layers" size={16} color="var(--muted)" />
                    Season {season}
                    <span
                      className="muted"
                      style={{ fontWeight: 500, fontSize: 13 }}
                    >
                      · {episodes.length} episodes
                    </span>
                    <span style={{ marginLeft: "auto" }}>
                      {open ? (
                        <Icon name="angle-small-up" size={17} />
                      ) : (
                        <Icon name="angle-small-down" size={17} />
                      )}
                    </span>
                  </button>
                  {open &&
                    episodes.map((ep) => (
                      <div
                        className="episode-row"
                        key={`${season}-${ep.number}`}
                      >
                        <span className="episode-num">{ep.number}</span>
                        <div className="episode-info">
                          <div className="episode-title">
                            {ep.title || `Episode ${ep.number}`}
                          </div>
                          <div className="episode-sub">
                            {ep.aired
                              ? new Date(ep.aired).toLocaleDateString("en-US", {
                                  year: "numeric",
                                  month: "short",
                                  day: "numeric",
                                })
                              : "Air date unknown"}
                            {ep.overview
                              ? ` · ${ep.overview.slice(0, 96)}${ep.overview.length > 96 ? "…" : ""}`
                              : ""}
                          </div>
                        </div>
                        {ep.rating != null && (
                          <span className="episode-rating row gap-6">
                            <Icon name="star" size={12} solid />{" "}
                            {ep.rating.toFixed(1)}
                          </span>
                        )}
                      </div>
                    ))}
                </div>
              );
            })}
          </section>
        )}

        {/* ---------------- more like this ---------------- */}
        {recs.length > 0 && (
          <section className="section">
            <div className="section-head">
              <div>
                <h2 className="section-title">
                  <span className="dot" />
                  More like this
                </h2>
                <div className="section-sub">
                  Hand-picked from the same{" "}
                  {media.mediaType === "anime"
                    ? "AniList community picks"
                    : "genre, ranked by rating"}
                </div>
              </div>
            </div>
            <div className="rail">
              {recs.map((item, i) => (
                <MediaCard
                  key={item.id}
                  item={item}
                  index={i}
                  inLibrary={libIds.has(item.id)}
                  onAdd={quickAdd}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function buildFacts(media) {
  const facts = [];
  if (media.director?.length)
    facts.push({
      label: "Director",
      value: media.director.slice(0, 3).join(", "),
    });
  if (media.writers?.length)
    facts.push({
      label: "Writers",
      value: media.writers.slice(0, 3).join(", "),
    });
  if (media.studios?.length)
    facts.push({ label: "Studio", value: media.studios.join(", ") });
  if (media.cast?.length)
    facts.push({ label: "Cast", value: media.cast.slice(0, 4).join(", ") });
  if (media.country) facts.push({ label: "Country", value: media.country });
  if (media.released) {
    const d = new Date(media.released);
    if (!Number.isNaN(d.getTime()))
      facts.push({
        label: media.mediaType === "movie" ? "Released" : "First aired",
        value: d.toLocaleDateString("en-US", {
          year: "numeric",
          month: "long",
          day: "numeric",
        }),
      });
  }
  if (media.season && media.mediaType === "anime")
    facts.push({
      label: "Season",
      value:
        `${media.season.charAt(0)}${media.season.slice(1).toLowerCase()} ${media.year || ""}`.trim(),
    });
  if (media.awards) facts.push({ label: "Awards", value: media.awards });
  if (media.nextAiring?.episode) {
    facts.push({
      label: "Next episode",
      value: `Episode ${media.nextAiring.episode}`,
    });
  }
  return facts;
}

/* ---------------------------- add / edit panel ---------------------------- */

const AddPanel = forwardRef(function AddPanel(
  { media, entry, saving, totalEpisodes, onSave, onRemove, onClose },
  ref,
) {
  const [status, setStatus] = useState(entry?.status || "completed");
  const [rating, setRating] = useState(entry?.rating || null);
  const [progress, setProgress] = useState(entry?.progress || 0);
  const [favorite, setFavorite] = useState(entry?.favorite || false);
  const [notes, setNotes] = useState(entry?.notes || "");

  const isSeriesLike = media.mediaType !== "movie" && totalEpisodes > 1;

  return (
    <div className="add-panel" ref={ref}>
      <h4>
        <Icon name="bookmark" size={16} color="var(--muted)" />
        {entry ? "Edit your entry" : "Add to your vault"}
      </h4>
      <p className="hint">
        {entry
          ? "Update your status, rating or progress."
          : "Set a status and optional rating — you can change everything later."}
      </p>

      <div className="eyebrow" style={{ marginBottom: 8 }}>
        Status
      </div>
      <div className="status-grid">
        {STATUS_ORDER.map((key) => {
          const meta = STATUS_META[key];
          const active = status === key;
          return (
            <button
              key={key}
              type="button"
              className={`status-opt ${active ? "active" : ""}`}
              style={
                active
                  ? {
                      background: STATUS_BG[key],
                      borderColor: "transparent",
                      color: "#fff",
                    }
                  : undefined
              }
              onClick={() => {
                setStatus(key);
                // "Completed" on a series/anime means the whole run is watched —
                // jump the episode slider to the end so the saved entry agrees.
                if (key === "completed" && isSeriesLike)
                  setProgress(totalEpisodes);
                if (
                  key !== "completed" &&
                  progress === totalEpisodes &&
                  isSeriesLike
                )
                  setProgress(Math.max(0, totalEpisodes - 1));
              }}
              aria-pressed={active}
            >
              <span>{meta.icon}</span> {meta.label}
            </button>
          );
        })}
      </div>

      <div className="eyebrow" style={{ marginBottom: 8 }}>
        Your rating {rating ? `— ${rating}/10` : "(optional)"}
      </div>
      <div className="rating-row">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            className={`rating-pip ${rating === n ? "active" : ""}`}
            onClick={() => setRating(rating === n ? null : n)}
            aria-pressed={rating === n}
            title={`${n} out of 10`}
          >
            {n}
          </button>
        ))}
      </div>

      {isSeriesLike && (
        <div className="field" style={{ marginBottom: 16 }}>
          <label htmlFor="progress">
            Episodes watched —{" "}
            <b style={{ color: "var(--text)" }}>{progress}</b> of{" "}
            {totalEpisodes}
          </label>
          <input
            id="progress"
            type="range"
            min={0}
            max={totalEpisodes}
            value={progress}
            onChange={(e) => setProgress(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--ink)" }}
          />
          <div className="row gap-8">
            {["watching", "completed"].includes(status) &&
              progress === 0 &&
              status === "completed" && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setProgress(totalEpisodes)}
                >
                  Watched all
                </button>
              )}
            {progress > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setProgress(0)}
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}

      <div className="field" style={{ marginBottom: 14 }}>
        <label htmlFor="notes">Private notes (optional)</label>
        <textarea
          id="notes"
          className="input"
          rows={2}
          maxLength={500}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="What did you think? Favourite episode, scene, quote…"
        />
      </div>

      <label
        className="row gap-10"
        style={{
          cursor: "pointer",
          marginBottom: 18,
          fontSize: 13.5,
          fontWeight: 600,
        }}
      >
        <input
          type="checkbox"
          checked={favorite}
          onChange={(e) => setFavorite(e.target.checked)}
          style={{ accentColor: "var(--amber)", width: 16, height: 16 }}
        />
        <Icon
          name="heart"
          size={15}
          color={favorite ? "var(--amber)" : "var(--muted)"}
        />
        Mark as a favourite
      </label>

      <div className="foot">
        {entry && (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={onRemove}
            disabled={saving}
          >
            <Icon name="trash" size={14} /> Remove
          </button>
        )}
        <span className="spacer" />
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onClose}
          disabled={saving}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={saving}
          onClick={() => onSave({ status, rating, progress, favorite, notes })}
        >
          {saving ? (
            <span className="spinner" />
          ) : (
            <Icon name="check" size={16} />
          )}
          {saving ? "Saving…" : entry ? "Save changes" : "Add to vault"}
        </button>
      </div>
    </div>
  );
});
