/**
 * Flaticon Uicons wrapper.
 *
 * Renders a Flaticon "regular rounded" glyph as a font icon. Shipped with
 * @flaticon/flaticon-uicons, so no network request is needed at runtime.
 *
 *   <Icon name="star" size={14} />
 *   <Icon name="heart" solid />          → filled (fi-sr-heart)
 *   <Icon name="flame" size={16} color="var(--accent)" />
 */
export default function Icon({ name, size = 16, solid = false, color, className = '', style, ...rest }) {
  const base = solid ? 'fi-sr-' : 'fi-rr-';
  return (
    <i
      aria-hidden="true"
      className={`fi ${base}${name} ${className}`.trim()}
      style={{ fontSize: size, lineHeight: 1, display: 'inline-block', ...(color ? { color } : null), ...style }}
      {...rest}
    />
  );
}
