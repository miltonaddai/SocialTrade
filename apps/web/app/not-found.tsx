import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mt-16 text-center">
      <h1 className="text-2xl font-bold">Not found</h1>
      <p className="mt-2 text-muted">That trader, token or trade doesn&apos;t exist in the demo market.</p>
      <Link href="/" className="mt-6 inline-block rounded-xl bg-accent px-4 py-2 font-semibold text-white">
        Back to feed
      </Link>
    </div>
  );
}
