type DeriveWalkthroughNameInput = {
  fileName: string | null | undefined;
};

export function deriveWalkthroughName(input: DeriveWalkthroughNameInput) {
  const fileName = input.fileName?.trim();

  if (!fileName) {
    return "Untitled walkthrough";
  }

  const withoutExtension = fileName.replace(/\.[^/.]+$/, "").trim();

  return withoutExtension || "Untitled walkthrough";
}
