#!/usr/bin/env node

import { execFileSync } from "node:child_process";

const MINIMUM_VERSION = "54.7.1";

function parseVersion(output) {
  return output.match(/\d+\.\d+\.\d+/)?.[0] ?? null;
}

function compareVersions(left, right) {
  const leftParts = left.split(".").map(Number);
  const rightParts = right.split(".").map(Number);

  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    const leftPart = leftParts[index] ?? 0;
    const rightPart = rightParts[index] ?? 0;

    if (leftPart > rightPart) return 1;
    if (leftPart < rightPart) return -1;
  }

  return 0;
}

let versionOutput;

try {
  versionOutput = execFileSync("vercel", ["--version"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
} catch (error) {
  console.error("Vercel CLI is not available on PATH.");
  console.error("Install or upgrade it manually with: npm i -g vercel@latest");
  process.exit(1);
}

const installedVersion = parseVersion(versionOutput);

if (!installedVersion) {
  console.error(`Could not parse Vercel CLI version from: ${versionOutput}`);
  process.exit(1);
}

if (compareVersions(installedVersion, MINIMUM_VERSION) < 0) {
  console.error(
    `Vercel CLI ${installedVersion} is below the documented minimum ${MINIMUM_VERSION}.`,
  );
  console.error("Upgrade manually with: npm i -g vercel@latest");
  process.exit(1);
}

console.log(`Vercel CLI ${installedVersion} satisfies minimum ${MINIMUM_VERSION}.`);
