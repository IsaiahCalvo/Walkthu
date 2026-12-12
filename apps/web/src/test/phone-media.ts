import { vi } from "vitest";
import { NARROW_DESK_MEDIA, PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";

/**
 * Stubs matchMedia with the suite's one phone rule (lib/phone-layout.ts):
 * `phone` answers PHONE_LAYOUT_MEDIA (the screen's short side under 600 px),
 * `narrowDesk` answers NARROW_DESK_MEDIA (a desktop window too narrow for a
 * side panel, or Home's second pane). Every other query is false.
 */
export function stubPhoneMedia(phone: boolean, { narrowDesk = false }: { narrowDesk?: boolean } = {}) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query === PHONE_LAYOUT_MEDIA ? phone : query === NARROW_DESK_MEDIA ? narrowDesk : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}
