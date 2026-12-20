"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { validateHandle } from "@/lib/audit/handles";

export function SwitchCompetitor({ target, current }: { target: string; current: string }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const v = validateHandle(value);
    if (!v.ok) return setError(v.error);
    if (v.handle.toLowerCase() === target.toLowerCase() || v.handle.toLowerCase() === current.toLowerCase()) {
      return setError("Pick a different competitor.");
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetHandle: target, competitorHandle: v.handle }),
      });
      const data = (await res.json().catch(() => null)) as { id?: string; error?: { message: string } } | null;
      if (!res.ok || !data?.id) {
        setError(data?.error?.message ?? "Something went wrong. Please try again.");
        setBusy(false);
        return;
      }
      router.push(`/audit/${data.id}`);
    } catch {
      setError("Network error. Please try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="rounded-2xl border border-line bg-panel p-6">
      <label htmlFor="switch" className="font-semibold">
        Compare @{target} with someone else
      </label>
      <p className="mt-1 text-sm text-muted">Your numbers are reused, so only the new competitor is fetched.</p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-neutral-500">@</span>
          <input
            id="switch"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="another_competitor"
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-xl border border-line bg-ink py-3 pl-9 pr-4 text-white outline-none placeholder:text-neutral-600 focus:border-accent"
          />
        </div>
        <button type="submit" disabled={busy} className="rounded-xl bg-accent px-5 py-3 font-semibold text-accent-ink transition hover:brightness-110 disabled:opacity-60">
          {busy ? "Starting…" : "Switch competitor →"}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </form>
  );
}
