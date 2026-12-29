import { expect, it } from "vitest";
import { documentListCsv } from "./document-list-csv";

it("exports just the list fields in view order, escaping formulas and quotes", () => {
  const first = {
    name: 'Hall "B", west', project: { name: " =3+3" }, address: "123 Main\nStreet",
    updated_at: "2026-12-14T12:00:00.123456+00:00", created_at: "2026-12-13T12:00:00+00:00", labels: ["Red", "Blue"], size_bytes: 0, thumbnail: { signedUrl: "private" },
  };
  const second = { name: "+A", updated_at: "2026-11-20", address: null };
  expect(documentListCsv([first, second])).toBe(
    "\uFEFFFile,Labels,Project,Uploaded,Last edited,Size (bytes),Address\r\n" +
    '"Hall ""B"", west",Red; Blue,\' =3+3,2026-12-13,2026-12-14,0,"123 Main\nStreet"\r\n' +
    "'+A,,,,2026-11-20,,\r\n",
  );
});
