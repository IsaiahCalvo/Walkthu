import { expect, it } from "vitest";
import { documentListCsv } from "./document-list-csv";

it("exports just the list fields in view order, escaping formulas and quotes", () => {
  const first = {
    name: 'Hall "B", west', project: { name: " =3+3" }, address: "123 Main\nStreet",
    updated_at: "2026-12-14", size_bytes: 0, thumbnail: { signedUrl: "private" },
  };
  const second = { name: "+A", updated_at: "2026-11-20", address: null };
  expect(documentListCsv([first, second])).toBe(
    "\uFEFFFile,Project,Last edited,Size (bytes),Address\r\n" +
    '"Hall ""B"", west",\' =3+3,2026-12-14,0,"123 Main\nStreet"\r\n' +
    "'+A,,2026-11-20,,\r\n",
  );
});
