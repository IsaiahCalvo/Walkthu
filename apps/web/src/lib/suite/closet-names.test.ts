import { describe, expect, it } from "vitest";
import { isClosetName } from "./closet-names";

// Plot's test/kal-1010-walk-closets.test.ts keeps the same names.
describe("isClosetName", () => {
  it.each(["MDF", "idf", " IDF 2 ", "IDF-2A", "IDF #3", "IDF 1.2", "MDF/IDF", "MDF Room", "IT closet 3", "Network room", "Server Room B"])(
    "takes %s for a closet", (name) => expect(isClosetName(name)).toBe(true),
  );
  it.each(["", "Closet", "Janitor closet", "Move the IDF", "IDF 2 door", "Camera by MDF", "Server"])(
    "leaves %s alone", (name) => expect(isClosetName(name)).toBe(false),
  );
});
