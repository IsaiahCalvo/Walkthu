import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { STORE_METHODS } from "@walkthrough/shared";

vi.mock("expo", () => ({ requireOptionalNativeModule: () => null }));

import { answerStore, onStoreChange, phoneStore } from "./shellStore";

const ask = { v: 1, type: "store", id: "store-1", method: "info", args: { ids: ["p"] } } as const;

describe("the App Store for the web screens (KAL-1087)", () => {
  it("passes a question on and hands back what the phone said", async () => {
    const run = vi.fn(async () => ({ result: { country: "USA" } }));
    expect(await answerStore(ask, { run })).toEqual({ v: 1, type: "store-result", id: "store-1", result: { country: "USA" }, failed: null });
    expect(run).toHaveBeenCalledExactlyOnceWith("info", { ids: ["p"] });
  });

  it("hands back the phone's own words when it can't, and never leaves the page waiting", async () => {
    expect(await answerStore(ask, { run: async () => ({ failed: "Not for sale." }) })).toMatchObject({ result: null, failed: "Not for sale." });
    expect(await answerStore(ask, { run: async () => { throw new Error("native"); } })).toMatchObject({ result: null, failed: "The App Store couldn’t do that." });
    expect(await answerStore(ask, null)).toMatchObject({ result: null, failed: "The App Store couldn’t do that." });
  });

  it("listens for a change, and stops", () => {
    const remove = vi.fn();
    const addListener = vi.fn(() => ({ remove }));
    const heard = vi.fn();
    onStoreChange(heard, { addListener })();
    expect(addListener).toHaveBeenCalledWith("change", heard);
    expect(remove).toHaveBeenCalledOnce();
    expect(phoneStore).toBeNull();
    expect(() => onStoreChange(heard)()).not.toThrow();
  });

  it("has a native side that answers every method the page may ask", () => {
    const swift = readFileSync(new URL("../../../modules/kalvoe-store/ios/KalvoeStore.swift", import.meta.url).pathname, "utf8");
    expect([...swift.matchAll(/case "(\w+)": return/g)].map((m) => m[1]).sort()).toEqual([...STORE_METHODS].sort());
    const config = JSON.parse(readFileSync(new URL("../../../modules/kalvoe-store/expo-module.config.json", import.meta.url).pathname, "utf8"));
    expect(config).toEqual({ platforms: ["apple"], apple: { modules: ["KalvoeStoreModule"] } });
  });
});
