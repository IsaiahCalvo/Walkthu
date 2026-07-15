"use client";

import { Component, type ReactNode } from "react";
import { WalkthroughLoadFailure } from "./tab-shell/walkthrough-load-failure";

type Props = {
  children: ReactNode;
  title: string;
  message: string;
  logTag: string;
  compact?: boolean;
  onRetry?: () => void;
  onError?: () => void;
};

export class DynamicLoadErrorBoundary extends Component<
  Props,
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    console.error(this.props.logTag);
    this.props.onError?.();
  }

  render() {
    if (this.state.failed) {
      return (
        <WalkthroughLoadFailure
          title={this.props.title}
          message={this.props.message}
          compact={this.props.compact}
          onRetry={this.props.onRetry ?? (() => window.location.reload())}
        />
      );
    }
    return this.props.children;
  }
}
