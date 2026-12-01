// Turns one AMI meeting's hand-marked words into the answer key real-audio.ts reads.
// AMI (groups.inf.ed.ac.uk/ami, CC BY 4.0) has real meetings with every word's
// time and speaker marked by people.
//
//   node scripts/ai-bench/ami-truth.mjs <dir with words/ES2002a.*.words.xml> ES2002a > truth.json
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [dir, meeting] = process.argv.slice(2);
if (!dir || !meeting) {
  console.error("usage: ami-truth.mjs <dir> <meeting id>");
  process.exit(2);
}
const decode = (s) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
const words = [];
for (const file of readdirSync(join(dir, "words")).filter((f) => f.startsWith(`${meeting}.`) && f.endsWith(".words.xml"))) {
  const speaker = file.split(".")[1];
  const xml = readFileSync(join(dir, "words", file), "latin1");
  for (const m of xml.matchAll(/<w [^>]*starttime="([\d.]+)" endtime="([\d.]+)"([^>]*)>([^<]*)<\/w>/g)) {
    if (/punc="true"/.test(m[3])) continue;
    words.push({ startMs: Math.round(Number(m[1]) * 1000), endMs: Math.round(Number(m[2]) * 1000), speaker, text: decode(m[4]) });
  }
}
words.sort((a, b) => a.startMs - b.startMs);
process.stdout.write(JSON.stringify({ source: `AMI ${meeting}`, words }));
