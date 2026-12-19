"use client";

import React from "react";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-xl px-6 py-16 text-center space-y-4">
      <h2 className="text-lg font-bold text-foreground">Something went wrong</h2>
      <p className="text-sm text-muted-foreground">
        {error?.message || "An unexpected error occurred while rendering this page."}
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="inline-flex items-center justify-center rounded-lg bg-cyan-600 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-700"
      >
        Retry
      </button>
    </div>
  );
}
