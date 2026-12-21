import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import PageHero from '../components/PageHero.jsx';

export default function NotFound() {
  return (
    <div className="page">
      <PageHero className="phero-404">
        <div className="phero-eyebrow">
          <Icon name="film" size={12} /> Lost reel
        </div>
        <h1>
          This scene was <span className="gradient-text">cut</span>.
        </h1>
        <p>The page you&rsquo;re looking for isn&rsquo;t in the Elvi vault. Let&rsquo;s get you back to something worth watching.</p>
      </PageHero>

      <div className="container sky-body" style={{ marginTop: -64, position: 'relative', zIndex: 9 }}>
        <div className="empty">
          <div className="empty-icon" style={{ fontSize: 30 }}>
            🎬
          </div>
          <h3 style={{ fontSize: 24 }}>404 — page not found</h3>
          <p>Check the link, or head back to a page that exists.</p>
          <div className="row gap-10 wrap" style={{ justifyContent: 'center' }}>
            <Link to="/" className="btn btn-primary">
              <Icon name="home" size={16} /> Go home
            </Link>
            <Link to="/search" className="btn btn-ghost">
              <Icon name="search" size={16}  /> Search titles
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
