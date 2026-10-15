import { ElementRendererIdentifier, type ElementRenderer } from "@blocksuite/affine-block-surface";
import { ConnectorElementModel, DefaultTheme, LocalConnectorElementModel, PointStyle } from "@blocksuite/affine-model";
import { connector } from "@blocksuite/affine/gfx/connector";
import type { ExtensionType } from "@blocksuite/store";

const renderCallout: ElementRenderer<ConnectorElementModel | LocalConnectorElementModel> = (model, ctx, matrix, renderer, rc, bounds) => {
  if (!Array.isArray((model as { walkthruCalloutKnee?: unknown }).walkthruCalloutKnee)) return connector(model, ctx, matrix, renderer, rc, bounds);
  const points = model.path;
  if (points.length < 3) return;
  const color = renderer.getColorValue(model.stroke, DefaultTheme.connectorColor, true), tip = points.at(-1)!, knee = points.at(-2)!;
  const angle = Math.atan2(tip[1] - knee[1], tip[0] - knee[0]), size = Math.max(8, model.strokeWidth * 3);
  const head = model.rearEndpointStyle, triangle = head === PointStyle.Triangle;
  ctx.save(); ctx.setTransform(matrix); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = model.strokeWidth; ctx.lineJoin = "round"; ctx.lineCap = "round";
  if (model.strokeStyle === "dash") ctx.setLineDash([12, 12]);
  ctx.beginPath(); points.forEach((point, index) => {
    const x = point[0] - (triangle && index === points.length - 1 ? Math.cos(angle) * size / 3 : 0), y = point[1] - (triangle && index === points.length - 1 ? Math.sin(angle) * size / 3 : 0);
    if (index) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }); ctx.stroke(); ctx.setLineDash([]);
  if (head !== PointStyle.None) {
    ctx.beginPath(); ctx.moveTo(tip[0] - Math.cos(angle - Math.PI / 6) * size, tip[1] - Math.sin(angle - Math.PI / 6) * size);
    ctx.lineTo(tip[0], tip[1]); ctx.lineTo(tip[0] - Math.cos(angle + Math.PI / 6) * size, tip[1] - Math.sin(angle + Math.PI / 6) * size);
    if (triangle) { ctx.closePath(); ctx.fill(); } else ctx.stroke();
  }
  ctx.restore();
};

export const notesCalloutRendererExtension: ExtensionType = { setup: di => di.override(ElementRendererIdentifier("connector"), () => renderCallout) };
