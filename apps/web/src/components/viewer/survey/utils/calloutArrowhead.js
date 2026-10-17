// Ported verbatim from Survey/src/utils/lineRenderHelpers.js.
import { ARROWHEAD_STYLES } from '../components/Callout/types.js';
export function buildArrowheadRenderSpec(style, tipX, tipY, angleDeg, color, sw, options = {}) {
  if (style === ARROWHEAD_STYLES.NONE || style == null) {
    return { kind: 'none' };
  }
  // Interior colour (PDF /IC, ruled 2026-09-04): Circle, Diamond and Square
  // endings are FILLED with it when the file carries one, hollow otherwise.
  const interiorFill = typeof options?.fill === 'string' && options.fill && options.fill !== 'transparent'
    ? options.fill : 'none';
  // UX: Head-size formula floors at 8 (not 12) to preserve pre-Phase-15 arrow
  // visuals per UI-SPEC §D. Stroke-width floor of 2 on the 5 non-SOLID_TRIANGLE
  // styles ensures visibility on 1px lines (lifted from legacy PAL createArrowhead).
  const headSize = Math.max(8, sw * 3);
  const strokeWidth = Math.max(2, sw);
  const angleRad = (angleDeg * Math.PI) / 180;
  const transform = `translate(${tipX},${tipY}) rotate(${angleDeg})`;

  // Shared imperative args embedded on every spec — useful for tests that want
  // to re-derive geometry without duplicating the inputs.
  const shared = { tipX, tipY, angleDeg, color, sw };

  switch (style) {
    case ARROWHEAD_STYLES.SOLID_TRIANGLE:
      return {
        kind: 'solidTriangle',
        ...shared,
        polygon: {
          points: `${-headSize / 3},${-headSize / 2} ${headSize * 2 / 3},0 ${-headSize / 3},${headSize / 2}`,
          fill: color,
          transform,
        },
      };
    case ARROWHEAD_STYLES.OPEN_TRIANGLE:
      return {
        kind: 'openTriangle',
        ...shared,
        polygon: {
          points: `${-headSize / 3},${-headSize / 2} ${headSize * 2 / 3},0 ${-headSize / 3},${headSize / 2}`,
          fill: 'none',
          stroke: color,
          strokeWidth,
          strokeLinejoin: 'round',
          transform,
        },
      };
    case ARROWHEAD_STYLES.OPEN_CIRCLE:
      return {
        kind: 'openCircle',
        ...shared,
        circle: {
          cx: tipX,
          cy: tipY,
          r: headSize / 2,
          fill: interiorFill,
          stroke: color,
          strokeWidth,
        },
      };
    case ARROWHEAD_STYLES.V_SHAPE: {
      // UX: V-shape has 30° half-spread off the line axis — reads as a lighter,
      // sharper arrowhead. Lifted from legacy PAL createArrowhead V_SHAPE branch.
      const armLength = headSize;
      const armSpread = Math.PI / 6; // 30°
      const arm1X = tipX - armLength * Math.cos(angleRad - armSpread);
      const arm1Y = tipY - armLength * Math.sin(angleRad - armSpread);
      const arm2X = tipX - armLength * Math.cos(angleRad + armSpread);
      const arm2Y = tipY - armLength * Math.sin(angleRad + armSpread);
      return {
        kind: 'vShape',
        ...shared,
        polyline: {
          points: `${arm1X},${arm1Y} ${tipX},${tipY} ${arm2X},${arm2Y}`,
          fill: 'none',
          stroke: color,
          strokeWidth,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
      };
    }
    case ARROWHEAD_STYLES.HORIZONTAL_LINE: {
      // UX: Perpendicular tick at the tip — reads as a "stop" or
      // "measurement end" marker. Half-length = headSize/2 on each side of the
      // tip along the +90° perpendicular direction.
      const halfL = headSize / 2;
      const perp = angleRad + Math.PI / 2;
      return {
        kind: 'horizontalLine',
        ...shared,
        line: {
          x1: tipX + halfL * Math.cos(perp),
          y1: tipY + halfL * Math.sin(perp),
          x2: tipX - halfL * Math.cos(perp),
          y2: tipY - halfL * Math.sin(perp),
          stroke: color,
          strokeWidth,
          strokeLinecap: 'round',
        },
      };
    }
    case ARROWHEAD_STYLES.DIAMOND: {
      // PDF /LE Diamond: a rhombus centred on the endpoint, oriented along the
      // line, spanning headSize tip-to-tip (same footprint as the open circle).
      // Drawn hollow in the stroke colour; the shaft stops at its near vertex.
      const half = headSize / 2;
      return {
        kind: 'diamond',
        ...shared,
        polygon: {
          points: `${half},0 0,${half} ${-half},0 0,${-half}`,
          fill: interiorFill,
          stroke: color,
          strokeWidth,
          strokeLinejoin: 'round',
          transform,
        },
      };
    }
    case ARROWHEAD_STYLES.SQUARE: {
      // PDF /LE Square: a square centred on the endpoint, sides along and
      // across the line, headSize wide; filled with the interior colour if any.
      const half = headSize / 2;
      return {
        kind: 'square',
        ...shared,
        polygon: {
          points: `${-half},${-half} ${half},${-half} ${half},${half} ${-half},${half}`,
          fill: interiorFill,
          stroke: color,
          strokeWidth,
          strokeLinejoin: 'round',
          transform,
        },
      };
    }
    case ARROWHEAD_STYLES.SLASH: {
      // PDF /LE Slash: a short stroke crossing the endpoint, 30° clockwise
      // from the perpendicular (PDF 32000 §12.5.6.7), headSize long.
      const halfL = headSize / 2;
      const dir = angleRad + Math.PI / 2 + Math.PI / 6;
      return {
        kind: 'slash',
        ...shared,
        line: {
          x1: tipX + halfL * Math.cos(dir),
          y1: tipY + halfL * Math.sin(dir),
          x2: tipX - halfL * Math.cos(dir),
          y2: tipY - halfL * Math.sin(dir),
          stroke: color,
          strokeWidth,
          strokeLinecap: 'round',
        },
      };
    }
    default:
      return { kind: 'none' };
  }
}
