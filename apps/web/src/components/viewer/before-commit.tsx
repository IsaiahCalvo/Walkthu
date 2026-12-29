"use client";

import { Component } from "react";

/**
 * Calls `read` just before React writes a change to the page, while
 * everything still stands where it was drawn. A panel glide measures there:
 * nothing has changed yet, so the browser answers at once. Measured after the
 * change, with the old size put back for a moment, it had to work out the
 * whole page two or three times over, and opening a side panel held the page
 * still for a tenth of a second (KAL-1054).
 */
export class BeforeCommit extends Component<{ change: unknown; read: () => void }> {
  getSnapshotBeforeUpdate(before: Readonly<{ change: unknown }>) {
    if (before.change !== this.props.change) this.props.read();
    return null;
  }

  // React asks for this one beside getSnapshotBeforeUpdate.
  componentDidUpdate() {}

  render() {
    return null;
  }
}
