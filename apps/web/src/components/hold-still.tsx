"use client";

import { Component, type ReactNode } from "react";

/**
 * Keeps what it holds as it was drawn last while it is out of sight, and draws
 * it once more, up to date, as it comes back. Home's sections stay mounted
 * behind each other, so going from Documents to Projects drew the whole hidden
 * list of documents again, twice (KAL-1054). What is inside still answers to
 * its own state and to stores: only its parent's draws stop here.
 */
export class HoldStill extends Component<{ hidden: boolean; children: ReactNode }> {
  shouldComponentUpdate(next: Readonly<{ hidden: boolean }>) {
    // The draw that hides it still runs: it gives back what it put in shared places.
    return !next.hidden || !this.props.hidden;
  }

  render() {
    return this.props.children;
  }
}
