// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SheetPageMenu } from "./sheet-page-menu";
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
const menu = {key:"floor:0",keys:["floor:0"],x:100,y:100,opener:document.createElement("button")};

describe("canvas additions to the shared page menu", () => {
  it("runs real canvas Select all and Paste in place handlers and hides unavailable scale", () => {
    const selectAll=vi.fn(), pasteInPlace=vi.fn(), close=vi.fn(), pagePick=vi.fn();
    render(<SheetPageMenu menu={menu} pageKeys={["floor:0"]} clipboard={[]} onClose={close} onPick={pagePick} annotationPaste={()=>{}} canvasActions={{selectAll,pasteInPlace}} />);
    expect(screen.queryByRole("menuitem",{name:"Set page scale"})).toBeNull();
    fireEvent.click(screen.getByRole("menuitem",{name:"Select all on page"}));
    expect(selectAll).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("menuitem",{name:"Paste in place"}));
    expect(pasteInPlace).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledTimes(2);
    expect(pagePick).not.toHaveBeenCalled();
  });
  it("offers functional scale beside the source canvas actions with Paste and without desktop Move rows",()=>{
    const scale=vi.fn();
    render(<SheetPageMenu menu={menu} pageKeys={["floor:0","floor:1"]} clipboard={[]} onClose={vi.fn()} onPick={vi.fn()} annotationPaste={vi.fn()} canvasActions={{selectAll:vi.fn(),pasteInPlace:vi.fn(),setScale:scale}}/>);
    expect(screen.getByRole("menuitem",{name:/^Paste$/})).toBeTruthy();
    expect(screen.queryByRole("menuitem",{name:"Move down"})).toBeNull();
    fireEvent.click(screen.getByRole("menuitem",{name:"Set page scale"}));expect(scale).toHaveBeenCalledOnce();
  });
  it("keeps canvas-only actions out of thumbnail page menus", () => {
    render(<SheetPageMenu menu={menu} pageKeys={["floor:0"]} clipboard={[]} onClose={vi.fn()} onPick={vi.fn()} />);
    expect(screen.queryByRole("menuitem",{name:"Select all on page"})).toBeNull();
    expect(screen.queryByRole("menuitem",{name:"Paste in place"})).toBeNull();
  });
  it("disables in-place paste with an empty or busy annotation clipboard", () => {
    render(<SheetPageMenu menu={menu} pageKeys={["floor:0"]} clipboard={[]} onClose={vi.fn()} onPick={vi.fn()} annotationPasteDisabled canvasActions={{selectAll:vi.fn(),pasteInPlace:vi.fn()}} />);
    expect(screen.getByRole("menuitem",{name:"Paste in place"}).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("menuitem",{name:"Select all on page"}).hasAttribute("disabled")).toBe(false);
  });
});


it("uses Source phone-screen mode for compact menu reachability",()=>{
 const query={matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()};
 vi.stubGlobal("matchMedia",vi.fn(()=>query));
 render(<SheetPageMenu menu={menu} pageKeys={["floor:0","floor:1"]} clipboard={[]} onClose={vi.fn()} onPick={vi.fn()} canDelete/>);
 expect(screen.getByRole("menu").style.minWidth).toBe("188px");
 expect(screen.getByRole("menuitem",{name:"Duplicate"})).toBeTruthy();
 fireEvent.click(screen.getByRole("menuitem",{name:"More"}));
 expect(screen.getByRole("menuitem",{name:"Move down"})).toBeTruthy();
});
