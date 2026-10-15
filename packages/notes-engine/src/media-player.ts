import { type AttachmentEmbedConfig, AttachmentEmbedConfigIdentifier } from "@blocksuite/affine/blocks/attachment";
import { ViewExtensionProvider, type ViewExtensionContext } from "@blocksuite/affine/ext-loader";
import { html } from "lit";
import { isNotesMediaMime, isNotesMediaSourceId, NOTES_MEDIA_MAX_BYTES } from "./media-source";
import "./media-player.css";

export function notesMediaPlayerConfig(kind: "audio" | "video"): AttachmentEmbedConfig {
  return {
    name: kind,
    shouldShowStatus: true,
    check: (model, maxFileSize) => isNotesMediaSourceId(model.props.sourceId) && isNotesMediaMime(model.props.type) &&
      model.props.type.startsWith(`${kind}/`) && Number.isSafeInteger(model.props.size) && model.props.size > 0 &&
      model.props.size <= Math.min(maxFileSize, NOTES_MEDIA_MAX_BYTES),
    render: (model, blobUrl) => {
      if (!blobUrl.startsWith("blob:")) return null;
      return html`<div class="walkthru-notes-media-card">
        <div class="walkthru-notes-media-grip"><span aria-hidden="true">⠿</span><span>${model.props.name}</span></div>
        ${kind === "audio"
          ? html`<audio class="walkthru-notes-native-player" src=${blobUrl} aria-label=${model.props.name} controls preload="metadata"></audio>`
          : html`<video class="walkthru-notes-native-player" src=${blobUrl} aria-label=${model.props.name} controls playsinline preload="metadata"></video>`}
      </div>`;
    },
  };
}

/** Override only the published audio/video embed contracts in this Notes scope. */
export class NotesMediaPlayerViewExtension extends ViewExtensionProvider {
  override name = "walkthru-notes-media-player";
  override setup(context: ViewExtensionContext) {
    super.setup(context);
    context.register({ setup: di => {
      for (const kind of ["audio", "video"] as const) {
        di.override(AttachmentEmbedConfigIdentifier(kind), () => notesMediaPlayerConfig(kind));
      }
    } });
  }
}
