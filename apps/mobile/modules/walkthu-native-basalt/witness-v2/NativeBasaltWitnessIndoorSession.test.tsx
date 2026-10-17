// @vitest-environment jsdom
// Historical component controls remain separately targeted, not default-registered.
import {act,fireEvent,render,screen} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import type {NativeCaptureFrame} from "../../../src/features/capture/indoor-capture-controller";
import type {WitnessV2Close} from "./session";
import {evidence,runtime,view,nativeSessionHarness,installNativeSessionHooks} from "./native-session.test-fixture";
const h=nativeSessionHarness();
installNativeSessionHooks();
it("requires explicit opt-in before capture is mounted",()=>{render(view());expect(screen.queryByTestId("authored-capture")).toBeNull();fireEvent.click(screen.getByRole("checkbox"));expect(screen.getByTestId("authored-capture")).toBeTruthy();});
it("missing build remains unavailable without capture",()=>{h.runtime={status:"unavailable",close:()=>h.close()};render(view());fireEvent.click(screen.getByRole("checkbox"));expect(screen.queryByTestId("authored-capture")).toBeNull();expect(screen.getByText("Native camera processing unavailable in this build.")).toBeTruthy();});
it("waits actual close receipt before exiting",async()=>{let finish!:(v:WitnessV2Close)=>void;h.close.mockReturnValue(new Promise<WitnessV2Close>(r=>{finish=r;}));const close=vi.fn();render(view(close));fireEvent.click(screen.getByRole("checkbox"));fireEvent.click(screen.getByRole("button",{name:"Close"}));expect(close).not.toHaveBeenCalled();await act(async()=>{finish(evidence(true));});expect(close).toHaveBeenCalledOnce();});
it("unknown process exit blocks restart and does not claim success",async()=>{h.close.mockResolvedValue(evidence(false));const close=vi.fn();render(view(close));fireEvent.click(screen.getByRole("checkbox"));await act(async()=>{fireEvent.click(screen.getByRole("button",{name:"Close"}));});expect(close).not.toHaveBeenCalled();expect((screen.getByRole("checkbox")as HTMLButtonElement).disabled).toBe(true);});
it("pre-permission reset has no acquired owner; later reset closes exact source",async()=>{render(view());fireEvent.click(screen.getByRole("checkbox"));act(()=>h.capture!.processor!.reset?.());expect(h.close).not.toHaveBeenCalled();await act(async()=>{await h.capture!.processor!.processFrame({}as NativeCaptureFrame);});await act(async()=>h.capture!.processor!.reset?.());expect(h.close).toHaveBeenCalledOnce();});
it("old acquired cleanup cannot close a replacement component",async()=>{const r=render(view());fireEvent.click(screen.getByRole("checkbox"));const old=h.capture!.processor!;await act(async()=>{await old.processFrame({}as NativeCaptureFrame);});const previous=h.close,newClose=vi.fn().mockResolvedValue(evidence(true));h.runtime={...runtime(),close:()=>newClose()};r.rerender(view(vi.fn(),"authored-two"));fireEvent.click(screen.getByRole("checkbox"));await act(async()=>old.reset?.());expect(previous).toHaveBeenCalledOnce();expect(newClose).not.toHaveBeenCalled();expect(screen.getByTestId("authored-capture")).toBeTruthy();});

it("ready without processor never mounts a camera or fallback processor",()=>{h.runtime={status:"ready",close:()=>h.close()};render(view());fireEvent.click(screen.getByRole("checkbox"));expect(screen.queryByTestId("authored-capture")).toBeNull();expect(h.capture).toBeNull();expect(h.close).not.toHaveBeenCalled();});
