// Functions ported verbatim from Survey/src/utils/pdfAnnotationsPdfLib.js.
import { StandardFonts } from 'pdf-lib';
import { buildTextFontRuns, widthOfTextRunsAtSize, segmentGraphemes, embedEmojiRasters, embedUnicodeFallbackFonts } from './utils/pdfUnicodeText.js';
export const getObjNumber = (obj, key, fallback = 0) => {
  const value = Number(obj?.[key]);
  return Number.isFinite(value) ? value : fallback;
};
export const pickFlattenedTextFont = (obj, fonts) => {
  if (!fonts || typeof fonts !== 'object' || !fonts.regular) return fonts;
  const family = String(obj?.fontFamily || '').toLowerCase();
  const familyFonts = /times|serif/.test(family)
    ? {
        regular: fonts.timesRegular,
        bold: fonts.timesBold,
        oblique: fonts.timesItalic,
        boldOblique: fonts.timesBoldItalic,
      }
    : /courier|mono/.test(family)
      ? {
          regular: fonts.courierRegular,
          bold: fonts.courierBold,
          oblique: fonts.courierOblique,
          boldOblique: fonts.courierBoldOblique,
        }
      : fonts;
  const isBold = obj?.fontWeight === 'bold' || Number(obj?.fontWeight) >= 600 || obj?.bold === true;
  const isItalic = obj?.fontStyle === 'italic' || obj?.fontStyle === 'oblique' || obj?.italic === true;
  if (isBold && isItalic) return familyFonts.boldOblique || familyFonts.bold || familyFonts.regular || fonts.regular;
  if (isBold) return familyFonts.bold || familyFonts.regular || fonts.regular;
  if (isItalic) return familyFonts.oblique || familyFonts.regular || fonts.regular;
  return familyFonts.regular || fonts.regular;
};
export const layoutFlattenedText = (obj, fonts) => {
  const left = getObjNumber(obj, 'left');
  const top = getObjNumber(obj, 'top');
  const width = Math.max(1, getObjNumber(obj, 'width', 200));
  const height = Math.max(1, getObjNumber(obj, 'height', Number(obj?.fontSize) || 14));
  const fontSize = Math.max(4, Number(obj?.fontSize) || 12);
  const font = pickFlattenedTextFont(obj, fonts);
  // 2026-09-10 (Unicode text): every measurement and every draw below goes
  // through the fallback CHAIN, not one font. A character Helvetica can encode
  // is still drawn by Helvetica — an all-Latin box produces the exact same
  // operators it always did — but a CJK or emoji character now picks up the
  // embedded fallback instead of throwing `WinAnsi cannot encode …` and losing
  // the whole annotation. `fonts.unicodeFallbacks` is empty unless this export
  // actually carries such a character.
  const fallbacks = Array.isArray(fonts?.unicodeFallbacks) ? fonts.unicodeFallbacks : [];
  // A character no font in the chain can draw (Cyrillic, Greek, Arabic, Indic —
  // see src/assets/fonts/README.md) is left out of the drawn run rather than
  // printed as a tofu box. It still ships verbatim in /Contents, so nothing is
  // lost from the file; the caller says so once per text box so support can
  // see it.
  const droppedCodePoints = new Set();
  // The emoji store is keyed by grapheme AND raster size, so the run splitter
  // needs the size this box draws at to find the right image.
  const emojiStore = fonts?.emojiRasters || null;
  const splitRuns = (value) => buildTextFontRuns(value, font, fallbacks, { emojiStore, fontSize });
  // 2026-09-15 (false "left out of the drawn text" warning): measuring is a
  // THROWAWAY PROBE. The wrapper asks about candidate lines it may never keep,
  // including the ones it is asking about precisely in order to reject them.
  // Feeding those probes into `droppedCodePoints` reported characters as
  // uncovered by every font when the export went on to draw them perfectly —
  // every multi-code-point emoji warned, because a cluster PREFIX is what a
  // probe measures. Only the runs that are actually DRAWN report now, and they
  // are built exactly once, per kept line, at the bottom of this function.
  const measure = (value) => widthOfTextRunsAtSize(splitRuns(value).runs, fontSize);
  const runsOfDrawnLine = (value) => {
    const { runs, dropped } = splitRuns(value);
    dropped.forEach((codePoint) => droppedCodePoints.add(codePoint));
    return runs;
  };

  const padding = 6;
  const innerWidth = Math.max(1, width - padding * 2);
  const lineHeight = fontSize * (Number(obj?.lineHeight) || 1.16) * 1.13;
  const fits = (value) => {
    try { return measure(value) <= innerWidth; } catch { return true; }
  };

  // 2026-09-15 (a multi-code-point emoji on a wrap boundary vanished): the wrap
  // walks GRAPHEME CLUSTERS, never code points. `buildTextFontRuns` splits by
  // cluster and looks each emoji cluster up in the raster store by its EXACT
  // string, so a cluster prefix — one regional indicator of 🇯🇵, the base of a
  // 👷🏽‍♀️ ZWJ sequence — has no raster, and the monochrome emoji font is
  // deliberately not embedded once the colour rasteriser has run, so there was
  // nothing to fall through to either: the prefix measured as ZERO width, the
  // break was noticed only on the cluster's LAST code point, and the wrapper
  // then started the new line with that code point alone while the rest of the
  // cluster stayed stranded on the line before. Neither half had a raster, so
  // neither half drew: ten 🇯🇵 in a 120pt box painted six, and for regional
  // indicators the misalignment cascaded through every later flag. A cluster is
  // indivisible here now, so there is no prefix left to lose.
  const appendByCluster = (out, startLine, clusters) => {
    let line = startLine;
    for (const cluster of clusters) {
      if (line && !fits(line + cluster)) {
        out.push(line);
        line = cluster;
      } else {
        line += cluster;
      }
    }
    return line;
  };

  // UX: `splitByGrapheme` is fabric's own wrap switch, and every serialized
  // Textbox carries it (fabric's `Textbox.toObject` always emits it). Every
  // text object this app creates sets it TRUE — PageAnnotationLayer,
  // textEditCommit, calloutAnnotationBridge and calloutEditAdapter all do — and
  // fabric's own `_wrapLine` then breaks between grapheme clusters with no
  // regard for spaces. Matching that is the whole point: an exported line break
  // lands where the user watched it land on the canvas, and CJK and Thai, which
  // have no spaces to break at, keep the only wrap they can have. An object
  // that asks for fabric's OTHER mode gets fabric's word wrap instead: break at
  // the space before the word that overflows, and inside a word only when that
  // one word is wider than the box.
  const wrapsByWord = obj?.splitByGrapheme === false;
  const wrapParagraphByWord = (out, clusters) => {
    // Words, and the space runs between them, with every cluster intact.
    const tokens = [];
    clusters.forEach((cluster) => {
      const space = cluster === ' ' || cluster === '\t';
      const last = tokens[tokens.length - 1];
      if (last && last.space === space) last.clusters.push(cluster);
      else tokens.push({ space, clusters: [cluster] });
    });
    let line = '';
    tokens.forEach((token) => {
      const text = token.clusters.join('');
      // A run of spaces never forces a break of its own: it rides on the line
      // it ends and is trimmed off if a break happens right after it, which is
      // what every text engine does with a trailing space.
      if (token.space) { line += text; return; }
      if (fits(line + text)) { line += text; return; }
      if (/\S/.test(line)) {
        out.push(line.replace(/[ \t]+$/, ''));
        line = '';
      }
      // A word wider than the whole box still has to go somewhere: break inside
      // it cluster by cluster, exactly the way grapheme wrapping would.
      line = appendByCluster(out, line, token.clusters);
    });
    return line;
  };

  const lines = [];
  String(obj?.text || '').split(/\r?\n/).forEach((paragraph) => {
    if (!paragraph) { lines.push(''); return; }
    const clusters = segmentGraphemes(paragraph);
    const tail = wrapsByWord
      ? wrapParagraphByWord(lines, clusters)
      : appendByCluster(lines, '', clusters);
    lines.push(tail);
  });
  const maxLines = Math.max(1, Math.floor((height - padding * 2 + fontSize * 0.35) / lineHeight));
  const visibleLines = lines.slice(0, maxLines);
  const blockHeight = visibleLines.length * lineHeight;
  const freeSpace = Math.max(0, height - padding * 2 + fontSize * 0.35 - blockHeight);
  const verticalOffset = obj?.verticalAlign === 'middle'
    ? freeSpace / 2
    : obj?.verticalAlign === 'bottom' ? freeSpace : 0;
  return {
    left,
    top,
    width,
    height,
    font,
    fontSize,
    padding,
    innerWidth,
    lineHeight,
    droppedCodePoints,
    // The line wrapper never breaks a single character onto a line of its own
    // width: one glyph wider than `innerWidth` is still drawn, and it is drawn
    // OUTSIDE the frame the box would suggest. `lineWidth` records that real
    // extent so every consumer sees it.
    wantsUnderline: obj?.underline === true,
    wantsLinethrough: obj?.linethrough === true || obj?.strikethrough === true,
    lines: visibleLines.map((text, index) => {
      const runs = runsOfDrawnLine(text);
      let lineWidth = innerWidth;
      try { lineWidth = widthOfTextRunsAtSize(runs, fontSize); } catch { /* use inner width */ }
      const textX = obj?.textAlign === 'center'
        ? left + padding + (innerWidth - lineWidth) / 2
        : obj?.textAlign === 'right' ? left + padding + innerWidth - lineWidth : left + padding;
      return {
        text,
        runs,
        lineWidth,
        textX,
        appBaseline: top + padding + verticalOffset + fontSize + index * lineHeight,
      };
    }),
  };
};
export const embedFlattenFonts = async (pdfDoc, texts = []) => {
  const fonts = {
    regular: await pdfDoc.embedFont(StandardFonts.Helvetica),
    bold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
    oblique: await pdfDoc.embedFont(StandardFonts.HelveticaOblique),
    boldOblique: await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique),
    timesRegular: await pdfDoc.embedFont(StandardFonts.TimesRoman),
    timesBold: await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
    timesItalic: await pdfDoc.embedFont(StandardFonts.TimesRomanItalic),
    timesBoldItalic: await pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
    courierRegular: await pdfDoc.embedFont(StandardFonts.Courier),
    courierBold: await pdfDoc.embedFont(StandardFonts.CourierBold),
    courierOblique: await pdfDoc.embedFont(StandardFonts.CourierOblique),
    courierBoldOblique: await pdfDoc.embedFont(StandardFonts.CourierBoldOblique),
  };
  // COLOUR EMOJI FIRST, because the answer decides whether the monochrome
  // emoji font is needed at all. In a browser (web, the Electron renderer,
  // both Capacitor webviews — every runtime a user actually exports or prints
  // from) each emoji grapheme is painted with the SYSTEM emoji font and
  // embedded as a colour PNG, so the 777 KB outline font is never fetched. In
  // Node (unit tests, the fidelity harnesses) there is no canvas, this returns
  // null, and the chain falls back to those outlines — which is exactly the
  // old behaviour, so the harnesses stay deterministic and byte-stable.
  fonts.emojiRasters = await embedEmojiRasters(pdfDoc, { samples: texts });
  fonts.unicodeFallbacks = await embedUnicodeFallbackFonts(pdfDoc, {
    texts,
    // Helvetica answers "can the standard-14 draw this?" for the whole set —
    // all twelve share WinAnsi, so one probe is enough.
    probeFont: fonts.regular,
    // Only retire the monochrome emoji font when EVERY emoji this export needs
    // really rasterised. One canvas refusal and the outlines come back as the
    // safety net, because the run splitter's fall-through has nothing else.
    hasEmojiRaster: !!fonts.emojiRasters?.complete,
  });
  return fonts;
};
