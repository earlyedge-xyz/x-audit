"use client";

import { useState } from "react";

export function CopyLinkButton({ className = "" }: { className?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={
        "rounded-full border px-4 py-2 text-sm font-medium transition " +
        (copied ? "border-accent bg-accent text-accent-ink" : "border-line text-neutral-100 hover:border-neutral-500") +
        " " +
        className
      }
    >
      {copied ? "Link copied ✓" : "Copy link"}
    </button>
  );
}
