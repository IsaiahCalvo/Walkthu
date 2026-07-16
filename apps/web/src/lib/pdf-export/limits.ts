export const PDF_EXPORT_LIMITS = {
  maxSourceBytes: 40 * 1024 * 1024,
  maxOutputBytes: 80 * 1024 * 1024,
  maxPages: 400,
  maxAnnotations: 750,
  maxGeneratedObjects: 1_000,
  maxSourceNativeAnnotations: 10_000,
  maxIndirectObjects: 50_000,
  maxXrefEntries: 50_000,
  maxDeclaredObjectStreamObjects: 20_000,
  maxDecodedStructuralBytes: 16 * 1024 * 1024,
  maxPoints: 100_000,
  maxSnapshotJsonBytes: 8 * 1024 * 1024,
  maxBakeMs: 15_000,
  maxTotalMs: 30_000,
} as const;

export const PDF_EXPORT_GENERATED_OBJECTS_PER_ANNOTATION = 2;
