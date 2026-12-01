// Turns walk-script.json into a phone-like recording with known answers:
// each line is spoken by OpenAI's voice, the walking gaps are silence, and
// truth.json records when every line starts and ends and when each Node was
// visited. Runs once; the bench reuses the files.
//
//   OPENAI_API_KEY=... npx jiti scripts/ai-bench/make-walk.ts [outDir]
//
// Costs about 2 cents (gpt-4o-mini-tts).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type Line = { gap: number; speaker: string; node: string | null; text: string };
type Script = {
  speakers: Record<string, { voice: string; style: string }>;
  nodes: Array<{ id: string; title: string }>;
  lines: Line[];
};

const key = process.env.OPENAI_API_KEY;
if (!key) {
  console.error("Set OPENAI_API_KEY.");
  process.exit(2);
}
const here = new URL(".", import.meta.url).pathname;
const outDir = process.argv[2] ?? join(here, "out");
mkdirSync(join(outDir, "lines"), { recursive: true });
const script = JSON.parse(readFileSync(join(here, "walk-script.json"), "utf8")) as Script;

function seconds(file: string): number {
  const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return Number(String(out).trim());
}

async function speak(line: Line, index: number): Promise<string> {
  const file = join(outDir, "lines", `${String(index).padStart(2, "0")}.wav`);
  if (existsSync(file)) return file;
  const speaker = script.speakers[line.speaker];
  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4o-mini-tts",
      voice: speaker.voice,
      instructions: speaker.style,
      input: line.text,
      response_format: "wav",
    }),
  });
  if (!res.ok) throw new Error(`speech ${res.status}: ${await res.text()}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

const parts: string[] = [];
const truthLines: Array<Line & { startMs: number; endMs: number }> = [];
let cursor = 0;
for (const [index, line] of script.lines.entries()) {
  const file = await speak(line, index);
  const gapFile = join(outDir, "lines", `gap-${line.gap}.wav`);
  if (!existsSync(gapFile)) {
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", String(line.gap), gapFile]);
  }
  parts.push(gapFile, file);
  cursor += line.gap;
  const length = seconds(file);
  truthLines.push({ ...line, startMs: Math.round(cursor * 1000), endMs: Math.round((cursor + length) * 1000) });
  cursor += length;
  process.stdout.write(".");
}

const list = join(outDir, "concat.txt");
writeFileSync(list, parts.map((p) => `file '${p}'`).join("\n"));
const wav = join(outDir, "walk.wav");
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-ar", "24000", "-ac", "1", wav]);
// Phone browsers record Opus in WebM at about 32 kbps; match that.
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", wav, "-c:a", "libopus", "-b:a", "32k", join(outDir, "walk.webm")]);

const nodeWindows = script.nodes.map((node) => {
  const mine = truthLines.filter((line) => line.node === node.id);
  return { id: node.id, title: node.title, startMs: mine[0].startMs - 2000, endMs: mine[mine.length - 1].endMs + 2000 };
});
writeFileSync(
  join(outDir, "truth.json"),
  JSON.stringify({ durationMs: Math.round(cursor * 1000), lines: truthLines, nodeWindows }, null, 2),
);
console.log(`\nwalk.webm ${(cursor / 60).toFixed(1)} min, ${truthLines.length} lines -> ${outDir}`);
