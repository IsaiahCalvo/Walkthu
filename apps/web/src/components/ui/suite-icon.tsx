import type { CSSProperties } from "react";
import { iconTrash, type SuiteIconShape } from "@/vendor/survey-look/suiteIcons";

/**
 * React writes the shapes again whenever this object is a new one, even with
 * the same words in it. A press that makes the screen draw again (it takes the
 * focus from a field, say) would then lose the shape under the finger, and the
 * browser drops the click. One object per icon keeps the shapes in place.
 */
const markup = new Map<string, { __html: string }>();
function shapesOf(body: string) {
  let shapes = markup.get(body);
  if (!shapes) markup.set(body, (shapes = { __html: body }));
  return shapes;
}

/** Every trash can is red, as Survey's (globals.css), whoever draws it. */
const classOf = (icon: SuiteIconShape, className?: string) =>
  icon === iconTrash ? `${className ?? ""} app-trash-icon`.trim() : className;

/**
 * One of Survey's icons, drawn from the file all three apps share
 * (vendor/survey-look/suiteIcons.js, KAL-1023). Never type a shared icon's
 * path into Walkthru: change Survey's Icons.jsx, then copy the file with
 * scripts/sync-survey-look.mjs.
 */
export function SuiteIcon({
  icon,
  size,
  className,
  style,
  ...data
}: {
  icon: SuiteIconShape;
  /** Pixels; left out, the caller's CSS sizes it. */
  size?: number;
  className?: string;
  style?: CSSProperties;
  [data: `data-${string}`]: string | undefined;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox={icon.box}
      fill="none"
      className={classOf(icon, className)}
      style={style}
      {...data}
      dangerouslySetInnerHTML={shapesOf(icon.body)}
    />
  );
}

/** The same icon's shapes alone, for a caller that draws its own 24-unit <svg>. */
export function suiteGlyph(icon: SuiteIconShape) {
  return <g className={classOf(icon)} dangerouslySetInnerHTML={shapesOf(icon.body)} />;
}
