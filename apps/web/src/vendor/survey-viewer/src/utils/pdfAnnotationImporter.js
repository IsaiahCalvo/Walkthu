// Walkthru stand-in for Survey's src/utils/pdfAnnotationImporter.js (KAL-1001).
// The form fields (PdfjsFormLayer.jsx) ask that big reader for one thing: how a
// tick box looks. Same answers as Survey's. Walkthru's own file, never synced.
const channel = (value, unit) => Math.min(255, Math.max(0, Math.round(unit ? value * 255 : value))).toString(16).padStart(2, '0');

function colorToHex(color) {
  const parts = Array.from(color ?? []);
  if (parts.length !== 1 && parts.length < 3) return '#000000';
  const rgb = parts.length === 1 ? [parts[0], parts[0], parts[0]] : parts.slice(0, 3);
  const unit = rgb.every((value) => value <= 1);
  return `#${rgb.map((value) => channel(value, unit)).join('')}`;
}

function borderWidth(annotation) {
  const raw = annotation?.borderStyle?.width ?? annotation?.borderWidth;
  if (raw === null || raw === undefined || raw === '') return 1;
  const width = Number(raw);
  return Number.isFinite(width) && width >= 0 ? width : 1;
}

export function getPdfWidgetVisualStyle(annotation) {
  if (annotation?.subtype !== 'Widget' || annotation?.checkBox !== true) return null;
  const fieldValue = String(annotation.fieldValue || 'Off');
  return {
    backgroundColor: colorToHex(annotation.backgroundColor || [1, 1, 1]),
    borderColor: colorToHex(annotation.borderColor || annotation.color || [0, 0, 0]),
    borderWidth: borderWidth(annotation),
    checked: fieldValue !== 'Off' && fieldValue === String(annotation.exportValue || 'Yes'),
  };
}
