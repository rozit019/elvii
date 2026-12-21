import { forwardRef } from 'react';
import Icon from './Icon.jsx';

/** The big home-page search bar. */
const SearchBar = forwardRef(function SearchBar(
  { value, onChange, onSubmit, placeholder = 'Search movies, shows, anime…', autoFocus = false, size = 'lg' },
  ref
) {
  return (
    <div className="search-bar" role="search">
      <Icon name="search" size={size === 'lg' ? 21 : 18} color="var(--faint)" style={{ flexShrink: 0 }}  />
      <input
        ref={ref}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label="Search movies, shows and anime"
        autoFocus={autoFocus}
        autoComplete="off"
        spellCheck="false"
        enterKeyHint="search"
      />
      {value && (
        <button type="button" className="search-clear" onClick={() => onChange('')} aria-label="Clear search">
          <Icon name="cross-small" size={15}  />
        </button>
      )}
      <button type="button" className="btn btn-primary" style={{ borderRadius: 15, padding: '11px 20px' }} onClick={() => onSubmit?.(value)}>
        <Icon name="search" size={16} />
        <span className="hidden-mobile">Search</span>
      </button>
    </div>
  );
});

export default SearchBar;
