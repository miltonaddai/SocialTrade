"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mt-10 rounded-2xl border border-down/40 bg-down/5 p-6 text-sm">
      <h1 className="text-lg font-semibold">Something went wrong</h1>
      <p className="mt-2 text-muted">
        Is your local PostgreSQL running and seeded? Run <code className="text-white">npm run db:setup</code> from the repo root, then try again.
      </p>
      <p className="mt-2 break-all font-mono text-xs text-muted">{error.message}</p>
      <button type="button" onClick={reset} className="mt-4 rounded-xl bg-accent px-4 py-2 font-semibold text-white">
        Retry
      </button>
    </div>
  );
}
