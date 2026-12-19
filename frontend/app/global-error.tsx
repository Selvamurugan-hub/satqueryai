"use client";

import React from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-100 p-6">
        <div className="max-w-md w-full rounded-xl border border-slate-800 bg-slate-900 p-6 text-center space-y-4">
          <h2 className="text-lg font-bold">Application error</h2>
          <p className="text-sm text-slate-300">
            {error?.message || "An unexpected application error occurred."}
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center justify-center rounded-lg bg-cyan-600 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-700"
          >
            Retry
          </button>
        </div>
      </body>
    </html>
  );
}
