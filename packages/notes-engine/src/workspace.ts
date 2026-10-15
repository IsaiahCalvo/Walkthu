import {
  AwarenessStore, StoreContainer, nanoid,
  type Doc, type DocMeta, type DocsPropertiesMeta, type ExtensionType,
  type GetStoreOptions, type RemoveStoreOptions, type Store, type Workspace, type WorkspaceMeta, type YBlock,
} from "@blocksuite/store";
import { BlobEngine } from "@blocksuite/affine/sync";
import { NoopLogger } from "@blocksuite/affine/global/utils";
import { Subject } from "rxjs";
import { Awareness } from "y-protocols/awareness.js";
import * as Y from "yjs";
import { NotesMediaBlobSource, type NotesMediaLoader } from "./media-source";

/** App-owned implementation of the published Workspace/Doc interfaces. */
class NotesMeta implements WorkspaceMeta {
  private readonly entries = new Map<string, DocMeta>();
  private props: DocsPropertiesMeta = {};
  docMetaAdded = new Subject<string>();
  docMetaRemoved = new Subject<string>();
  docMetaUpdated = new Subject<void>();
  get docMetas() { return [...this.entries.values()]; }
  get docs() { return this.docMetas; }
  get properties() { return this.props; }
  initialize() {}
  addDocMeta(meta: DocMeta) { this.entries.set(meta.id, meta); this.docMetaAdded.next(meta.id); this.docMetaUpdated.next(); }
  getDocMeta(id: string) { return this.entries.get(id); }
  setDocMeta(id: string, props: Partial<DocMeta>) { const old = this.entries.get(id); if (old) { this.entries.set(id, { ...old, ...props, id }); this.docMetaUpdated.next(); } }
  removeDocMeta(id: string) { if (this.entries.delete(id)) { this.docMetaRemoved.next(id); this.docMetaUpdated.next(); } }
  setProperties(props: DocsPropertiesMeta) { this.props = props; this.docMetaUpdated.next(); }
  dispose() { this.docMetaAdded.complete(); this.docMetaRemoved.complete(); this.docMetaUpdated.complete(); }
}

export class NotesDoc implements Doc {
  readonly spaceDoc: Y.Doc;
  readonly yBlocks: Y.Map<YBlock>;
  readonly rootDoc: Y.Doc;
  readonly awarenessStore: AwarenessStore;
  private readonly stores = new Set<Store>();
  private readonly container: StoreContainer;
  ready = false;
  loaded = true;
  constructor(readonly id: string, readonly workspace: NotesWorkspace) {
    this.rootDoc = workspace.doc;
    this.awarenessStore = workspace.awarenessStore;
    this.spaceDoc = new Y.Doc({ guid: id });
    this.rootDoc.getMap("spaces").set(id, this.spaceDoc);
    this.yBlocks = this.spaceDoc.getMap<YBlock>("blocks");
    this.container = new StoreContainer(this);
  }
  get meta() { return this.workspace.meta.getDocMeta(this.id); }
  load(init?: () => void) { if (!this.ready) { this.spaceDoc.load(); init?.(); this.ready = true; } }
  clear() { this.yBlocks.clear(); }
  getStore(options: GetStoreOptions = {}) {
    const store = this.container.getStore({ ...options, id: options.id ?? this.id, extensions: [...this.workspace.extensions, ...(options.extensions ?? [])] });
    this.stores.add(store); return store;
  }
  removeStore(options: RemoveStoreOptions) { this.container.removeStore(options); }
  remove() { this.workspace.removeDoc(this.id); }
  dispose() {
    for (const store of this.stores) { store.history.undoManager.destroy(); store.dispose(); }
    this.stores.clear(); this.spaceDoc.destroy(); this.ready = false; this.loaded = false;
  }
}

export class NotesWorkspace implements Workspace {
  readonly doc: Y.Doc;
  readonly meta = new NotesMeta();
  readonly docs = new Map<string, NotesDoc>();
  readonly idGenerator = nanoid;
  readonly awarenessStore: AwarenessStore;
  readonly mediaSource: NotesMediaBlobSource;
  readonly blobSync: BlobEngine;
  readonly slots = { docListUpdated: new Subject<void>() };
  constructor(readonly id: string, readonly extensions: ExtensionType[], loadMedia?: NotesMediaLoader) {
    this.mediaSource = new NotesMediaBlobSource(loadMedia);
    this.blobSync = new BlobEngine(this.mediaSource, [], new NoopLogger());
    this.doc = new Y.Doc({ guid: `notes-workspace:${id}` });
    this.awarenessStore = new AwarenessStore(new Awareness(this.doc));
  }
  createDoc(id = nanoid()) {
    if (this.docs.has(id)) throw new Error("A Notes document with this ID already exists.");
    const doc = new NotesDoc(id, this); this.docs.set(id, doc);
    this.meta.addDocMeta({ id, title: "", tags: [], createDate: Date.now() });
    this.slots.docListUpdated.next(); return doc;
  }
  getDoc(id: string) { return this.docs.get(id) ?? null; }
  setMediaLoader(loader?: NotesMediaLoader) { this.mediaSource.setLoader(loader); }
  seedMedia(sourceId: string, blob: Blob) { return this.mediaSource.seed(sourceId, blob); }
  removeDoc(id: string) { const doc = this.docs.get(id); if (!doc) return; this.docs.delete(id); doc.dispose(); this.doc.getMap("spaces").delete(id); this.meta.removeDocMeta(id); this.slots.docListUpdated.next(); }
  dispose() { for (const doc of this.docs.values()) doc.dispose(); this.docs.clear(); this.blobSync.stop(); this.mediaSource.dispose(); this.awarenessStore.destroy(); this.meta.dispose(); this.slots.docListUpdated.complete(); this.doc.destroy(); }
}
