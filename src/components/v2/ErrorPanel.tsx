import { AuditForm } from "@/components/AuditForm";

export function ErrorPanel({ message, turnstileSiteKey }: { message: string; turnstileSiteKey: string | null }) {
  return (
    <section className="mt-6 grid gap-6 md:grid-cols-2">
      <div className="rounded-2xl border border-danger/40 bg-danger/10 p-6" role="alert">
        <p className="font-semibold text-danger">We couldn&apos;t finish this audit</p>
        <p className="mt-2 text-neutral-200">{message}</p>
      </div>
      <div>
        <p className="mb-3 font-semibold">Try another handle</p>
        <AuditForm turnstileSiteKey={turnstileSiteKey} />
      </div>
    </section>
  );
}
