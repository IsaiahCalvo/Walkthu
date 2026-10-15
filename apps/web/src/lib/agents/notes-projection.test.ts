import { describe, expect, it } from "vitest";
import { NOTES_ENGINE_VERSION, parseNotesDocument } from "@walkthrough/shared";
import { projectAgentNotesContent } from "./notes-projection";

const canvas = (overrides: Record<string, unknown> = {}) => JSON.stringify({
  type: "walkthru-notes",
  version: 1,
  engine: "blocksuite",
  engineVersion: NOTES_ENGINE_VERSION,
  update: "AQID",
  summary: { text: "Site notes\nInspect the ceiling; clearance <30 mm", blockCount: 3, shapeCount: 2 },
  ...overrides,
});

describe("agent Notes projection", () => {
  it("returns canvas semantics and counts without its binary update or preserved legacy content", () => {
    const projected = projectAgentNotesContent(canvas({ legacyContent: "private preserved document" }));
    expect(projected).toEqual({
      text: "Site notes\nInspect the ceiling; clearance <30 mm",
      content: { kind: "canvas", version: 1, blockCount: 3, shapeCount: 2 },
    });
    expect(JSON.stringify(projected)).not.toContain("AQID");
    expect(JSON.stringify(projected)).not.toContain("private preserved document");
  });

  it("reads legacy table and text content without image sources, link attributes or arbitrary JSON fields", () => {
    const projected = projectAgentNotesContent(JSON.stringify({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Roof inspection", marks: [{ type: "link", attrs: { href: "https://storage.test/private?token=secret" } }] }] },
        { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "Repair flashing" }] }] }] }] },
        { type: "image", attrs: { src: "data:image/png;base64,private-image", alt: "private alt" } },
      ],
      owner_token: "private owner token",
    }));
    expect(projected.text).toContain("Roof inspection");
    expect(projected.text).toContain("Repair flashing");
    const output = JSON.stringify(projected);
    for (const privateValue of ["private-image", "storage.test", "secret", "private alt", "private owner token"]) {
      expect(output).not.toContain(privateValue);
    }
    expect(projected.content.kind).toBe("legacy");
  });

  it("omits links and recognizable credentials from semantic text", () => {
    const projected = projectAgentNotesContent(canvas({
      summary: {
        text: "Inspect ceiling https://storage.test/object?token=private-url Bearer private-bearer access_token=private-token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.privateSignature",
        blockCount: 1,
        shapeCount: 0,
      },
    }));
    expect(projected.text).toContain("Inspect ceiling");
    for (const privateValue of ["storage.test", "private-url", "private-bearer", "private-token", "privateSignature"]) {
      expect(projected.text).not.toContain(privateValue);
    }
  });

  it("extracts legacy prose without exposing embedded markup, media attributes or script content", () => {
    const projected = projectAgentNotesContent('<p>Inspect the stairs <img src="/private/media.jpg" data-token="private-media-token"></p><script>private script content</script><p>Photo: https://storage.test/signed?token=private-link</p>');
    expect(projected.text).toContain("Inspect the stairs");
    expect(projected.text).toContain("Photo:");
    for (const privateValue of ["private/media", "private-media-token", "private script", "private-link", "<p>", "<img"]) {
      expect(projected.text).not.toContain(privateValue);
    }
  });

  it("withholds malformed legacy serialization without changing its browser recovery content", () => {
    for (const raw of [
      '{"type":"doc","content":[{"type":"image","attrs":{"src":"/private-photo.jpg","privateMetadata":"secret"}}',
      '\n {"privateMetadata":"secret","content":[{"type":"image","attrs":{"src":"../private-photo.jpg"}}],"type":"doc",',
      '[null,{"type":"image","attrs":{"src":"/private-photo.jpg","privateMetadata":"secret"}}',
      '{type:"doc",content:[{type:"image",attrs:{src:"/private-photo.jpg",privateMetadata:"secret"}}',
    ]) {
      expect(parseNotesDocument(raw)).toEqual({ kind: "legacy", format: "plain-text", content: raw });
      const projected = projectAgentNotesContent(raw);
      expect(projected).toEqual({
        text: null,
        content: { kind: "unavailable", version: null, blockCount: null, shapeCount: null },
      });
      for (const privateValue of ["private-photo.jpg", "privateMetadata", "secret", "attrs", "src"]) {
        expect(JSON.stringify(projected)).not.toContain(privateValue);
      }
      expect(parseNotesDocument(raw)).toEqual({ kind: "legacy", format: "plain-text", content: raw });
    }
  });

  it("preserves ordinary plain notes, including brace and bracket labels", () => {
    for (const raw of [
      "Inspect the ceiling; clearance <30 mm",
      "{Roof}: inspect the gutter tomorrow",
      '[Lobby] Replace handle\nKeep "type": labels in the report',
      "[1] Inspect the stairs\n[2] Repair the handrail",
      'Use braces { north entry } and quote "type": inspection in the report.',
    ]) {
      expect(projectAgentNotesContent(raw)).toEqual({
        text: raw,
        content: { kind: "legacy", version: null, blockCount: null, shapeCount: null },
      });
    }
  });

  it("does not expose malformed or future envelopes as plain text", () => {
    for (const raw of [canvas({ version: 2 }), '{"type":"walkthru-notes","update":"secret"', canvas({ update: "invalid base64!" })]) {
      expect(projectAgentNotesContent(raw)).toEqual({
        text: null,
        content: { kind: "unavailable", version: null, blockCount: null, shapeCount: null },
      });
    }
    expect(projectAgentNotesContent(null).content.kind).toBe("empty");
  });
});
