import { useState } from 'react';
import Icon from './Icon.jsx';
import { useLocation } from 'react-router-dom';

// Well-known posters, straight from the public metahub image service.
const POSTER_IDS = ['tt0903747', 'tt1375666', 'tt0468569', 'tt0816692'];

/** Decorative left panel for the auth pages: gradient art + a strip of posters. */
export default function AuthArt({ title, text }) {
  const { pathname } = useLocation();
  // Keyed on the route so navigating between /login and /register retries the images.
  const [failed, setFailed] = useState(false);

  return (
    <div className="auth-art" key={pathname}>
      <div className="eyebrow" style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
        <Icon name="star" size={12} solid color="var(--rose)"  /> Elvi · Your watch journal
      </div>
      <h2>{title}</h2>
      <p>{text}</p>

      {!failed && (
        <div className="auth-poster-strip" aria-hidden="true">
          {POSTER_IDS.map((id) => (
            <div className="strip-card" key={id}>
              <img
                src={`https://images.metahub.space/poster/medium/${id}/img`}
                alt=""
                loading="lazy"
                onError={() => setFailed(true)}
              />
            </div>
          ))}
        </div>
      )}

      <div className="row gap-16 wrap" style={{ marginTop: 26, fontSize: 13, color: 'var(--muted)', fontWeight: 600 }}>
        <span className="row gap-6">🎬 Movies</span>
        <span className="row gap-6">📺 TV Shows</span>
        <span className="row gap-6">🌸 Anime</span>
        <span className="row gap-6">📊 Taste analytics</span>
      </div>
    </div>
  );
}
