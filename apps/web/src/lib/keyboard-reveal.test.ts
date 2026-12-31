// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { hangOnPlan, registerKeyboardPan, releaseKeyboardRoom, revealAboveKeyboard, revealAfterTurn, revealFocusedField, visibleBottomPx } from "./keyboard-reveal";

function scroller(scrollHeight: number, clientHeight: number): HTMLDivElement {
  const el = document.createElement("div");
  Object.defineProperty(el, "scrollHeight", { value: scrollHeight });
  Object.defineProperty(el, "clientHeight", { value: clientHeight });
  el.style.overflowY = "auto";
  return el;
}

function field(top: number, bottom: number): HTMLTextAreaElement {
  const el = document.createElement("textarea");
  el.getBoundingClientRect = () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON() {} }) as DOMRect;
  return el;
}

function win(innerHeight: number, vvHeight: number | null) {
  return {
    innerHeight,
    getComputedStyle: window.getComputedStyle.bind(window),
    visualViewport: vvHeight === null ? null : { height: vvHeight, offsetTop: 0 },
  };
}

describe("revealAboveKeyboard", () => {
  it("scrolls the plan so a box under the keyboard sits above it", () => {
    const plan = scroller(3000, 800);
    const box = field(600, 680);
    plan.appendChild(box);
    document.body.appendChild(plan);
    // Keyboard covers the bottom 360px of an 800px screen.
    const moved = revealAboveKeyboard(box, { win: win(800, 440), marginPx: 16 });
    expect(moved).toBe(680 + 16 - 440);
    expect(plan.scrollTop).toBe(256);
    plan.remove();
  });

  it("moves the list around a list too, before the field goes behind the inner list's head (KAL-1018)", () => {
    // A template on an iPad: the Node card, with a scroll of its own, stands
    // under the keyboard at the foot of a page that scrolls.
    const page = scroller(2500, 1100);
    const card = scroller(1700, 600);
    const box = field(0, 0);
    const rect = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON() {} }) as DOMRect;
    page.getBoundingClientRect = () => rect(57, 1160);
    card.getBoundingClientRect = () => rect(1107 - page.scrollTop, 1707 - page.scrollTop);
    const top = () => 1219 - page.scrollTop - card.scrollTop;
    box.getBoundingClientRect = () => rect(top(), top() + 44);
    card.appendChild(box);
    page.appendChild(card);
    document.body.append(page);
    revealAboveKeyboard(box, { win: win(1180, 862) });
    expect(top() + 44).toBe(862 - 16);
    expect(top()).toBeGreaterThan(card.getBoundingClientRect().top);
    page.remove();
  });

  it("does nothing while the keyboard is down or the box is clear of it", () => {
    const plan = scroller(3000, 800);
    const box = field(100, 180);
    plan.appendChild(box);
    document.body.appendChild(plan);
    expect(revealAboveKeyboard(box, { win: win(800, null) })).toBe(0);
    expect(revealAboveKeyboard(box, { win: win(800, 440) })).toBe(0);
    expect(plan.scrollTop).toBe(0);
    plan.remove();
  });

  it("keeps a tall box's top in view", () => {
    const plan = scroller(3000, 800);
    const box = field(300, 900);
    plan.appendChild(box);
    document.body.appendChild(plan);
    expect(revealAboveKeyboard(box, { win: win(800, 440), marginPx: 16 })).toBe(284);
    plan.remove();
  });

  it("reads the visible bottom from the visual viewport", () => {
    expect(visibleBottomPx(win(800, 440))).toBe(440);
    expect(visibleBottomPx(win(800, null))).toBe(800);
  });
});

describe("keyboard room", () => {
  function room(): HTMLDivElement {
    const el = document.createElement("div");
    el.setAttribute("data-keyboard-room", "");
    document.body.appendChild(el);
    return el;
  }

  it("lifts the room when the plan can't scroll, and lowers it when the keyboard goes", () => {
    const plan = room();
    const box = field(600, 680);
    plan.appendChild(box);
    expect(revealAboveKeyboard(box, { win: win(800, 440), marginPx: 16 })).toBe(256);
    expect(plan.style.transform).toBe("translateY(-256px)");
    releaseKeyboardRoom(document);
    expect(plan.style.transform).toBe("");
    plan.remove();
  });

  it("reads the keyboard from native's inset when the web page can't see it", () => {
    const plan = room();
    const box = field(600, 680);
    plan.appendChild(box);
    expect(visibleBottomPx(win(800, 800), 360)).toBe(440);
    expect(revealAboveKeyboard(box, { win: win(800, 800), marginPx: 16, nativeInset: 360 })).toBe(256);
    expect(plan.style.transform).toBe("translateY(-256px)");
    // Keyboard down: the room comes back.
    revealAboveKeyboard(box, { win: win(800, 800), marginPx: 16, nativeInset: 0 });
    expect(plan.style.transform).toBe("");
    plan.remove();
  });

  it("never stacks a second lift on one already shown", () => {
    const plan = room();
    const box = field(600 - 256, 680 - 256);
    plan.appendChild(box);
    plan.style.transform = "translateY(-256px)";
    plan.style.setProperty("--keyboard-room-lift", "256");
    expect(revealAboveKeyboard(box, { win: win(800, 440), marginPx: 16 })).toBe(0);
    expect(plan.style.transform).toBe("translateY(-256px)");
    plan.remove();
  });

  it("pans a plan that moves by a transform, then pans back what it took (KAL-970)", () => {
    const plan = document.createElement("div");
    const box = field(600, 680);
    plan.appendChild(box);
    document.body.appendChild(plan);
    const pans: number[] = [];
    const unregister = registerKeyboardPan(plan, { panBy: (dy) => (pans.push(dy), dy), pending: () => 0 });
    expect(revealAboveKeyboard(box, { win: win(800, 440), marginPx: 16 })).toBe(256);
    expect(pans).toEqual([256]);
    releaseKeyboardRoom();
    expect(pans).toEqual([256, -256]);
    releaseKeyboardRoom();
    expect(pans).toEqual([256, -256]);
    unregister();
    plan.remove();
  });

  it("counts a pan still gliding as done, so a second call adds nothing", () => {
    const plan = document.createElement("div");
    const box = field(600, 680);
    plan.appendChild(box);
    document.body.appendChild(plan);
    const pans: number[] = [];
    const unregister = registerKeyboardPan(plan, { panBy: (dy) => (pans.push(dy), dy), pending: () => 256 });
    expect(revealAboveKeyboard(box, { win: win(800, 440), marginPx: 16 })).toBe(0);
    expect(pans).toEqual([]);
    unregister();
    plan.remove();
  });
});

describe("a box drawn on body that hangs on the plan", () => {
  it("lifts the plan it hangs on, not itself", () => {
    const plan = document.createElement("div");
    plan.setAttribute("data-keyboard-room", "");
    const handle = plan.appendChild(document.createElement("button"));
    const box = document.createElement("span");
    const input = box.appendChild(field(420, 448));
    document.body.append(plan, box);
    const unhang = hangOnPlan(box, handle);
    revealAboveKeyboard(input, { win: win(667, 407) });
    expect(plan.style.transform).toBe(`translateY(-${448 + 16 - 407}px)`);
    releaseKeyboardRoom(document);
    expect(plan.style.transform).toBe("");
    unhang();
    expect(revealAboveKeyboard(input, { win: win(667, 407) })).toBe(0);
    plan.remove();
    box.remove();
  });
});

describe("revealFocusedField", () => {
  it("brings a long form's button up with the last field, but not with a field too far above it (KAL-1018)", async () => {
    const at = (top: number, bottom: number) => () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON() {} }) as DOMRect;
    const page = scroller(3000, 800);
    const form = document.createElement("form");
    form.getBoundingClientRect = at(-300, 560);
    const first = document.createElement("input");
    first.getBoundingClientRect = at(120, 160);
    const last = document.createElement("input");
    last.getBoundingClientRect = at(380, 420);
    const save = document.createElement("button");
    save.getBoundingClientRect = at(510, 554);
    form.append(first, last, save);
    page.appendChild(form);
    document.body.appendChild(page);
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("visualViewport", { height: 440, offsetTop: 0 });
    first.focus();
    expect(revealFocusedField()).toBe(0);
    last.focus();
    expect(revealFocusedField()).toBe(554 + 16 - 440);
    vi.unstubAllGlobals();
    page.remove();
  });

  it("takes a sheet's search to the top of its list, so the rows it finds show under it (KAL-1018)", async () => {
    const at = (top: number, bottom: number) => () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON() {} }) as DOMRect;
    const sheet = document.createElement("div");
    sheet.className = "phone-sheet";
    const body = scroller(900, 150);
    body.getBoundingClientRect = at(130, 280);
    const holder = document.createElement("div");
    holder.setAttribute("data-keyboard-reveal-target", "list");
    holder.getBoundingClientRect = at(230, 900);
    const search = document.createElement("input");
    search.getBoundingClientRect = at(232, 274);
    holder.append(search);
    body.append(holder);
    sheet.append(body);
    document.body.append(sheet);
    vi.stubGlobal("innerHeight", 667);
    vi.stubGlobal("visualViewport", { height: 407, offsetTop: 0 });
    search.focus();
    revealFocusedField();
    await vi.waitFor(() => expect(body.scrollTop).toBe(100));
    vi.unstubAllGlobals();
    sheet.remove();
  });

  it("stops a drawer's field above the button that stands over its rows (KAL-1064)", async () => {
    const at = (top: number, bottom: number) => () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON() {} }) as DOMRect;
    const sheet = document.createElement("div");
    sheet.className = "phone-sheet";
    const rows = scroller(900, 370);
    rows.getBoundingClientRect = at(30, 407);
    const foot = document.createElement("div");
    foot.className = "sheet-actions";
    foot.style.position = "sticky";
    Object.defineProperty(foot, "offsetHeight", { value: 56 });
    const page = field(350, 390);
    rows.append(page, foot);
    sheet.append(rows);
    document.body.append(sheet);
    vi.stubGlobal("innerHeight", 667);
    vi.stubGlobal("visualViewport", { height: 407, offsetTop: 0 });
    page.focus();
    revealFocusedField();
    await vi.waitFor(() => expect(rows.scrollTop).toBe(390 + 16 + 56 - 407));
    vi.unstubAllGlobals();
    sheet.remove();
  });

  it("keeps a form's submit button above the keyboard with its field", async () => {
    const page = scroller(3000, 800);
    const form = document.createElement("form");
    form.getBoundingClientRect = () => ({ top: 300, bottom: 520, left: 0, right: 100, width: 100, height: 220, x: 0, y: 300, toJSON() {} }) as DOMRect;
    const input = document.createElement("input");
    input.getBoundingClientRect = () => ({ top: 380, bottom: 420, left: 0, right: 100, width: 100, height: 40, x: 0, y: 380, toJSON() {} }) as DOMRect;
    form.appendChild(input);
    page.appendChild(form);
    document.body.appendChild(page);
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("visualViewport", { height: 440, offsetTop: 0 });
    input.focus();
    // The form's foot (520) moves to 16px above the keyboard (440).
    expect(revealFocusedField()).toBe(520 + 16 - 440);
    // It glides there on the keyboard's clock, not in one jump.
    expect(page.scrollTop).toBeLessThan(96);
    await vi.waitFor(() => expect(page.scrollTop).toBe(96));
    vi.unstubAllGlobals();
    page.remove();
  });

  // The Invite window's message and the Export window's page range sat wholly
  // under the keys (KAL-1018): their list ended there, with no more to scroll.
  it("gives a list that ends under the keyboard room to bring its last field up, and takes it back", async () => {
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("visualViewport", { height: 440, offsetTop: 0 });
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const list = document.createElement("div");
    const room = () => Number.parseFloat(list.style.paddingBottom) || 0;
    Object.defineProperty(list, "clientHeight", { value: 500 });
    Object.defineProperty(list, "scrollHeight", { get: () => 500 + room() });
    list.style.overflowY = "auto";
    list.getBoundingClientRect = () => ({ top: 200, bottom: 700, left: 0, right: 100, width: 100, height: 500, x: 0, y: 200, toJSON() {} }) as DOMRect;
    const message = field(600, 680);
    list.appendChild(message);
    document.body.appendChild(list);
    message.focus();
    revealFocusedField();
    expect(room()).toBe(700 - 440);
    expect(list.scrollTop).toBe(680 + 16 - 440);
    releaseKeyboardRoom();
    expect(list.scrollTop).toBe(0);
    expect(list.style.paddingBottom).toBe("");
    expect(list.style.maxHeight).toBe("");
    vi.unstubAllGlobals();
    list.remove();
  });

  it("gives the list a window's search is over room for its last rows, and takes it back (KAL-1018)", () => {
    vi.stubGlobal("innerHeight", 852);
    vi.stubGlobal("visualViewport", { height: 516, offsetTop: 0 });
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const at = (top: number, bottom: number) => () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON() {} }) as DOMRect;
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.getBoundingClientRect = at(105, 748);
    const search = document.createElement("input");
    search.getBoundingClientRect = at(162, 206);
    const list = scroller(1600, 359);
    list.getBoundingClientRect = at(319, 678);
    const side = document.createElement("div");
    side.append(list);
    dialog.append(search, side);
    document.body.append(dialog);
    search.focus();
    revealFocusedField();
    const lift = -(Number.parseFloat(dialog.style.translate.split(" ")[1] ?? "") || 0);
    expect(list.style.paddingBottom).toBe(`${678 - lift - 516}px`);
    expect(list.style.maxHeight).toBe("359px");
    releaseKeyboardRoom();
    expect(list.style.paddingBottom).toBe("");
    expect(list.style.maxHeight).toBe("");
    vi.unstubAllGlobals();
    dialog.remove();
  });

  it("raises a dialog in the middle of the screen whole, so its buttons stay in sight", () => {
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("visualViewport", { height: 440, offsetTop: 0 });
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.getBoundingClientRect = () => ({ top: 200, bottom: 600, left: 0, right: 100, width: 100, height: 400, x: 0, y: 200, toJSON() {} }) as DOMRect;
    const name = field(300, 340);
    dialog.appendChild(name);
    document.body.appendChild(dialog);
    name.focus();
    revealFocusedField();
    expect(dialog.style.translate).toBe("0 -168px");
    releaseKeyboardRoom();
    expect(dialog.style.translate).toBe("");
    vi.unstubAllGlobals();
    dialog.remove();
  });

  // The Wall area card on an iPhone: raised, and given blank space inside as well, so its buttons lay over the field.
  it("gives a dialog that scrolls no room for the part the raise clears", () => {
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("visualViewport", { height: 440, offsetTop: 0 });
    const dialog = document.createElement("form");
    dialog.setAttribute("role", "dialog");
    dialog.style.overflowY = "auto";
    const lifted = () => Number.parseFloat(dialog.style.translate.split(" ")[1] ?? "") || 0;
    dialog.getBoundingClientRect = () => ({ top: 280 + lifted(), bottom: 515 + lifted(), left: 0, right: 100, width: 100, height: 235, x: 0, y: 280, toJSON() {} }) as DOMRect;
    const height = field(382, 426);
    height.getBoundingClientRect = () => ({ top: 382 + lifted(), bottom: 426 + lifted(), left: 0, right: 100, width: 100, height: 44, x: 0, y: 382, toJSON() {} }) as DOMRect;
    dialog.appendChild(height);
    document.body.appendChild(dialog);
    height.focus();
    revealFocusedField();
    revealFocusedField();
    expect(dialog.style.translate).toBe("0 -83px");
    expect(dialog.style.paddingBottom).toBe("");
    expect(dialog.style.maxHeight).toBe("");
    vi.unstubAllGlobals();
    dialog.remove();
  });

  it("raises a small box that floats over the page (Add label), and leaves a bar as tall as the screen (KAL-1018)", () => {
    vi.stubGlobal("innerHeight", 393);
    vi.stubGlobal("visualViewport", { height: 184, offsetTop: 0 });
    const box = document.createElement("div");
    box.style.position = "fixed";
    let height = 120;
    box.getBoundingClientRect = () => ({ top: 134, bottom: 134 + height, left: 0, right: 100, width: 100, height, x: 0, y: 134, toJSON() {} }) as DOMRect;
    const labels = field(174, 216);
    box.appendChild(labels);
    document.body.appendChild(box);
    labels.focus();
    revealFocusedField();
    expect(box.style.translate).toBe("0 -78px");
    releaseKeyboardRoom();
    expect(box.style.translate).toBe("");
    height = 390;
    revealFocusedField();
    expect(box.style.translate).toBe("");
    vi.unstubAllGlobals();
    box.remove();
  });

  it("raises a pop-up that is still sliding open once it stands still (KAL-1018)", async () => {
    vi.stubGlobal("innerHeight", 393);
    vi.stubGlobal("visualViewport", { height: 184, offsetTop: 0 });
    const box = document.createElement("div");
    box.setAttribute("role", "dialog");
    box.style.translate = "0 -8px";
    let landed = () => {};
    const finished = new Promise<void>((resolve) => { landed = resolve; });
    let playState = "running";
    box.getAnimations = () => [{ playState, finished } as unknown as Animation];
    box.getBoundingClientRect = () => ({ top: 134, bottom: 254, left: 0, right: 100, width: 100, height: 120, x: 0, y: 134, toJSON() {} }) as DOMRect;
    const labels = field(174, 216);
    box.appendChild(labels);
    document.body.appendChild(box);
    labels.focus();
    revealFocusedField();
    expect(box.style.translate).toBe("0 -8px");
    box.style.translate = "";
    playState = "finished";
    landed();
    await vi.waitFor(() => expect(box.style.translate).toBe("0 -78px"));
    releaseKeyboardRoom();
    vi.unstubAllGlobals();
    box.remove();
  });

  it("only raises a small window that scrolls as a whole, and adds nothing under its buttons (KAL-1018)", () => {
    vi.stubGlobal("innerHeight", 393);
    vi.stubGlobal("visualViewport", { height: 184, offsetTop: 0 });
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.style.overflowY = "auto";
    dialog.getBoundingClientRect = () => ({ top: 100, bottom: 293, left: 0, right: 100, width: 100, height: 193, x: 0, y: 100, toJSON() {} }) as DOMRect;
    const name = field(180, 224);
    dialog.appendChild(name);
    document.body.appendChild(dialog);
    name.focus();
    revealFocusedField();
    expect(dialog.style.paddingBottom).toBe("");
    expect(dialog.style.translate).toBe("0 -117px");
    releaseKeyboardRoom();
    // New template on its side is a little over 70% of the screen: its buttons come up too.
    dialog.getBoundingClientRect = () => ({ top: 59, bottom: 335, left: 0, right: 100, width: 100, height: 276, x: 0, y: 59, toJSON() {} }) as DOMRect;
    const about = field(214, 258);
    dialog.appendChild(about);
    about.focus();
    revealFocusedField();
    expect(dialog.style.paddingBottom).toBe("");
    expect(dialog.style.translate).toBe("0 -159px");
    releaseKeyboardRoom();
    vi.unstubAllGlobals();
    dialog.remove();
  });

  it("moves a tall window's head out of the way on a phone on its side, so its field and its buttons show (KAL-1018)", () => {
    vi.stubGlobal("innerHeight", 393);
    vi.stubGlobal("visualViewport", { height: 184, offsetTop: 0 });
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.getBoundingClientRect = () => ({ top: 16, bottom: 364, left: 0, right: 100, width: 100, height: 348, x: 0, y: 16, toJSON() {} }) as DOMRect;
    const list = scroller(400, 150);
    list.getBoundingClientRect = () => ({ top: 150, bottom: 300, left: 0, right: 100, width: 100, height: 150, x: 0, y: 150, toJSON() {} }) as DOMRect;
    const emails = field(158, 248);
    list.appendChild(emails);
    dialog.appendChild(list);
    document.body.appendChild(dialog);
    emails.focus();
    revealFocusedField();
    // The window rises until the field, with its label, is at the top of the screen.
    expect(list.scrollTop).toBe(0);
    expect(dialog.style.translate).toBe("0 -118px");
    releaseKeyboardRoom();
    expect(dialog.style.translate).toBe("");
    // With more room its buttons stand on the keyboard, and it goes no higher.
    vi.stubGlobal("visualViewport", { height: 300, offsetTop: 0 });
    emails.focus();
    revealFocusedField();
    expect(dialog.style.translate).toBe("0 -72px");
    releaseKeyboardRoom();
    // No buttons under its list: it rises until 64px of the field show.
    vi.stubGlobal("visualViewport", { height: 184, offsetTop: 0 });
    dialog.getBoundingClientRect = () => ({ top: 16, bottom: 310, left: 0, right: 100, width: 100, height: 294, x: 0, y: 16, toJSON() {} }) as DOMRect;
    revealFocusedField();
    expect(dialog.style.translate).toBe("0 -54px");
    releaseKeyboardRoom();
    vi.unstubAllGlobals();
    dialog.remove();
  });

  it("gives up the room over the field when Save needs it, on a phone on its side (KAL-1018)", () => {
    vi.stubGlobal("innerHeight", 393);
    vi.stubGlobal("visualViewport", { height: 184, offsetTop: 0 });
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.getBoundingClientRect = () => ({ top: 70, bottom: 349, left: 0, right: 100, width: 100, height: 279, x: 0, y: 70, toJSON() {} }) as DOMRect;
    const name = field(185, 229);
    dialog.appendChild(name);
    document.body.appendChild(dialog);
    name.focus();
    revealFocusedField();
    expect(dialog.style.translate).toBe("0 -173px");
    releaseKeyboardRoom();
    vi.unstubAllGlobals();
    dialog.remove();
  });

  it("raises a Node's pop-up with its note, and leaves the note's own box at its size (KAL-1018)", () => {
    vi.stubGlobal("innerHeight", 793);
    vi.stubGlobal("visualViewport", { height: 457, offsetTop: 0 });
    const card = document.createElement("div");
    card.setAttribute("data-keyboard-lifts", "");
    card.getBoundingClientRect = () => ({ top: 148, bottom: 470, left: 0, right: 100, width: 100, height: 322, x: 0, y: 148, toJSON() {} }) as DOMRect;
    const box = scroller(40, 30);
    box.getBoundingClientRect = () => ({ top: 430, bottom: 466, left: 0, right: 100, width: 100, height: 36, x: 0, y: 430, toJSON() {} }) as DOMRect;
    const note = field(440, 464);
    box.appendChild(note);
    card.appendChild(box);
    document.body.appendChild(card);
    note.focus();
    revealFocusedField();
    // The card's foot stops 8px over the keys; the note's own box scrolls the rest.
    expect(card.style.translate).toBe("0 -21px");
    expect(box.style.maxHeight).toBe("");
    releaseKeyboardRoom();
    expect(card.style.translate).toBe("");
    vi.unstubAllGlobals();
    card.remove();
  });

  it("brings the button that finishes a field out from under the window's foot (Document access, KAL-1018)", async () => {
    vi.stubGlobal("innerHeight", 667);
    vi.stubGlobal("visualViewport", { height: 407, offsetTop: 0 });
    const at = (top: number, bottom: number) => () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON() {} }) as DOMRect;
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.getBoundingClientRect = at(67, 625);
    const list = scroller(500, 450);
    list.getBoundingClientRect = at(121, 571);
    const group = document.createElement("div");
    group.setAttribute("data-keyboard-reveal-target", "");
    group.getBoundingClientRect = at(398, 582);
    const password = field(502, 546);
    group.appendChild(password);
    list.appendChild(group);
    dialog.appendChild(list);
    document.body.appendChild(dialog);
    password.focus();
    revealFocusedField();
    // The group's button ends 11px under the list's foot: up by that and 8 more.
    await vi.waitFor(() => expect(list.scrollTop).toBe(19));
    expect(dialog.style.translate).toBe("0 -226px");
    releaseKeyboardRoom();
    vi.unstubAllGlobals();
    dialog.remove();
  });

  it("never raises a Node's pop-up so far that its field goes behind the bars (KAL-1018)", () => {
    vi.stubGlobal("innerHeight", 393);
    vi.stubGlobal("visualViewport", { height: 184, offsetTop: 0 });
    const row = document.createElement("div");
    row.setAttribute("data-testid", "viewer-tool-subrow");
    row.getBoundingClientRect = () => ({ top: 45, bottom: 81, left: 0, right: 800, width: 800, height: 36, x: 0, y: 45, toJSON() {} }) as DOMRect;
    const card = document.createElement("div");
    card.setAttribute("data-keyboard-lifts", "");
    card.getBoundingClientRect = () => ({ top: 89, bottom: 277, left: 0, right: 100, width: 100, height: 188, x: 0, y: 89, toJSON() {} }) as DOMRect;
    const tag = field(92, 131);
    card.appendChild(tag);
    document.body.append(row, card);
    tag.focus();
    revealFocusedField();
    expect(card.style.translate).toBe("0 -7px");
    releaseKeyboardRoom();
    vi.unstubAllGlobals();
    card.remove();
    row.remove();
  });

  it("looks for the field again once its pop-up has its new place on a turned phone (KAL-1018)", async () => {
    vi.stubGlobal("innerHeight", 393);
    vi.stubGlobal("visualViewport", { height: 184, offsetTop: 0 });
    const card = document.createElement("div");
    card.setAttribute("data-keyboard-lifts", "");
    const rect = (top: number, bottom: number) => {
      const up = Number.parseFloat(card.style.translate.split(" ")[1] ?? "") || 0;
      return { top: top + up, bottom: bottom + up, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top + up, toJSON() {} } as DOMRect;
    };
    let place = 250;
    card.getBoundingClientRect = () => rect(place, place + 188);
    const tag = field(0, 0);
    tag.getBoundingClientRect = () => rect(place + 3, place + 42);
    card.appendChild(tag);
    document.body.append(card);
    tag.focus();
    revealFocusedField();
    expect(card.style.translate).toBe("0 -242px");
    // The phone turns; the card goes to its new spot some frames later.
    revealAfterTurn();
    await new Promise((resolve) => setTimeout(resolve, 100));
    place = 89;
    await vi.waitFor(() => expect(card.style.translate).toBe("0 -81px"));
    releaseKeyboardRoom();
    vi.unstubAllGlobals();
    card.remove();
  });

  it("brings a text box back that a turned phone took up behind the bars (KAL-1018)", async () => {
    vi.stubGlobal("innerHeight", 393);
    vi.stubGlobal("visualViewport", { height: 184, offsetTop: 0 });
    const plan = scroller(900, 300);
    const box = field(0, 0);
    let laid = 140;
    const rect = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON() {} }) as DOMRect;
    plan.getBoundingClientRect = () => rect(81, 381);
    box.getBoundingClientRect = () => rect(laid + 197 - plan.scrollTop, laid + 217 - plan.scrollTop);
    plan.appendChild(box);
    document.body.append(plan);
    plan.scrollTop = 197;
    box.focus();
    revealAfterTurn();
    // Laid out again: 80 px higher, behind the bars.
    laid = 0;
    // Its foot 16 px over the keyboard, as any covered field.
    await vi.waitFor(() => expect(Math.round(box.getBoundingClientRect().bottom)).toBe(184 - 16), { timeout: 2000 });
    releaseKeyboardRoom();
    vi.unstubAllGlobals();
    plan.remove();
  });

  it("leaves buttons and checkboxes alone", () => {
    const button = document.createElement("button");
    document.body.appendChild(button);
    button.focus();
    expect(revealFocusedField()).toBe(0);
    button.remove();
  });
});
