// Copied from Survey pdfAnnotationImporter.js at 4f3abfb7.
export function parseDefaultAppearanceString(daValue) {
  if (typeof daValue !== 'string' || daValue.trim().length === 0) {
    return null;
  }

  const result = {};

  const rgbMatch = daValue.match(/([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+rg\b/i);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if ([r, g, b].every((value) => Number.isFinite(value))) {
      result.fontColor = [r, g, b];
    }
  } else {
    const grayMatch = daValue.match(/([+-]?\d*\.?\d+)\s+g\b/i);
    if (grayMatch) {
      const gray = Number(grayMatch[1]);
      if (Number.isFinite(gray)) {
        result.fontColor = [gray, gray, gray];
      }
    }
  }

  const fontMatch = daValue.match(/\/([^\s]+)\s+([+-]?\d*\.?\d+)\s+Tf\b/i);
  if (fontMatch) {
    const fontName = fontMatch[1];
    const fontSize = Number(fontMatch[2]);
    if (fontName) {
      result.fontName = fontName;
    }
    if (Number.isFinite(fontSize) && fontSize > 0) {
      result.fontSize = fontSize;
    }
  }

  return Object.keys(result).length > 0 ? result : null;
}

export function parseDefaultStyleString(dsValue) {
  if (typeof dsValue !== 'string' || dsValue.trim().length === 0) {
    return null;
  }

  const result = {};

  const colorMatch = dsValue.match(/color:\s*#([0-9a-f]{6})/i);
  if (colorMatch) {
    const hex = colorMatch[1];
    const r = parseInt(hex.slice(0, 2), 16) / 255;
    const g = parseInt(hex.slice(2, 4), 16) / 255;
    const b = parseInt(hex.slice(4, 6), 16) / 255;
    result.fontColor = [r, g, b];
  }

  const fontSizeMatch = dsValue.match(/font-size:\s*([+-]?\d*\.?\d+)pt/i);
  if (fontSizeMatch) {
    const fontSize = Number(fontSizeMatch[1]);
    if (Number.isFinite(fontSize) && fontSize > 0) {
      result.fontSize = fontSize;
    }
  }

  const fontFamilyMatch = dsValue.match(/font-family:\s*([^;]+)/i);
  if (fontFamilyMatch) {
    const fontName = String(fontFamilyMatch[1] || '').trim();
    if (fontName) {
      result.fontName = fontName;
    }
  }

  const alignMatch = dsValue.match(/text-align\s*:\s*(left|right|center|justify)/i);
  if (alignMatch) {
    result.textAlign = alignMatch[1].toLowerCase();
  }

  return Object.keys(result).length > 0 ? result : null;
}
