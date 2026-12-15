// A phone may request a picker. It cannot pass a filename, account,
// destination, project or access token to the import operation.
export function importSource(value?: string | null) {
  switch (value) {
    case "survey":
    case "plot":
    case "file":
    case "drive":
    case "microsoft":
      return value;
    default:
      return null;
  }
}
export type ImportSource = NonNullable<ReturnType<typeof importSource>>;
