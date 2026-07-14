export function tokenizeTranscript(text) {
  if (typeof text !== "string") return [];
  return (
    text
      .normalize("NFKC")
      .toLocaleLowerCase("en-US")
      .replaceAll("\u2018", "'")
      .replaceAll("\u2019", "'")
      .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? []
  );
}

export function alignTokenSequences(referenceTokens, hypothesisTokens, options = {}) {
  const referenceLength = referenceTokens.length;
  const hypothesisLength = hypothesisTokens.length;
  const maximumLength = Math.max(referenceLength, hypothesisLength);
  if (maximumLength === 0) return { operations: [], approximate: false };

  const minimumReachableBand = Math.abs(referenceLength - hypothesisLength) + 8;
  const configuredInitial = positiveInteger(options.initialBandWords, 128);
  const configuredMaximum = positiveInteger(options.maximumBandWords, 4_096);
  const maximumBand = Math.min(
    maximumLength,
    Math.max(minimumReachableBand, configuredMaximum),
  );
  let band = Math.min(
    maximumBand,
    Math.max(minimumReachableBand, configuredInitial),
  );

  while (true) {
    const alignment = bandedAlignment(referenceTokens, hypothesisTokens, band);
    if (!alignment.touchedRestrictedEdge || band >= maximumBand || band >= maximumLength) {
      return {
        operations: alignment.operations,
        approximate: alignment.touchedRestrictedEdge && band < maximumLength,
      };
    }
    band = Math.min(maximumBand, maximumLength, band * 2);
  }
}

function bandedAlignment(referenceTokens, hypothesisTokens, band) {
  const referenceLength = referenceTokens.length;
  const hypothesisLength = hypothesisTokens.length;
  const rowStarts = [];
  const rowEnds = [];
  const rowChoices = [];
  let previousValues = null;
  let previousStart = 0;
  let previousEnd = -1;

  for (let referenceIndex = 0; referenceIndex <= referenceLength; referenceIndex += 1) {
    const start = Math.max(0, referenceIndex - band);
    const end = Math.min(hypothesisLength, referenceIndex + band);
    const values = new Int32Array(end - start + 1);
    values.fill(1_000_000_000);
    const choices = new Uint8Array(end - start + 1);

    for (let hypothesisIndex = start; hypothesisIndex <= end; hypothesisIndex += 1) {
      const offset = hypothesisIndex - start;
      if (referenceIndex === 0) {
        values[offset] = hypothesisIndex;
        choices[offset] = hypothesisIndex === 0 ? 0 : 3;
        continue;
      }
      if (hypothesisIndex === 0) {
        values[offset] = referenceIndex;
        choices[offset] = 2;
        continue;
      }

      const equal = referenceTokens[referenceIndex - 1] === hypothesisTokens[hypothesisIndex - 1];
      const diagonal = valueAt(previousValues, previousStart, previousEnd, hypothesisIndex - 1) + (equal ? 0 : 1);
      const deletion = valueAt(previousValues, previousStart, previousEnd, hypothesisIndex) + 1;
      const insertion = valueAt(values, start, end, hypothesisIndex - 1) + 1;

      if (diagonal <= deletion && diagonal <= insertion) {
        values[offset] = diagonal;
        choices[offset] = equal ? 0 : 1;
      } else if (deletion <= insertion) {
        values[offset] = deletion;
        choices[offset] = 2;
      } else {
        values[offset] = insertion;
        choices[offset] = 3;
      }
    }

    rowStarts.push(start);
    rowEnds.push(end);
    rowChoices.push(choices);
    previousValues = values;
    previousStart = start;
    previousEnd = end;
  }

  const operations = [];
  let referenceIndex = referenceLength;
  let hypothesisIndex = hypothesisLength;
  let touchedRestrictedEdge = false;
  while (referenceIndex > 0 || hypothesisIndex > 0) {
    const start = rowStarts[referenceIndex];
    const end = rowEnds[referenceIndex];
    if (
      (hypothesisIndex === start && start > 0) ||
      (hypothesisIndex === end && end < hypothesisLength)
    ) {
      touchedRestrictedEdge = true;
    }
    const choice = rowChoices[referenceIndex][hypothesisIndex - start];
    if (choice === 0 || choice === 1) {
      operations.push({
        kind: choice === 0 ? "equal" : "substitution",
        referenceIndex: referenceIndex - 1,
        hypothesisIndex: hypothesisIndex - 1,
      });
      referenceIndex -= 1;
      hypothesisIndex -= 1;
    } else if (choice === 2) {
      operations.push({
        kind: "deletion",
        referenceIndex: referenceIndex - 1,
        hypothesisIndex: null,
      });
      referenceIndex -= 1;
    } else if (choice === 3) {
      operations.push({
        kind: "insertion",
        referenceIndex: null,
        hypothesisIndex: hypothesisIndex - 1,
      });
      hypothesisIndex -= 1;
    } else {
      throw new Error("Token alignment could not be reconstructed inside the configured band.");
    }
  }

  return { operations: operations.reverse(), touchedRestrictedEdge };
}

function valueAt(values, start, end, index) {
  if (values === null || index < start || index > end) return 1_000_000_000;
  return values[index - start];
}

function positiveInteger(value, fallback) {
  return Number.isInteger(value) && value > 0 ? value : fallback;
}
