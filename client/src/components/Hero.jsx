import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { Link } from 'react-router-dom';
import { formatScore, mediaHref, typeBadge } from '../lib/format.js';

/** Auto-rotating spotlight carousel for the home page — image panel + content panel. */
export default function Hero({ items = [], inLibrary = () => false, onAdd, adding }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const timer = useRef(null);

  const count = items.length;
  const go = useCallback((n) => setIndex(((n % count) + count) % count), [count]);

  useEffect(() => {
    if (count < 2 || paused) return undefined;
    timer.current = setInterval(() => setIndex((i) => (i + 1) % count), 7000);
    return () => clearInterval(timer.current);
  }, [count, paused]);

  useEffect(() => {
    if (index >= count) setIndex(0);
  }, [count, index]);

  if (!count) return null;
  const item = items[index];
  const art = item.backdrop || item.poster;

  return (
    <section
      className="hero"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label="Featured titles"
    >
      <div className="hero-art" key={item.id}>
        {art ? (
          <img src={art} alt="" onError={(e) => { e.currentTarget.style.opacity = '0'; }} />
        ) : (
          <div className="hero-backdrop" />
        )}
      </div>

      <div className="hero-content">
        <div className="hero-badges">
          <span className="badge">
            <Icon name="star" size={11} solid  /> Spotlight #{index + 1}
          </span>
          <span className={`badge badge-${item.mediaType}`}>{typeBadge(item.mediaType)}</span>
          {item.score != null && (
            <span className="badge badge-score">
              <Icon name="star" size={11} solid  /> {formatScore(item.score)} {item.scoreSource}
            </span>
          )}
        </div>

        <h1 className="hero-title">{item.title}</h1>

        <div className="hero-meta">
          {item.year && <span>{item.year}</span>}
          {item.year && item.genres?.length > 0 && <span className="sep" />}
          {item.genres?.slice(0, 3).map((g, i) => (
            <span key={g}>
              {g}
              {i < Math.min(3, item.genres.length) - 1 ? ',' : ''}
            </span>
          ))}
          {(item.runtime || item.episodes) && <span className="sep" />}
          {item.runtime && <span>{item.runtime}</span>}
          {!item.runtime && item.episodes ? <span>{item.episodes} episodes</span> : null}
        </div>

        <p className="hero-desc">{item.synopsis || 'A title worth adding to your vault.'}</p>

        <div className="hero-actions">
          <Link to={mediaHref(item)} className="btn btn-primary btn-lg">
            <Icon name="info" size={16}  /> View details
          </Link>
          {inLibrary(item) ? (
            <span className="btn btn-ghost btn-lg" style={{ color: 'var(--green)' }}>
              <Icon name="check" size={16}  /> In your vault
            </span>
          ) : (
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => onAdd?.(item)} disabled={adding === item.id}>
              {adding === item.id ? <span className="spinner dark" /> : <Icon name="bookmark" size={16}  />}
              Add to vault
            </button>
          )}
        </div>

        {count > 1 && (
          <div className="hero-dots" role="tablist" aria-label="Choose slide">
            {items.map((it, i) => (
              <button
                key={it.id}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={`Show ${it.title}`}
                className={`hero-dot ${i === index ? 'active' : ''}`}
                onClick={() => go(i)}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function HeroSkeleton() {
  return (
    <section className="hero">
      <div className="hero-art skeleton" style={{ borderRadius: 0 }} />
      <div className="hero-content">
        <div className="skeleton" style={{ width: 150, height: 22, marginBottom: 16 }} />
        <div className="skeleton" style={{ width: '70%', height: 40, marginBottom: 14 }} />
        <div className="skeleton" style={{ width: '45%', height: 16, marginBottom: 18 }} />
        <div className="skeleton" style={{ width: '92%', height: 66, marginBottom: 24 }} />
        <div className="row gap-8">
          <div className="skeleton" style={{ width: 130, height: 44, borderRadius: 12 }} />
          <div className="skeleton" style={{ width: 130, height: 44, borderRadius: 12 }} />
        </div>
      </div>
    </section>
  );
}
