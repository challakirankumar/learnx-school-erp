"use client";
// Temporary debug error boundary — shows crash details on screen
import React from "react";

export class DebugErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("[DEBUG-BOUNDARY]", error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div className="m-6 p-6 bg-red-50 border-2 border-red-300 rounded-2xl text-red-800">
          <h2 className="text-lg font-bold">Component crashed</h2>
          <p className="mt-2 font-mono text-sm whitespace-pre-wrap">{String(this.state.error?.message)}</p>
          <p className="mt-3 font-mono text-[11px] whitespace-pre-wrap bg-white rounded-xl p-3 border border-red-100 max-h-72 overflow-auto">
            {String(this.state.error?.stack)}
          </p>
          <button
            className="mt-3 px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold"
            onClick={() => this.setState({ error: null })}
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
