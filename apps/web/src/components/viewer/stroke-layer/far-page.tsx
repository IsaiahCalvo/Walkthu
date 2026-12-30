"use client";

import { Component, type ComponentType, useCallback, useState } from "react";
import type { AnnotationRecord } from "@/lib/walkthroughs";

type FarPageProps = {
  annotations: readonly AnnotationRecord[];
  selectedAnnotationIds: ReadonlySet<string>;
  liveStroke: unknown;
};

/** What a page out of sight still has to follow. The tool and its look can wait. */
const FOLLOWED = [
  "annotations", "scaleRecord", "defaultScale", "nudgePreview", "canSelect", "canMutate",
  "isActivePage", "pageNumber", "pagesShown", "walkthroughId",
];

const same = (a: unknown, b: unknown) =>
  Object.is(a, b) ||
  (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => item === b[index]));

class Held<P extends object> extends Component<{ Page: ComponentType<P>; page: P; far: boolean }> {
  shouldComponentUpdate(next: Readonly<{ page: P; far: boolean }>) {
    if (!next.far || !this.props.far) return true;
    const was = this.props.page as Record<string, unknown>;
    const is = next.page as Record<string, unknown>;
    return FOLLOWED.some((key) => !same(was[key], is[key]));
  }

  render() {
    const { Page, page } = this.props;
    return <Page {...page} />;
  }
}

/**
 * A set can hold hundreds of pages, and each has its own layer of marks. Every
 * change of tool, pick or colour drew them all again. One that is out of sight,
 * with nothing picked or half drawn on it, waits until it is near.
 */
export function whenNear<P extends FarPageProps>(Page: ComponentType<P & { onInUse: (inUse: boolean) => void }>) {
  return function PageWhenNear(props: P) {
    const [inUse, setInUse] = useState(false);
    const onInUse = useCallback((next: boolean) => setInUse(next), []);
    const picked = props.selectedAnnotationIds.size > 0 &&
      props.annotations.some(({ id }) => props.selectedAnnotationIds.has(id));
    return (
      <Held
        Page={Page as ComponentType<object>}
        page={{ ...props, onInUse }}
        far={!inUse && !picked && props.liveStroke === null}
      />
    );
  };
}
