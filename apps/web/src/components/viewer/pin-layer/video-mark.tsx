/** The play mark on a video's small picture. */
export function VideoMark() {
  return (
    <span className="pointer-events-none absolute inset-0 grid place-items-center text-white">
      {/* The dark circle keeps the triangle in sight on a bright frame. */}
      <span className="grid h-8 w-8 place-items-center rounded-full bg-black/60">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden><path d="M8 5v14l11-7z" /></svg>
      </span>
    </span>
  );
}
