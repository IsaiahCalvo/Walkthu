// @vitest-environment jsdom

import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { whenNear } from "./far-page";

type Props = {
  annotations: readonly AnnotationRecord[];
  selectedAnnotationIds: ReadonlySet<string>;
  liveStroke: unknown;
  activeTool: string;
};

const mark = (id: string) => ({ id }) as AnnotationRecord;
const a = mark("a");

function setUp() {
  const drawn = vi.fn();
  let tell: (inUse: boolean) => void = () => {};
  const Page = whenNear(function Page(props: Props & { onInUse: (inUse: boolean) => void }) {
    tell = props.onInUse;
    drawn(props.activeTool);
    return null;
  });
  const first: Props = { annotations: [a], selectedAnnotationIds: new Set(), liveStroke: null, activeTool: "select" };
  const view = render(<Page {...first} />);
  drawn.mockClear();
  return {
    drawn,
    near: (inUse: boolean) => act(() => tell(inUse)),
    give: (change: Partial<Props>) => view.rerender(<Page {...first} {...change} />),
  };
}

describe("a page of marks out of sight", () => {
  it("does not draw again when the tool changes", () => {
    const { drawn, give } = setUp();
    give({ activeTool: "pen" });
    expect(drawn).not.toHaveBeenCalled();
  });

  it("takes the tool in use when it comes near, and follows it from then on", () => {
    const { drawn, near, give } = setUp();
    give({ activeTool: "pen" });
    near(true);
    expect(drawn).toHaveBeenLastCalledWith("pen");
    give({ activeTool: "eraser" });
    expect(drawn).toHaveBeenLastCalledWith("eraser");
  });

  it("draws again when its own marks change, not when only their list is new", () => {
    const { drawn, give } = setUp();
    give({ annotations: [a] });
    expect(drawn).not.toHaveBeenCalled();
    give({ annotations: [a, mark("b")] });
    expect(drawn).toHaveBeenCalledTimes(1);
  });

  it("draws while one of its marks is picked, and once more when it is let go", () => {
    const { drawn, give } = setUp();
    give({ selectedAnnotationIds: new Set(["elsewhere"]) });
    expect(drawn).not.toHaveBeenCalled();
    give({ selectedAnnotationIds: new Set(["a"]) });
    expect(drawn).toHaveBeenCalledTimes(1);
    give({});
    expect(drawn).toHaveBeenCalledTimes(2);
  });

  it("draws the stroke being made on it", () => {
    const { drawn, give } = setUp();
    give({ liveStroke: { pageKey: "p" } });
    expect(drawn).toHaveBeenCalledTimes(1);
  });
});
