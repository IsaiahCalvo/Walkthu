// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { NodePin } from "@/components/upload/templates/node-pin";
import { DockTile } from "@/components/viewer/node-dock-tile";

afterEach(cleanup);

const look = { color: "#0891b2", fill: "#ffffff", textColor: null, glyph: "D", name: "Door" };

function Both({ url }: { url: string }) {
  return (
    <>
      <NodePin type={{ ...look, iconUrl: url, iconMode: "fullbleed" }} />
      <DockTile
        label="Door"
        title="Door"
        ringColor={look.color}
        fillColor={look.fill}
        iconUrl={url}
        iconMode="fullbleed"
        glyphText="DR"
        active={false}
        onClick={() => {}}
      />
    </>
  );
}

it("a Category picture that can't be loaded gives way to the letters everywhere, until the internet is back", () => {
  const { container, queryByText } = render(<Both url="https://files.test/door.png" />);
  expect(container.querySelectorAll("img")).toHaveLength(2);
  fireEvent.error(container.querySelector("img")!);
  expect(container.querySelectorAll("img")).toHaveLength(0);
  expect(queryByText("D")).toBeTruthy();
  expect(queryByText("DR")).toBeTruthy();
  act(() => { window.dispatchEvent(new Event("online")); });
  expect(container.querySelectorAll("img")).toHaveLength(2);
});
