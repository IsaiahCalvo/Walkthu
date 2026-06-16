'use client';

import * as React from 'react';

/**
 * Walkthrough logo — web (Next.js App Router / React 19 / Tailwind 4).
 *
 * The symbol is inline SVG so it inherits `currentColor` from your theme.
 * Place it anywhere that sets a text color (it works on --bg-canvas in light
 * or dark automatically). The accent reads from the `--wt-accent` CSS var,
 * falling back to the brand terracotta — set that var in your theme to retint.
 *
 *   :root        { --wt-accent: #e07a5e; }   // already the default
 *   .dark        { --wt-accent: #f3a98e; }   // optional: brighter on dark
 *
 * Usage:
 *   <WalkthroughLogo />                       // symbol + wordmark
 *   <WalkthroughLogo variant="symbol" />      // symbol only
 *   <WalkthroughLogo className="text-fg-muted h-6" />
 */

type Variant = 'lockup' | 'symbol';

export interface WalkthroughLogoProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** "lockup" = symbol + wordmark (default), "symbol" = mark only */
  variant?: Variant;
  /** Pixel size of the symbol; the wordmark scales with it. Default 28. */
  size?: number;
}

export function WalkthroughSymbol({
  size = 28,
  className,
  title = 'Walkthrough',
  ...rest
}: { size?: number; className?: string; title?: string } & React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 160 160"
      width={size}
      height={size}
      fill="none"
      role="img"
      aria-label={title}
      className={className}
      style={{ flexShrink: 0 }}
      {...rest}
    >
      <g stroke="currentColor" strokeOpacity={0.14} strokeWidth={1.5}>
        <line x1="40" y1="40" x2="120" y2="120" />
        <line x1="120" y1="40" x2="40" y2="120" />
        <line x1="80" y1="40" x2="80" y2="120" />
        <line x1="40" y1="80" x2="120" y2="80" />
      </g>
      <g fill="currentColor">
        <circle cx="40" cy="40" r="4" />
        <circle cx="80" cy="40" r="4" />
        <circle cx="120" cy="40" r="4" />
        <circle cx="40" cy="80" r="4" />
        <circle cx="120" cy="80" r="4" />
        <circle cx="40" cy="120" r="4" />
        <circle cx="80" cy="120" r="4" />
        <circle cx="120" cy="120" r="4" />
      </g>
      <circle
        cx="80"
        cy="80"
        r="14"
        fill="none"
        stroke="var(--wt-accent, #e07a5e)"
        strokeWidth="1.2"
        opacity="0.6"
      />
      <circle cx="80" cy="80" r="7" fill="var(--wt-accent, #e07a5e)" />
    </svg>
  );
}

export function WalkthroughLogo({
  variant = 'lockup',
  size = 28,
  className,
  ...rest
}: WalkthroughLogoProps) {
  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: size * 0.36,
        color: 'currentColor',
        lineHeight: 1,
      }}
      {...rest}
    >
      <WalkthroughSymbol size={size} />
      {variant === 'lockup' && (
        <span
          style={{
            fontWeight: 600,
            fontSize: size * 0.72,
            letterSpacing: '-0.03em',
            // Inherits your app's font (set Geist on a parent). Falls back gracefully.
            fontFamily:
              'var(--font-geist, Geist), system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
          }}
        >
          Walkthrough
        </span>
      )}
    </span>
  );
}

export default WalkthroughLogo;
