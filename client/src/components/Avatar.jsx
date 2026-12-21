/** Renders an image avatar (http(s) URL or site-relative path), an emoji, or a fallback icon. */
export default function Avatar({
  avatar,
  size = "sm",
  className = "",
  alt = "",
}) {
  const isImage =
    typeof avatar === "string" &&
    (/^(https?:)?\/\//.test(avatar) ||
      /^\/(?!\/)/.test(avatar) || // site-relative like /avatars/avatar-01.png
      /\.(png|jpe?g|webp|gif|svg|avif)(\?.*)?$/i.test(avatar));
  return (
    <span className={`avatar avatar-${size} ${className}`} aria-hidden={!alt}>
      {isImage ? (
        <img src={avatar} alt={alt} loading="lazy" />
      ) : avatar ? (
        avatar
      ) : (
        <Icon name="user" size={size === "sm" ? 15 : 20} />
      )}
    </span>
  );
}
