"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { serverWatch, useServerReached } from "@/lib/server-watch";
import { createClient } from "@/utils/supabase/client";
import { countLabel } from "@/vendor/survey-home/countLabel.js";
import { LIBRARY_KIND, LIBRARY_SCOPE, LIBRARY_WORDS, libraryOutline, manageRefusal, type LibraryEntry, type LibraryScope } from "@/vendor/survey-home/library/libraryModel.js";
import { failureReason } from "@/vendor/survey-home/failureWords.js";
import { libraryStatusLine, libraryStoreFor, type LibraryChange, type LibraryState } from "@/vendor/survey-home/library/libraryStore.js";
import { FIELD, ICON_BUTTON, LABEL, PAGE_CARD, PAGE_COUNT, PAGE_HEAD, PAGE_HEAD_ACTIONS, PAGE_HEAD_COUNT, PAGE_HEAD_TITLE, PAGE_TITLE, buttonClass } from "./home-control-classes";
import { HomeEmptyState } from "./home-empty-state";
import { HomeIcon } from "./home-icons";
import { HomeNameDialog, type AskName } from "./home-name-dialog";
import { useHomePhone } from "./home-pointer";
import { HomeRowMenu, RowMoreButton, useRowMenu, type RowMenuItem } from "./home-row-menu";
import { useHomeToast } from "./home-toast";
import { PhoneHeaderRow } from "./phone-header";
import { readMyCompany } from "./project-data";

const NOTHING: LibraryState = { entries: [], outbox: [], company: null, serverRows: [], status: "idle", error: "" };
const ROW = "group/row flex min-h-10 items-center gap-2 border-b border-[var(--rule)] py-1 pl-3.5 pr-2 transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] desk:hover:bg-[var(--bg-elev-2)] phone:py-0 pointer-coarse:py-0";

/**
 * Library: My library, and the Company library once the person is in a
 * company. It is Survey's own list (LibraryScreen.jsx) on Survey's table and
 * rules, so a Category added in one app shows in all three. A change made
 * offline waits on this device and is sent when there is a connection.
 */
export function LibraryPanel({ userId, phoneHeaderSlot = null, onPhoneTitle }: {
  userId: string;
  phoneHeaderSlot?: HTMLElement | null;
  /** The phone's header row is outside this page, so it is told the title. */
  onPhoneTitle?: (title: string | null) => void;
}) {
  const store = useMemo(() => libraryStoreFor({ client: createClient().schema("public"), userId, loadCompany: readMyCompany }), [userId]);
  const state = useSyncExternalStore(
    (listener) => store?.subscribe(listener) ?? (() => {}),
    () => store?.getState() ?? NOTHING,
    () => NOTHING,
  );
  const toast = useHomeToast();
  const phone = useHomePhone();
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const { menu, open: openMenu, close: closeMenu } = useRowMenu<LibraryEntry>();
  const [view, setView] = useState<LibraryScope>(LIBRARY_SCOPE.MINE);
  const [newName, setNewName] = useState("");
  const [asking, setAsking] = useState<AskName | null>(null);
  // Until the server has answered once, an empty list says nothing: it may
  // only be this device that has no copy yet.
  const [checked, setChecked] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!store) return;
    let live = true;
    void store.ready().then(() => store.refresh()).catch(() => {}).finally(() => { if (live) setChecked(true); });
    return () => { live = false; };
  }, [store]);
  // The server is back: read the list again, so nobody has to press anything.
  const reached = useServerReached();
  const wasReached = useRef(reached);
  useEffect(() => {
    if (reached && !wasReached.current) void store?.refresh().catch(() => {});
    wasReached.current = reached;
  }, [reached, store]);
  const { show } = toast;
  useEffect(() => { if (state.error) show({ kind: "warn", text: state.error }); }, [show, state.error]);

  const company = state.company;
  const scope = company ? view : LIBRARY_SCOPE.MINE;
  const outline = libraryOutline(state.entries, scope === LIBRARY_SCOPE.COMPANY ? { scope, companyId: company?.id } : { scope, userId });
  // A list that could not be read is not an empty one (Survey's LibraryScreen).
  const unread = outline.length === 0 && (!checked || !reached || state.status === "offline");
  const failed = unread && (!reached || state.status === "offline");
  // The suite's save words (Survey's LibraryScreen).
  const line = libraryStatusLine(state);
  const status = line === "Syncing…" ? "Saving..." : line !== "Synced" ? line : !reached ? "Offline" : unread ? "Loading…" : "Up to date";
  const title = company ? "Library" : LIBRARY_WORDS.mine;
  useLayoutEffect(() => {
    onPhoneTitle?.(title);
    return () => onPhoneTitle?.(null);
  }, [onPhoneTitle, title]);

  const report = (change: LibraryChange | undefined) => {
    if (change && !change.ok && change.reason) show({ kind: "warn", text: change.reason });
    return Boolean(change?.ok);
  };

  const menuItems = (entry: LibraryEntry): RowMenuItem[] => {
    const reason = manageRefusal(entry, { userId, company }) || null;
    return [
      ...(entry.kind === LIBRARY_KIND.CATEGORY ? [{ key: "type", label: "Add Category Type", icon: <HomeIcon name="plus" /> }] : []),
      { key: "rename", label: "Rename", icon: <HomeIcon name="edit" />, reason },
      { key: "remove", label: "Remove", icon: <HomeIcon name="trash" />, danger: true, reason },
    ];
  };

  async function pickItem(key: string) {
    const entry = menu?.row;
    closeMenu();
    if (!entry) return;
    if (key === "type") {
      setAsking({
        title: `New Category Type under “${entry.name}”`, label: "Category Type", placeholder: "PTZ", action: "Add",
        onSave: (name) => report(store?.add({ kind: LIBRARY_KIND.CATEGORY_TYPE, name, parentId: entry.id, scope })),
      });
    } else if (key === "rename") {
      setAsking({
        title: `Rename “${entry.name}”`, label: entry.kind === LIBRARY_KIND.CATEGORY ? "Category" : "Category Type", initial: entry.name, action: "Rename",
        onSave: (name) => report(store?.rename(entry.id, name)),
      });
    } else if (await confirm({
      title: `Remove “${entry.name}”?`,
      message: "Templates linked to it keep their Categories and checklists. Only the library entry goes.",
      confirmLabel: "Remove",
      danger: true,
    })) report(store?.remove(entry.id));
  }

  const row = (entry: LibraryEntry, count: string | null, type = false) => (
    <div
      className={`${ROW} ${type ? "pl-[34px]!" : ""} ${menu?.row?.id === entry.id ? "bg-[var(--bg-elev-2)]" : ""}`}
      data-library-entry={entry.id}
      onContextMenu={(event) => {
        event.preventDefault();
        openMenu(entry, { x: event.clientX, y: event.clientY, touch: phone, fromPointer: true });
      }}
    >
      <span className={`min-w-0 flex-1 truncate text-[13px] ${type ? "text-[var(--ink-soft)]" : "font-medium text-[var(--ink)]"}`} data-tip={entry.name}>{entry.name}</span>
      {count ? <span className="flex-none text-[12px] tabular-nums text-[var(--ink-muted)]">{count}</span> : null}
      <RowMoreButton name={entry.name} open={menu?.row?.id === entry.id} onOpen={(at) => openMenu(entry, at)} />
    </div>
  );

  const phoneHead = phone && phoneHeaderSlot;
  const tabs = company ? (
    <div role="tablist" aria-label="Library" className="inline-flex gap-0.5 rounded-[8px] border border-[var(--rule)] bg-[var(--paper)] p-0.5">
      {[LIBRARY_SCOPE.MINE, LIBRARY_SCOPE.COMPANY].map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={scope === key}
          onClick={() => setView(key)}
          className={`h-[26px] rounded-[6px] px-3 text-[12px] font-medium leading-none transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] phone:h-9 ${
            scope === key ? "cursor-default bg-[var(--bg-elev-3)] text-[var(--ink)]" : "cursor-pointer text-[var(--ink-soft)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--ink)]"
          }`}
        >{LIBRARY_WORDS[key]}</button>
      ))}
    </div>
  ) : null;

  return (
    <main data-home-docs="" className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--paper-deep)]" data-surface="home" data-surface-current="">
      {phoneHead ? <PhoneHeaderRow slot={phoneHeaderSlot} count={status} countTestId="library-status">{null}</PhoneHeaderRow> : null}
      {phoneHead && !tabs ? <div data-toast-chrome="" className="h-[11px] flex-none border-b border-[var(--rule)]" /> : (
        <header data-toast-chrome="" className={`${PAGE_HEAD} phone:px-3`}>
          {phoneHead ? null : (
            <div className={PAGE_HEAD_TITLE}>
              <h1 className={PAGE_TITLE}>{title}</h1>
              <div className={PAGE_HEAD_COUNT}><span role="status" data-testid="library-status">{status}</span></div>
            </div>
          )}
          {tabs ? <div className={`${PAGE_HEAD_ACTIONS} phone:ml-0`}>{tabs}</div> : null}
        </header>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 phone:px-2.5 phone:pb-2.5 phone:pt-2">
        <div className={`${PAGE_CARD} overflow-hidden`} data-testid="library-card">
          <div className="flex items-center justify-between pb-0.5 pl-3.5 pr-2 pt-2.5">
            <h2 className={LABEL}>Categories<span className={`ml-1.5 font-normal tabular-nums ${PAGE_COUNT}`}>{unread ? null : outline.length}</span></h2>
            <button type="button" aria-label="Add Category" data-tip="Add Category" data-tip-side="below" className={`${ICON_BUTTON} phone:-my-0.5 pointer-coarse:-my-0.5 [&_svg]:h-4! [&_svg]:w-4!`} onClick={() => field.current?.focus()}>
              <HomeIcon name="plus" size={16} />
            </button>
          </div>
          <form
            className="flex items-center gap-2 border-b border-[var(--rule)] px-3.5 pb-2.5 pt-1.5"
            onSubmit={(event) => {
              event.preventDefault();
              if (report(store?.add({ kind: LIBRARY_KIND.CATEGORY, name: newName, scope }))) setNewName("");
            }}
          >
            <input
              ref={field}
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="New Category, such as Camera"
              aria-label={`New Category in ${LIBRARY_WORDS[scope]}`}
              maxLength={120}
              className={`h-7 min-w-0 flex-1 rounded-[6px] bg-[var(--paper-deep)] px-2.5 text-[13px] pointer-coarse:h-11 phone:h-11 phone:text-[16px] ${FIELD}`}
            />
            <button type="submit" className={buttonClass("primary")} disabled={!newName.trim()}>Add</button>
          </form>
          {outline.length ? (
            <ul aria-label={LIBRARY_WORDS[scope]} className="[&>li:last-child>:last-child]:border-b-0 [&>li:last-child>ul>li:last-child>div]:border-b-0">
              {outline.map((category) => (
                <li key={category.id}>
                  {row(category, category.types.length ? countLabel(category.types.length, "type") : null)}
                  {category.types.length ? (
                    <ul aria-label={`${category.name} Category Types`}>
                      {category.types.map((type) => <li key={type.id}>{row(type, null, true)}</li>)}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : failed ? (
            <HomeEmptyState
              icon="library"
              line="Couldn’t load your library"
              description={failureReason({ message: "Failed to fetch" })}
              actionLabel="Try again"
              actionIcon={null}
              onAction={() => { serverWatch.ask(); void store?.refresh().catch(() => {}); }}
            />
          ) : checked ? (
            scope === LIBRARY_SCOPE.COMPANY
              ? <HomeEmptyState icon="library" line="Nothing in the Company library yet" description="Categories your team adds show here. Add one above." />
              : <HomeEmptyState icon="library" line="Your library is empty" description="Name a Category in a template, or add one above." />
          ) : null}
        </div>
      </div>
      <HomeRowMenu
        at={menu?.at ?? null}
        label={`Actions for ${menu?.row?.name ?? ""}`}
        width={180}
        items={menu ? menuItems(menu.row) : []}
        onPick={(key) => void pickItem(key)}
        onExplain={(reason) => show({ text: reason })}
        onClose={closeMenu}
      />
      {asking ? <HomeNameDialog {...asking} onClose={() => setAsking(null)} /> : null}
      {confirmDialog}
      {toast.node}
    </main>
  );
}
