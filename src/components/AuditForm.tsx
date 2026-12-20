"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { validateHandle } from "@/lib/audit/handles";
import { Turnstile } from "./Turnstile";

const SUGGESTIONS = ["orca_so", "OndoFinance", "pendle_fi", "ethena_labs", "solana"];

type FieldErrors = { targetHandle?: string; competitorHandle?: string };

export function AuditForm({ turnstileSiteKey }: { turnstileSiteKey: string | null }) {
  const router = useRouter();
  const [target, setTarget] = useState("");
  const [competitor, setCompetitor] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(0);
  const [turnstileKey, setTurnstileKey] = useState(0);

  const competitorClean = competitor.replace(/^@+/, "").trim() || "competitor";
  const steps = ["Fetching profiles…", "Reviewing recent posts…", `Benchmarking against @${competitorClean}…`, "Scoring & building report…"];

  useEffect(() => {
    if (!loading) return;
    setStep(0);
    const id = setInterval(() => setStep((s) => Math.min(s + 1, 3)), 20000);
    return () => clearInterval(id);
  }, [loading]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const t = validateHandle(target);
    const c = validateHandle(competitor);
    const errs: FieldErrors = {};
    if (!t.ok) errs.targetHandle = t.error;
    if (!c.ok) errs.competitorHandle = c.error;
    if (t.ok && c.ok && t.handle.toLowerCase() === c.handle.toLowerCase()) {
      errs.competitorHandle = "Pick a competitor that isn't your own account.";
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length || !t.ok || !c.ok) return;
    if (turnstileSiteKey && !token) {
      setError("Please complete the verification check.");
      return;
    }

    setTarget(t.handle);
    setCompetitor(c.handle);
    setLoading(true);
    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetHandle: t.handle, competitorHandle: c.handle, turnstileToken: token }),
      });
      const data = (await res.json().catch(() => null)) as
        | { id: string; cached: boolean }
        | { error: { message: string; field: keyof FieldErrors | null } }
        | null;
      if (!res.ok || !data || "error" in data) {
        const msg = data && "error" in data ? data.error.message : "Something went wrong. Please try again.";
        const field = data && "error" in data ? data.error.field : null;
        if (field === "targetHandle") setFieldErrors({ targetHandle: msg });
        else if (field === "competitorHandle") setFieldErrors({ competitorHandle: msg });
        else setError(msg);
        setLoading(false);
        setToken(null);
        setTurnstileKey((k) => k + 1);
        return;
      }
      setStep(3);
      router.push(`/audit/${data.id}`);
    } catch {
      setError("Network error. Check your connection and try again.");
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-line bg-panel p-6 sm:p-8" role="status" aria-live="polite">
        <p className="font-mono text-xs uppercase tracking-widest text-muted">
          Auditing @{target} vs @{competitor}
        </p>
        <ol className="mt-6 space-y-4">
          {steps.map((label, i) => {
            const state = i < step ? "done" : i === step ? "active" : "todo";
            return (
              <li key={label} className="flex items-center gap-3">
                <span
                  className={
                    "grid h-6 w-6 shrink-0 place-items-center rounded-full border font-mono text-[11px] " +
                    (state === "done"
                      ? "border-accent bg-accent text-accent-ink"
                      : state === "active"
                        ? "animate-pulse border-accent text-accent"
                        : "border-line text-neutral-600")
                  }
                >
                  {state === "done" ? "✓" : i + 1}
                </span>
                <span className={state === "todo" ? "text-neutral-600" : "text-neutral-100"}>{label}</span>
              </li>
            );
          })}
        </ol>
        <p className="mt-6 text-sm text-muted">Live audits usually take 1–3 minutes while we read both accounts on X. Keep this tab open.</p>
      </div>
    );
  }

  const inputCls =
    "w-full rounded-xl border bg-ink py-3.5 pl-9 pr-4 text-base text-white placeholder:text-neutral-600 outline-none transition focus:border-accent";

  return (
    <form onSubmit={onSubmit} noValidate className="rounded-2xl border border-line bg-panel p-6 sm:p-8">
      <div className="grid gap-5">
        <div>
          <label htmlFor="targetHandle" className="mb-2 block text-sm font-medium text-neutral-200">
            Your X handle
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-neutral-500">@</span>
            <input
              id="targetHandle"
              name="targetHandle"
              autoComplete="off"
              spellCheck={false}
              placeholder="your_handle"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className={`${inputCls} ${fieldErrors.targetHandle ? "border-danger" : "border-line"}`}
              aria-invalid={Boolean(fieldErrors.targetHandle)}
              aria-describedby={fieldErrors.targetHandle ? "targetHandle-error" : undefined}
            />
          </div>
          {fieldErrors.targetHandle && (
            <p id="targetHandle-error" className="mt-2 text-sm text-danger">
              {fieldErrors.targetHandle}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="competitorHandle" className="mb-2 block text-sm font-medium text-neutral-200">
            Competitor&apos;s X handle
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-neutral-500">@</span>
            <input
              id="competitorHandle"
              name="competitorHandle"
              autoComplete="off"
              spellCheck={false}
              placeholder="competitor_handle"
              value={competitor}
              onChange={(e) => setCompetitor(e.target.value)}
              className={`${inputCls} ${fieldErrors.competitorHandle ? "border-danger" : "border-line"}`}
              aria-invalid={Boolean(fieldErrors.competitorHandle)}
              aria-describedby={fieldErrors.competitorHandle ? "competitorHandle-error" : undefined}
            />
          </div>
          {fieldErrors.competitorHandle && (
            <p id="competitorHandle-error" className="mt-2 text-sm text-danger">
              {fieldErrors.competitorHandle}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2" aria-label="Competitor suggestions">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setCompetitor(s);
                  setFieldErrors((f) => ({ ...f, competitorHandle: undefined }));
                }}
                className={
                  "rounded-full border px-3 py-1 font-mono text-xs transition " +
                  (competitor.replace(/^@/, "").toLowerCase() === s.toLowerCase()
                    ? "border-accent bg-accent text-accent-ink"
                    : "border-line text-neutral-300 hover:border-neutral-500 hover:text-white")
                }
              >
                @{s}
              </button>
            ))}
          </div>
        </div>

        {turnstileSiteKey && <Turnstile key={turnstileKey} siteKey={turnstileSiteKey} onToken={setToken} />}

        {error && (
          <p className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger" role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          className="mt-1 w-full rounded-xl bg-accent px-6 py-4 text-base font-semibold text-accent-ink transition hover:brightness-110 active:scale-[0.99]"
        >
          Run my free audit →
        </button>
        <p className="text-center text-xs text-muted">No email. No signup. A shareable report in about a minute.</p>
      </div>
    </form>
  );
}
