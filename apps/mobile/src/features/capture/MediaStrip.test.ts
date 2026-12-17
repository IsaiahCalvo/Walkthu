import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({}));
vi.mock("expo-video", () => ({}));
vi.mock("expo-status-bar", () => ({}));
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("@/components/SurveyIcon", () => ({}));
vi.mock("@/components/toastStore", () => ({}));
vi.mock("@/components/ModalHosts", () => ({}));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}) }));
vi.mock("@/theme", () => ({}));
vi.mock("lucide-react-native", () => ({}));
vi.mock("@/storage/localDatabase", () => ({}));

const { viewerSwipeTakes } = await import("./MediaStrip");

describe("viewerSwipeTakes", () => {
  it("swipes between photos sideways and closes on a drag down", () => {
    expect(viewerSwipeTakes({ dx: 40, dy: 5 }, false)).toBe(true);
    expect(viewerSwipeTakes({ dx: 2, dy: 40 }, false)).toBe(true);
    expect(viewerSwipeTakes({ dx: 10, dy: 10 }, false)).toBe(false);
  });
  it("leaves every drag to a video's own controls", () => {
    expect(viewerSwipeTakes({ dx: 80, dy: 0 }, true)).toBe(false);
    expect(viewerSwipeTakes({ dx: 0, dy: 90 }, true)).toBe(false);
  });
});
