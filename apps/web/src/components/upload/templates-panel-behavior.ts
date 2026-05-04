export function shouldPulseAdjustIconButton({
  iconOnlyMode,
  rejectedDropdownPulse,
}: {
  iconOnlyMode: boolean;
  rejectedDropdownPulse: boolean;
}): boolean {
  return iconOnlyMode && rejectedDropdownPulse;
}
