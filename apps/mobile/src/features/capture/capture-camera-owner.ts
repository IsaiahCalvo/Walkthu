export type CaptureCameraMode = "media" | "indoor" | "viewer";
export type CaptureCameraLease = Readonly<{ mode: CaptureCameraMode; scopeKey: string; generation: number }>;

/** Software view ownership, not a hardware-session-close acknowledgement. */
export class CaptureCameraOwner {
  private scope: string | null = null;
  private current: CaptureCameraLease | null = null;
  private generation = 0;
  changeScope(scope: string | null) {
    if (scope !== this.scope) this.current = null;
    this.scope = scope;
  }
  open(mode: CaptureCameraMode, scopeKey: string): CaptureCameraLease | null {
    this.changeScope(scopeKey);
    if (this.generation === Number.MAX_SAFE_INTEGER) return null;
    const lease = Object.freeze({ mode, scopeKey, generation: ++this.generation });
    this.current = lease;
    return lease;
  }
  owns(lease: CaptureCameraLease | null, scopeKey: string): boolean {
    return lease !== null && this.current === lease && this.scope === scopeKey;
  }
  close(lease: CaptureCameraLease | null): boolean {
    if (lease === null || this.current !== lease) return false;
    this.current = null;
    return true;
  }
  retire() { this.current = null; }
}
