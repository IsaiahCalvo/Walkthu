import {importedMarkupMembers} from '../text-markup/selected-text-markup-target';
import {buildTextMarkupStroke} from '../text-markup/text-markup-model';
import {importedMarkupKind} from '../imported-text-markup';
import {prepareSelectedMarkup,finishSelectedMarkup,type SelectedMarkupCommand} from '../text-markup/selected-imported-markup-command';
import {importedTextModel} from "./imported-text-model";
import {IMPORTED_TEXT_MAX_LENGTH,importedTextNeedsLayout} from "@/lib/imported-pdf-text-style";
import {importedTextPatch,type SelectedTextPatch} from "./imported-text-model";
import { copyOriginFor, translatePastedStroke } from "./selected-mark-clipboard";
import { pageMarkRecords, plannedSelectedRanks } from "./page-mark-stack";
import { recordNativeMarkRevision } from "./native-mark-revisions";
import {commitSelectedAnnotationEditsAction} from "@/components/viewer/drawing-actions";
import {type SelectedImportedGroup} from "@/app/actions/selected-annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { AnnotationMutationOperation } from "@/lib/annotation-mutation";
import type { ImportedPdfAnnotationStyle } from "@/lib/imported-pdf-annotation-edit-contract";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { importedPdfAnnotationProposal } from "../pdf-imported-annotation-edits";
import { publishImportedHistory, publishConfirmedImportedEdits } from "../imported-annotation-history-bridge";
import { historyCommandForCopies, historyCommandForSavedMutation } from "../stroke-layer/annotation-history-mutation";
import type { AnnotationHistoryMutationCommand } from "../stroke-layer/annotation-history-mutation";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { transformStroke, type StrokeTransform } from "./stroke-selection-model";
import { selectedMarkBusy, selectedMarkHosts, setSelectedMarkBusy, selectionCapabilities, type SelectedMarkHost } from "./selected-mark-host";
import { pageAnnotationGate } from "../page-history-bridge";
export type SelectedMarkCommand = SelectedMarkupCommand | {type:"text";patch:SelectedTextPatch} | {
    type: "delete";
} | {
    type: "duplicate";
    offset?: {
        dx: number;
        dy: number;
    };
} | {
    type: "paint";
    paintRole?: "box";
    patch: ImportedPdfAnnotationStyle;
} | {
    type: "lock";
    locked: boolean;
} | {
    type: "arrange";
    order?: number;
    direction?: "bringToFront" | "bringForward" | "sendBackward" | "sendToBack";
} | {
    type: "transform";
    transform: StrokeTransform;
    screenSpace?: boolean;
};
export async function runSelectedMarkCommand(hosts: SelectedMarkHost[], command: SelectedMarkCommand): Promise<{
    ok: boolean;
    reason?: string;
}> {
    const walkthroughId = hosts[0]?.walkthroughId;
    if (!walkthroughId || hosts.some(host => host.walkthroughId !== walkthroughId) || selectedMarkBusy(walkthroughId) || hosts.some(host => host.pending) || (!selectionCapabilities(hosts).mutate && command.type !== "lock" && command.type !== "duplicate"))
        return { ok: false, reason: "Selection unavailable." };
    if(command.type==='transform'&&hosts.every(host=>(host.data?.imported?.annotations??[]).every(annotation=>importedMarkupKind(annotation.subtype))&&(host.data?.native??[]).every(annotation=>annotation.stroke.textMarkup)))return {ok:false,reason:'Text markup stays anchored to the PDF text.'};
    if (hosts.some(host => host.registered && !selectedMarkHosts(walkthroughId).some(current => current.key === host.key && !current.pending)))
        return { ok: false, reason: "Selection is no longer active." };
    if (hosts.some(host => !host.data))
        return { ok: false, reason: "Selection unavailable." };
    const gate = pageAnnotationGate(walkthroughId);
    if (gate && !gate.tryAcquire())
        return { ok: false, reason: "Another edit is saving." };
    let gateHeld = Boolean(gate);
    setSelectedMarkBusy(walkthroughId, true);
    try {
        const operations: AnnotationMutationOperation[] = [], nativeBefore: AnnotationRecord[] = [], nativeCopies: AnnotationRecord[] = [], groups: SelectedImportedGroup[] = [];
        const beforeGroups: SelectedImportedGroup[] = [];
        const markup=command.type==='markup'?prepareSelectedMarkup(hosts,command):null;
        if(markup){const plan=structuredClone(markup.plan);operations.push(...plan.operations);nativeBefore.push(...plan.nativeBefore);nativeCopies.push(...plan.nativeCopies);groups.push(...plan.groups);beforeGroups.push(...plan.beforeGroups);}
        let textMetrics:Promise<import('@/lib/pdf-export/survey/textLayout').SurveyTextFonts>|undefined;
        const metrics=()=>textMetrics??=(async()=>{const [{PDFDocument},{embedFlattenFonts}]=await Promise.all([import('pdf-lib'),import('@/lib/pdf-export/survey/textLayout')]);return embedFlattenFonts(await PDFDocument.create(),hosts.flatMap(host=>(host.data?.imported?.annotations??[]).filter(a=>a.subtype.toLowerCase()==='freetext').map(a=>({text:command.type==='text'?command.patch.value??importedTextModel(a).value??'':a.contents,fontSize:command.type==='text'?command.patch.fontSizePx??importedTextModel(a).fontSizePx:16}))));})();
        const ranks = command.type === "arrange" ? plannedSelectedRanks(pageMarkRecords(walkthroughId, hosts[0]!.pageKey), new Set(hosts.flatMap(host => [...(host.data?.native ?? []).map(mark => `native:${mark.id}`), ...(host.data?.imported?.annotations ?? []).map(mark => `imported:${mark.id}`)])), ({ bringToFront: "front", sendToBack: "back", bringForward: "forward", sendBackward: "backward" } as const)[command.direction ?? "bringToFront"]) : null;
        const pageStack = pageMarkRecords(walkthroughId, hosts[0]!.pageKey);
        if (ranks) {
            const selectedKeys = new Set(hosts.flatMap(host => [...(host.data?.native ?? []).map(a => `native:${a.id}`), ...(host.data?.imported?.annotations ?? []).map(a => `imported:${a.id}`)]));
            const extras = pageStack.filter(row => ranks.has(row.key) && !selectedKeys.has(row.key) && ranks.get(row.key) !== row.rank);
            if (extras.some(row => row.native?.stroke.locked || row.imported?.style?.locked))
                return { ok: false, reason: "A locked mark prevents arranging this stack." };
            hosts = [...hosts, ...extras.map(row => ({ ...hosts[0]!, registered: false, key: `rebalance:${row.key}`, kind: row.kind, locked: false, data: { width: row.width, height: row.height, ...(row.native ? { native: [row.native] } : {}), ...(row.imported && row.scope ? { imported: { scope: row.scope, annotations: [row.imported], width: row.width, height: row.height } } : {}) } }))];
            if (hosts.reduce((n, host) => n + (host.data?.native?.length ?? 0), 0) > 50 || hosts.reduce((n, host) => n + (host.data?.imported?.annotations.length ?? 0), 0) > 64)
                return { ok: false, reason: "This tied stack needs more edits than one save allows." };
        }
        const copyKeys = new Set(hosts.flatMap(host => [...(host.data?.native ?? []).map(a => `native:${a.id}`), ...(host.data?.imported?.annotations ?? []).map(a => `imported:${a.id}`)]));
        const orderedCopyKeys = [...pageStack.filter(row => copyKeys.has(row.key)).map(row => row.key), ...[...copyKeys].filter(key => !pageStack.some(row => row.key === key))];
        const copyTop = Math.max(0, ...pageStack.map(row => row.rank));
        const copyRank = (key: string) => copyTop + ((orderedCopyKeys.indexOf(key)>=0?orderedCopyKeys.indexOf(key):orderedCopyKeys.indexOf(key.replace(/^native:/,'imported:'))) + 1) * 1024;
        for (const host of command.type==='markup'?[]:hosts) {
            let data = host.data!;
            if(command.type==='duplicate'&&data.imported?.annotations.some(annotation=>importedMarkupKind(annotation.subtype))){
                const imported=data.imported,selected=imported.annotations.filter(annotation=>importedMarkupKind(annotation.subtype)),members=importedMarkupMembers([host]).filter(member=>selected.some(annotation=>annotation.id===member.annotation.id));
                if(members.length!==selected.length)return {ok:false,reason:'This imported text mark is not ready to copy.'};
                const native=members.map(({record,annotation})=>({...record,id:annotation.id,stroke:{...buildTextMarkupStroke(record.stroke.textMarkup!,{color:record.stroke.color,opacity:record.stroke.opacity*100}),...(record.stroke.stackOrder===undefined?{}:{stackOrder:record.stroke.stackOrder})}}));
                data={...data,native:[...(data.native??[]),...native],imported:{...imported,annotations:imported.annotations.filter(annotation=>!importedMarkupKind(annotation.subtype))}};
            }
            let hostTransform = command.type === "transform" ? command.transform : null;
            if (hostTransform && command.type === "transform" && command.screenSpace && data.screenRect) {
                const rect = data.screenRect, sx = data.width / rect.width, sy = data.height / rect.height, t = hostTransform;
                hostTransform = t.kind === "move" ? { ...t, dx: t.dx * sx, dy: t.dy * sy } : t.kind === "resize" ? { ...t, anchorX: (t.anchorX - rect.left) * sx, anchorY: (t.anchorY - rect.top) * sy } : { ...t, cx: (t.cx - rect.left) * sx, cy: (t.cy - rect.top) * sy };
            }
            for (const annotation of data.native ?? []) {
                if(command.type==='transform'&&annotation.stroke.textMarkup)continue;
                const normalized = normalizeAnnotationStroke(annotation.stroke);
                if (!normalized.ok)
                    return { ok: false, reason: "Invalid annotation stroke." };
                let stroke = normalized.value;
                if (command.type === "delete")
                    operations.push({ type: "delete", annotationId: annotation.id, expectedRevision: annotation.revision! });
                else if (command.type === "duplicate") {
                    const id = crypto.randomUUID(), next = transformStroke(stroke, { kind: "move", dx: command.offset?.dx ?? 16, dy: command.offset?.dy ?? 16 }, data.width, data.height);
                    if (!next)
                        return { ok: false, reason: "Could not copy selection." };
                    operations.push({ type: "create", annotationId: id, floorId: annotation.floor_id, pageIndex: annotation.pageIndex, kind: annotation.kind, stroke: { ...next, geometry: next.geometry!, ...(stroke.textMarkup ? { textMarkup: translatePastedStroke(stroke, data.width, data.height, data.width, data.height, command.offset?.dx ?? 16, command.offset?.dy ?? 16).textMarkup } : {}), stackOrder: command.offset ? next.stackOrder : copyRank(`native:${annotation.id}`), locked: false } });
                    nativeCopies.push({ ...annotation, id, stroke: { ...next, geometry: next.geometry!, ...(stroke.textMarkup ? { textMarkup: translatePastedStroke(stroke, data.width, data.height, data.width, data.height, command.offset?.dx ?? 16, command.offset?.dy ?? 16).textMarkup } : {}), stackOrder: command.offset ? next.stackOrder : copyRank(`native:${annotation.id}`), locked: false } });
                }
                else {
                    if(command.type==='text'&&stroke.text){const patch=command.patch;stroke={...stroke,...(patch.color===undefined?{}:{color:patch.color}),...(patch.opacity===undefined?{}:{opacity:patch.opacity}),...(patch.lineStyle===undefined?{}:{lineStyle:patch.lineStyle}),text:{...stroke.text,...(patch.fontSizePx===undefined?{}:{fontSizePx:patch.fontSizePx}),...(patch.value===undefined?{}:{value:patch.value}),...(patch.format?{format:{...stroke.text.format,...patch.format}}:{})}};}
                    if (command.type === "paint" && command.paintRole === 'box' && stroke.text) {
                        const {color,widthPx,opacity,fillColor,fillOpacity,lineStyle,cloudIntensity}=command.patch;
                        stroke={...stroke,...(lineStyle===undefined?{}:{lineStyle}),text:{...stroke.text,format:{...stroke.text.format,
                          ...(color===undefined?{}:{borderColor:color}),...(widthPx===undefined?{}:{borderWidth:widthPx}),...(opacity===undefined?{}:{borderOpacity:opacity}),
                          ...(fillColor===undefined?{}:{fillColor:fillColor==='none'?'transparent':fillColor}),...(fillOpacity===undefined?{}:{fillOpacity}),...(cloudIntensity===undefined?{}:{cloudIntensity})}}};
                    }
                    else if (command.type === "paint") {
                        const { cloudIntensity, fillColor, fillOpacity, text: importedText, borderOpacity, ...patch } = command.patch;void importedText;void borderOpacity;
                        stroke = { ...stroke, ...patch, ...(stroke.shape ? { shape: { ...stroke.shape, ...(cloudIntensity === undefined ? {} : {cloudIntensity}), ...(fillColor === undefined ? {} : { fillColor }), ...(fillOpacity === undefined ? {} : { fillOpacity }) } } : {}), ...(stroke.text && command.patch.widthPx ? { widthPx: stroke.widthPx, text: { ...stroke.text, fontSizePx: Math.max(6, command.patch.widthPx) } } : {}) };
                    }
                    if (command.type === "lock")
                        stroke = { ...stroke, locked: command.locked };
                    if (command.type === "arrange")
                        stroke = { ...stroke, stackOrder: command.order ?? ranks?.get(`native:${annotation.id}`) };
                    if (command.type === "transform") {
                        const next = transformStroke(stroke, hostTransform!, data.width, data.height);
                        if (!next)
                            return { ok: false, reason: "Could not transform selection." };
                        stroke = { ...next, geometry: next.geometry! };
                    }
                    operations.push({ type: "update", annotationId: annotation.id, expectedRevision: annotation.revision!, stroke });
                }
                if(command.type!=="duplicate")nativeBefore.push(command.type === "arrange" && annotation.stroke.stackOrder === undefined ? { ...annotation, stroke: { ...annotation.stroke, stackOrder: pageMarkRecords(walkthroughId, host.pageKey).find(mark => mark.key === `native:${annotation.id}`)?.rank ?? 1000000 } } : annotation);
            }
            const imported = data.imported;
            if (!imported)
                continue;
            const { scope, width, height } = imported;
            const importedTargets=command.type==='transform'?imported.annotations.filter(annotation=>!importedMarkupKind(annotation.subtype)):imported.annotations;
            if(!importedTargets.length)continue;
            const before = importedTargets.map(annotation => importedPdfAnnotationProposal(annotation, width, height));
            const edits = await Promise.all(importedTargets.map(async annotation => {
                let after = { ...annotation };
                if (command.type === "delete")
                    after.hidden = true;
                if(command.type==='text'&&annotation.subtype.toLowerCase()==='freetext'){
                    after.style=importedTextPatch(annotation,command.patch);
                    const withoutColor=(text:typeof after.style.text)=>{const {color,...rest}=text??{};void color;return rest;};
                    if(importedTextNeedsLayout(after.style.text)&&JSON.stringify(withoutColor(after.style.text))!==JSON.stringify(withoutColor(annotation.style?.text))){
                      if(Array.from(importedTextModel(after).value??'').length>IMPORTED_TEXT_MAX_LENGTH)throw new Error(`Use at most ${IMPORTED_TEXT_MAX_LENGTH} characters.`);
                      const {importedTextReflowHeight}=await import('@/lib/pdf-export/imported-text-appearance');
                      after.height=Math.min(height-after.top,importedTextReflowHeight(importedTextModel(after),after.width,await metrics()));
                      const delta=(after.height-annotation.height)/2,radians=annotation.rotation*Math.PI/180;
                      after.left-=Math.sin(radians)*delta;after.top+=(Math.cos(radians)-1)*delta;
                      // The existing proposal clamp still fits edits at page edges.
                    }
                }
                if (command.type === "paint") {
                    const {opacity,...paint}=command.patch;
                    const patch=command.paintRole==='box'&&annotation.subtype.toLowerCase()==='freetext'?{...paint,...(opacity===undefined?{}:{borderOpacity:opacity})}:command.patch;
                    after.style = { ...(annotation.metadata.fillColor ? { fillColor: annotation.metadata.fillColor } : {}), ...after.style, ...patch };
                }
                if (command.type === "lock")
                    after.style = { ...after.style, locked: command.locked };
                if (command.type === "arrange")
                    after.style = { ...after.style, order: command.order ?? ranks?.get(`imported:${annotation.id}`) };
                if (command.type === "duplicate")
                    after = { ...after, id: `copy:${crypto.randomUUID()}`, copySourceId: annotation.copyOrigin?.annotation.id ?? annotation.copySourceId ?? annotation.id, copyOrigin: copyOriginFor(annotation, scope), left: Math.min(width - after.width, after.left + (command.offset?.dx ?? 16)), top: Math.min(height - after.height, after.top + (command.offset?.dy ?? 16)), editRevision: 0, style: { ...after.style, ...(after.style?.opacity===undefined&&after.sourceOpacity!==undefined&&after.sourceOpacity!==1?{opacity:after.sourceOpacity}:{}), order: command.offset ? after.style?.order : copyRank(`imported:${annotation.id}`), locked: false } };
                if (command.type === "transform") {
                    const t = hostTransform!;
                    if (t.kind === "move")
                        after = { ...after, left: after.left + t.dx, top: after.top + t.dy };
                    if (t.kind === "resize")
                        after = { ...after, left: t.anchorX + (after.left - t.anchorX) * t.scaleX, top: t.anchorY + (after.top - t.anchorY) * t.scaleY, width: after.width * t.scaleX, height: after.height * t.scaleY };
                    if (t.kind === "rotate") {
                        const r = t.angleDeg * Math.PI / 180, cx = after.left + after.width / 2, cy = after.top + after.height / 2, x = t.cx + (cx - t.cx) * Math.cos(r) - (cy - t.cy) * Math.sin(r), y = t.cy + (cx - t.cx) * Math.sin(r) + (cy - t.cy) * Math.cos(r);
                        after = { ...after, left: x - after.width / 2, top: y - after.height / 2, rotation: after.rotation + t.angleDeg };
                    }
                }
                return importedPdfAnnotationProposal(after, width, height);
            }));
            groups.push({ floorId: scope.floorId, assetId: scope.assetId, sourceAssetId: scope.sourceAssetId, pageIndex: scope.pageIndex, edits });
            beforeGroups.push({ ...groups.at(-1)!, edits: command.type === "duplicate" ? edits.map(edit => ({ ...edit, hidden: true })) : before });
        }
        for (let index = groups.length - 1; index >= 0; index--) {
            const earlier = groups.findIndex((group, other) => other < index && group.assetId === groups[index]!.assetId && group.pageIndex === groups[index]!.pageIndex);
            if (earlier < 0)
                continue;
            groups[earlier]!.edits.push(...groups[index]!.edits);
            beforeGroups[earlier]!.edits.push(...beforeGroups[index]!.edits);
            groups.splice(index, 1);
            beforeGroups.splice(index, 1);
        }
        if(!operations.length&&!groups.length)return {ok:true};
        const result = await commitSelectedAnnotationEditsAction({ walkthroughId, mutationId: markup?.mutationId??crypto.randomUUID(), operations, groups });
        if (!result.ok) {
            dispatchWalkthroughEvent("walkthrough.selection.mutation.failed", { walkthroughId, reason: result.reason });
            return result;
        }
        if(markup)finishSelectedMarkup(walkthroughId,markup.mutationId);
        operations.forEach(operation => { const row = result.annotations.find(row => row.id === operation.annotationId); if (row)
            recordNativeMarkRevision(walkthroughId, row.id, operation.type === "create" ? 0 : operation.expectedRevision, row.revision); });
        const records = result.annotations.flatMap(row => { const original = [...nativeCopies, ...nativeBefore].find(annotation => annotation.id === row.id); return original ? [{ ...original, stroke: row.stroke ?? original.stroke, revision: row.revision, updated_at: row.updatedAt }] : []; });
        dispatchWalkthroughEvent("walkthrough.selection.mutation.confirmed", { walkthroughId, annotations: records.filter(record => !result.annotations.find(row => row.id === record.id)?.deletedAt), deletedIds: result.annotations.filter(row => row.deletedAt).map(row => row.id) });
        for (const group of result.groups)
            publishConfirmedImportedEdits({ walkthroughId, ...group }, group.edits, groups.find(before => before.assetId === group.assetId && before.pageIndex === group.pageIndex)!.edits);
        const changedRows=result.annotations.filter(row=>nativeBefore.some(before=>before.id===row.id));
        const savedHistory=historyCommandForSavedMutation({walkthroughId,changes:nativeBefore.map(annotation=>({annotation,stroke:changedRows.find(row=>row.id===annotation.id)?.deletedAt?null:records.find(record=>record.id===annotation.id)!.stroke})),rows:changedRows});
        const copiesHistory=historyCommandForCopies(records.filter(record=>nativeCopies.some(copy=>copy.id===record.id)));
        const nativeHistory={undo:{changes:[...(savedHistory?.undo.changes??[]),...(copiesHistory?.undo.changes??[])]},redo:{changes:[...(savedHistory?.redo.changes??[]),...(copiesHistory?.redo.changes??[])]}};
        const revisions = (index: number, id: string) => result.groups[index]!.edits.find(edit => edit.sourceId === id)!.revision;
        const undoGroups = beforeGroups.map((group, index) => ({ ...group, edits: group.edits.map(edit => ({ ...edit, expectedRevision: revisions(index, edit.sourceId) })) }));
        const redoGroups = result.groups.map(group => ({ ...group, edits: group.edits.map(edit => ({ sourceId: edit.sourceId, box: edit.box, rotationDeg: edit.rotationDeg, hidden: edit.hidden, style: edit.style, copySourceId: edit.copySourceId, copyOrigin: edit.copyOrigin, expectedRevision: edit.revision })) }));
        const history: AnnotationHistoryMutationCommand = { walkthroughId, undo: { mutationId: crypto.randomUUID(), changes: nativeHistory?.undo.changes ?? [], selectedGroups: undoGroups }, redo: { mutationId: crypto.randomUUID(), changes: nativeHistory?.redo.changes ?? [], selectedGroups: redoGroups } };
        if (gateHeld) {
            gate!.release();
            gateHeld = false;
        }
        publishImportedHistory(history, []);
        if (command.type === "duplicate" || command.type === "markup" && nativeCopies.length && groups.length) {
            dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", { walkthroughId, annotationIds: records.map(record => record.id) });
            if(command.type==='duplicate')for(const host of hosts){const imported=host.data?.imported;if(imported?.annotations.some(annotation=>importedMarkupKind(annotation.subtype))&&!result.groups.some(group=>group.assetId===imported.scope.assetId&&group.pageIndex===imported.scope.pageIndex))dispatchWalkthroughEvent('walkthrough.pdfAnnotations.selection.changed',{walkthroughId,pageKey:host.pageKey,annotationIds:[]});}
            result.groups.forEach(group => { const host = hosts.find(host => host.data?.imported?.scope.assetId === group.assetId && host.data.imported.scope.pageIndex === group.pageIndex); dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", { walkthroughId, pageKey: host?.pageKey, annotationIds: group.edits.filter(edit=>!edit.hidden).map(edit => edit.sourceId) }); });
        }
        return { ok: true };
    }
    catch (error) {
        console.warn("[selection:save-failed]", error instanceof Error ? error.message : "Unexpected error");
        dispatchWalkthroughEvent("walkthrough.selection.mutation.failed", { walkthroughId, reason: "Could not save selection. Try again." });
        return { ok: false, reason: "Could not save selection. Try again." };
    }
    finally {
        setSelectedMarkBusy(walkthroughId, false);
        if (gateHeld)
            gate!.release();
    }
}
