import { describe, expect, it } from "vitest";
import { accessCountWords, ownerWords } from "./share-access-rows";

describe("Document access words", () => {
  it("counts one and many as Survey does", () => {
    expect(accessCountWords(1, 0, 1)).toBe("1 member · 0 pending · 1 share link");
    expect(accessCountWords(3, 2, 0)).toBe("3 members · 2 pending · 0 share links");
    expect(accessCountWords(3, 0, null)).toBe("3 members · 0 pending");
  });

  it("names the owner by what is known", () => {
    const owner = { id: "o", name: null, email: null, you: false };
    expect(ownerWords(owner)).toEqual({ primary: "Owner", secondary: "" });
    expect(ownerWords({ ...owner, email: "a@x.test" })).toEqual({ primary: "a@x.test", secondary: "" });
    expect(ownerWords({ ...owner, name: "Pat", email: "a@x.test" })).toEqual({ primary: "Pat", secondary: "a@x.test" });
  });
});
