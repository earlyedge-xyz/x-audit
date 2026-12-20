"use client";

import { useEffect, useRef, useState } from "react";

/** Sticky "jump to" menu for the long report. Highlights the section in view. */
export function SectionNav({ items }: { items: { id: string; label: string }[] }) {
  const [active, setActive] = useState(items[0]?.id);
  const key = items.map((i) => i.id).join(",");
  const listRef = useRef<HTMLUListElement>(null);

  // Keep the active chip visible in the horizontally scrolling menu (phones). Scrolls only the menu, never the page.
  useEffect(() => {
    const list = listRef.current;
    const chip = list?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!list || !chip) return;
    const left = chip.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft || left + chip.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollTo({ left: Math.max(0, left - 16), behavior: "smooth" });
    }
  }, [active]);

  useEffect(() => {
    const els = key.split(",").map((id) => document.getElementById(id)).filter((e): e is HTMLElement => Boolean(e));
    if (!els.length || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id);
      },
      { rootMargin: "-80px 0px -60% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [key]);

  return (
    <nav aria-label="Report sections" className="sticky top-0 z-30 -mx-5 mt-6 border-b border-line bg-ink/90 px-5 backdrop-blur">
      <ul ref={listRef} className="no-scrollbar flex gap-1 overflow-x-auto py-2">
        {items.map((i) => (
          <li key={i.id} className="shrink-0">
            <a
              href={`#${i.id}`}
              aria-current={active === i.id ? "location" : undefined}
              className={
                "inline-flex min-h-10 items-center rounded-full px-3.5 text-sm transition-colors duration-200 " +
                (active === i.id ? "bg-accent/15 text-accent" : "text-neutral-300 hover:bg-white/5 hover:text-white")
              }
            >
              {i.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
