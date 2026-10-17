// Inverts Survey's log-space resistance when a new gesture catches a return.
export function unresistedZoom(scale: number, minimum: number, maximum: number): number {
  const boundary = scale < minimum ? minimum : maximum;
  if (scale >= minimum && scale <= maximum) return scale;
  const ceiling = scale < minimum ? Math.log(1 / 0.43) : Math.log(1.8);
  const ratio = Math.max(-0.999999, Math.min(0.999999, Math.log(scale / boundary) / ceiling));
  return boundary * Math.exp(Math.atanh(ratio) * ceiling / 0.55);
}
