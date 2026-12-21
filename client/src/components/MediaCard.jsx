import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Icon from "./Icon.jsx";
import {
  formatScore,
  mediaHref,
  STATUS_META,
  typeBadge,
} from "../lib/format.js";

/**
 * Poster card used across home, search, explore and profile pages.
 *
 * props:
 *   item          normalised media object
 *   inLibrary?    whether the user already has this in their library
 *   onAdd?        quick-add handler — called as onAdd(item, status)
 *   entry?        library entry (shows status pill, rating, progress)
 *   onToggleFav?  favourite toggle (shows heart)
 *   onRemove?     remove-from-vault handler (shows trash)
 *   index?        stagger delay
 */
export default function MediaCard({
  item,
  inLibrary,
  onAdd,
  entry,
  onToggleFav,
  onRemove,
  index = 0,
  busy = false,
}) {
  const type = item.mediaType;
  const status = entry?.status ? STATUS_META[entry.status] : null;
  const totalEpisodes = entry?.totalEpisodes ?? entry?.media?.episodes ?? null;
  // The add button opens a tiny status picker (for series/anime) so you can say
  // "I finished it" or "I want to watch it" without leaving the rail.
  const [menuOpen, setMenuOpen] = useState(false);
  const [coords, setCoords] = useState(null);
  const wrapRef = useRef(null);
  const menuRef = useRef(null);
  const reduce = useReducedMotion();
  const isSeries = type === "tv" || type === "anime";

  // The poster box has overflow:hidden, so the menu is rendered in a portal on
  // <body> and positioned from the button's rect — otherwise it gets clipped
  // and you can never click it.
  const placeMenu = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const MENU_W = 214;
    const MENU_H = 150;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const openUp = r.bottom + MENU_H + 12 > vh;
    setCoords({
      width: MENU_W,
      left: Math.max(8, Math.min(r.right - MENU_W, vw - MENU_W - 8)),
      top: openUp ? undefined : r.bottom + 8,
      bottom: openUp ? Math.max(8, vh - r.top + 8) : undefined,
    });
  }, []);

  useLayoutEffect(() => {
    if (menuOpen) placeMenu();
  }, [menuOpen, placeMenu]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => {
      if (
        wrapRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      )
        return;
      setMenuOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    const onMove = () => setMenuOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [menuOpen]);

  const pick = (nextStatus) => {
    setMenuOpen(false);
    onAdd(item, nextStatus);
  };

  return (
    <article
      className={`card ${entry ? "lib-card" : ""}`}
      style={{ animationDelay: `${Math.min(index, 12) * 35}ms` }}
    >
      <div className="card-poster">
        <Link
          to={mediaHref(item)}
          className="poster-link"
          aria-label={`${item.title} details`}
        >
          {item.poster ? (
            <img
              src={item.poster}
              alt={item.title}
              loading="lazy"
              onError={(e) => {
                e.currentTarget.style.opacity = "0";
              }}
            />
          ) : (
            <span className="fallback">🎬</span>
          )}
          <span className="card-shade" />
        </Link>

        {status ? (
          <span className="lib-status">
            <span
              className="status-pill"
              style={{
                background: `${status.color}22`,
                color: status.color,
                border: `1px solid ${status.color}55`,
              }}
            >
              {status.icon}{" "}
              {entry.progress > 0 && entry.mediaType !== "movie"
                ? `${entry.progress}${totalEpisodes ? `/${totalEpisodes}` : ""}`
                : status.label}
            </span>
          </span>
        ) : type ? (
          <span className="card-type">
            <span className={`badge badge-${type}`}>{typeBadge(type)}</span>
          </span>
        ) : null}

        {item.score != null && (
          <span
            className="card-score"
            title={`${item.scoreSource || "Score"} rating`}
          >
            <Icon name="star" size={11} solid /> {formatScore(item.score)}
          </span>
        )}

        <div className="card-quick">
          {onRemove && (
            <button
              type="button"
              className="icon-btn icon-danger"
              title="Remove from vault"
              aria-label={`Remove ${item.title} from vault`}
              onClick={() => onRemove(entry)}
            >
              <Icon name="trash" size={15} />
            </button>
          )}
          {onToggleFav && entry && (
            <button
              type="button"
              className={`icon-btn ${entry.favorite ? "fav-on" : ""}`}
              title={
                entry.favorite ? "Remove from favourites" : "Add to favourites"
              }
              aria-label={
                entry.favorite ? "Remove from favourites" : "Add to favourites"
              }
              onClick={() => onToggleFav(entry)}
            >
              <Icon name="heart" size={15} solid={Boolean(entry.favorite)} />
            </button>
          )}
          {inLibrary ? (
            <span
              className="icon-btn"
              title="In your library"
              style={{ color: "var(--green)", cursor: "default" }}
            >
              <Icon name="check" size={16} />
            </span>
          ) : (
            onAdd && (
              <span className="card-add-wrap" ref={wrapRef}>
                <button
                  type="button"
                  className="icon-btn"
                  title={
                    isSeries ? "Add to library" : "Add to library · watched it"
                  }
                  aria-label={
                    isSeries
                      ? `Add ${item.title} to library`
                      : `Add ${item.title} to library as watched`
                  }
                  aria-haspopup={isSeries ? "menu" : undefined}
                  aria-expanded={isSeries ? menuOpen : undefined}
                  onClick={() =>
                    isSeries ? setMenuOpen((v) => !v) : onAdd(item, "completed")
                  }
                  disabled={busy}
                >
                  {busy ? (
                    <span
                      className="spinner"
                      style={{ width: 14, height: 14 }}
                    />
                  ) : (
                    <Icon name="bookmark" size={15} />
                  )}
                </button>

                {isSeries &&
                  menuOpen &&
                  coords &&
                  createPortal(
                    <AnimatePresence>
                      <motion.div
                        ref={menuRef}
                        className="card-add-menu"
                        role="menu"
                        aria-label={`Add ${item.title}`}
                        style={{
                          position: "fixed",
                          left: coords.left,
                          top: coords.top,
                          bottom: coords.bottom,
                          width: coords.width,
                        }}
                        initial={
                          reduce ? false : { opacity: 0, y: 6, scale: 0.96 }
                        }
                        animate={
                          reduce ? undefined : { opacity: 1, y: 0, scale: 1 }
                        }
                        exit={
                          reduce ? undefined : { opacity: 0, y: 6, scale: 0.96 }
                        }
                        transition={{
                          duration: 0.16,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                      >
                        <button
                          type="button"
                          role="menuitem"
                          className="cam-opt cam-watched"
                          onClick={() => pick("completed")}
                        >
                          <span className="cam-ic" aria-hidden="true">
                            ✓
                          </span>
                          <span>
                            <b>Completed</b>
                            <small>Watched every episode</small>
                          </span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="cam-opt cam-planned"
                          onClick={() => pick("planned")}
                        >
                          <span className="cam-ic" aria-hidden="true">
                            ＋
                          </span>
                          <span>
                            <b>Plan to watch</b>
                            <small>Add it to your watchlist</small>
                          </span>
                        </button>
                        <Link
                          to={mediaHref(item)}
                          className="cam-opt cam-manual"
                          role="menuitem"
                          onClick={() => setMenuOpen(false)}
                        >
                          <span className="cam-ic" aria-hidden="true">
                            <Icon name="edit" size={12} />
                          </span>
                          <span>
                            <b>Add manually</b>
                            <small>Pick rating &amp; episode progress</small>
                          </span>
                        </Link>
                      </motion.div>
                    </AnimatePresence>,
                    document.body,
                  )}
              </span>
            )
          )}
        </div>
      </div>

      <div className="card-body">
        <Link to={mediaHref(item)}>
          <h3 className="card-title">{item.title}</h3>
        </Link>
        <div className="card-meta">
          {item.year && <span>{item.year}</span>}
          {item.year &&
            (entry?.rating ||
              item.runtime ||
              (type === "tv" && item.episodes)) && <span className="sep" />}
          {entry?.rating ? (
            <span className="lib-rating">
              <Icon name="star" size={11} solid /> {entry.rating}/10
            </span>
          ) : item.runtime ? (
            <span>{item.runtime}</span>
          ) : null}
          {!entry?.rating && type === "tv" && item.episodes ? (
            <>
              {item.runtime && <span className="sep" />}
              <span>{item.episodes} eps</span>
            </>
          ) : null}
        </div>
        {entry &&
          entry.mediaType !== "movie" &&
          entry.status === "watching" &&
          totalEpisodes > 0 && (
            <div className="lib-progress">
              <div className="track">
                <div
                  className="fill"
                  style={{
                    width: `${Math.min(100, (entry.progress / totalEpisodes) * 100)}%`,
                  }}
                />
              </div>
              <div className="label">
                Episode {entry.progress} of {totalEpisodes}
              </div>
            </div>
          )}
      </div>
    </article>
  );
}

/** Poster-shaped skeleton for loading states. */
export function CardSkeleton() {
  return <div className="skeleton skeleton-card" />;
}

export function RailSkeleton({ count = 8 }) {
  return (
    <div className="rail">
      {Array.from({ length: count }).map((_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
}

/** Small arrow link in section headers. */
export function SeeAll({ to, children = "View all" }) {
  return (
    <Link to={to} className="btn btn-ghost btn-sm">
      {children}
    </Link>
  );
}
