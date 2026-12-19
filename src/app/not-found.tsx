import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-5 py-32 text-center">
      <h1 className="text-3xl font-bold">Page not found</h1>
      <Link href="/" className="mt-6 inline-block text-accent underline-offset-4 hover:underline">
        Back to the X Audit
      </Link>
    </main>
  );
}
