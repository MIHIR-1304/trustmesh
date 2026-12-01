"use client";

import React from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-obsidian-bg tm-industrial-grid flex items-center justify-center p-6">
      <div className="tm-panel-elevated max-w-md w-full p-8 space-y-4">
        <div className="tm-kicker text-risk-critical">Runtime Fault Boundary</div>
        <h2 className="tm-headline text-xl font-bold">Interface Recovery Required</h2>
        <p className="text-xs font-mono text-stone-muted break-words">
          {error.message || "An unexpected client error occurred."}
        </p>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={reset} className="tm-btn-primary flex-1">
            Retry Render
          </button>
          <Link href="/command" className="tm-btn-secondary">
            Command Center
          </Link>
        </div>
      </div>
    </div>
  );
}
