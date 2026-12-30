/** Decorative: the name is always shown next to it. */
export function Avatar({ name, url }: { name: string; url: string | null }) {
  const className = 'size-12 shrink-0 rounded-full';
  if (url) return <img src={url} alt="" loading="lazy" className={`${className} object-cover`} />;
  return (
    <span aria-hidden className={`${className} flex items-center justify-center bg-slate-200 font-semibold text-slate-700`}>
      {[...name][0]?.toUpperCase()}
    </span>
  );
}
