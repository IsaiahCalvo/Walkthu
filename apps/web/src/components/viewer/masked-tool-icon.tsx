import { toolIconMask } from "./survey-tool-icons";

/** A glyph drawn from its svg file in the ink around it. */
export function MaskedToolIcon({
  src,
  className = "h-5 w-5",
}: {
  src: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-mask-icon=""
      className={`block bg-current ${className}`}
      style={{
        mask: toolIconMask(src),
        maskMode: "alpha",
        WebkitMask: toolIconMask(src),
      }}
    />
  );
}
