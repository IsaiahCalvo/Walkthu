"use client";

import React, { forwardRef } from "react";
import { navigateTo } from "./navigation";

export type LinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string | { pathname?: string; query?: Record<string, string | undefined>; hash?: string };
  replace?: boolean;
  prefetch?: boolean;
  scroll?: boolean;
};

function resolveHref(href: LinkProps["href"]): string {
  if (typeof href === "string") return href;
  const pathname = href.pathname ?? "";
  const query = href.query
    ? new URLSearchParams(
        Object.entries(href.query).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
      ).toString()
    : "";
  const hash = href.hash ? (href.hash.startsWith("#") ? href.hash : `#${href.hash}`) : "";
  return `${pathname}${query ? `?${query}` : ""}${hash}`;
}

const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(
  { href, replace, prefetch: _prefetch, scroll: _scroll, onClick, target, download, ...rest },
  ref,
) {
  const resolved = resolveHref(href);

  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      (target && target !== "_self") ||
      download !== undefined ||
      /^https?:\/\//i.test(resolved) ||
      resolved.startsWith("mailto:") ||
      resolved.startsWith("tel:")
    ) {
      return;
    }
    event.preventDefault();
    navigateTo(resolved, { replace });
  };

  return <a ref={ref} href={resolved} target={target} download={download} onClick={handleClick} {...rest} />;
});

export default Link;
