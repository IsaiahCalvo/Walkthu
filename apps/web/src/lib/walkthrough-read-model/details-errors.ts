import { pgrErrorFields } from "./errors";

type DetailsQueryErrors = Record<string, unknown>;

const ERROR_LABELS: Record<string, string> = {
  floorsErr: "floors",
  sharesErr: "shares",
  nodesErr: "nodes",
  nodeTypesErr: "nodeTypes",
  nodeTypesGlobalErr: "nodeTypes:global",
  nodeTypesWalkthroughErr: "nodeTypes:walkthrough",
  templatesErr: "templates",
  mediaErr: "mediaAssets",
  notesErr: "notes",
  audioErr: "audioRecordings",
  transcriptsErr: "transcripts",
  transcriptInsightsErr: "transcriptInsights",
  actionItemsErr: "actionItems",
};

export function logDetailsQueryErrors(
  walkthroughId: string,
  errors: DetailsQueryErrors,
) {
  for (const [key, error] of Object.entries(errors)) {
    if (!error) continue;
    console.error(`[getWalkthroughDetails:${ERROR_LABELS[key] ?? key}]`, {
      walkthroughId,
      ...pgrErrorFields(error),
    });
  }
}

export class WalkthroughFloorsLoadError extends Error {
  readonly walkthroughId: string;
  readonly cause: unknown;

  constructor(walkthroughId: string, cause: unknown) {
    super("Failed to load walkthrough floor plans.");
    this.name = "WalkthroughFloorsLoadError";
    this.walkthroughId = walkthroughId;
    this.cause = cause;
  }
}

export function detailsQueryErrorSummary(errors: DetailsQueryErrors) {
  return Object.fromEntries(
    Object.entries(errors).map(([key, error]) => [key, pgrErrorFields(error)]),
  );
}
