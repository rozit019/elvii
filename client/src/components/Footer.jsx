import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <span>
          © {new Date().getFullYear()} Elvi — your movies, shows &amp; anime in one place.
        </span>
        <span className="row gap-6" style={{ flexWrap: 'wrap' }}>
          <span>Metadata by</span>
          <a href="https://www.imdb.com" target="_blank" rel="noreferrer" >IMDb</a>
          <span>·</span>
          <a href="https://anilist.co" target="_blank" rel="noreferrer" >AniList</a>
          <span>·</span>
          <span className="row gap-6">
            Built with <Icon name="heart" size={12} solid style={{ color: "var(--rose)" }}  /> for storytellers
          </span>
        </span>
      </div>
    </footer>
  );
}
