// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, expect, it } from "vitest";
import { navigateTo, SpaRouterProvider, usePathname } from "./navigation";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

function Alias() {
  useEffect(() => navigateTo("/there", { replace: true }), []);
  return <p>Loading…</p>;
}
function Page() {
  return usePathname() === "/here" ? <Alias /> : <p>Arrived</p>;
}

it("follows a page that moves on in its own first effect", () => {
  window.history.replaceState(null, "", "/here");
  render(<SpaRouterProvider><Page /></SpaRouterProvider>);
  expect(screen.getByText("Arrived")).toBeTruthy();
});
