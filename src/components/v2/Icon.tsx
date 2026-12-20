/** Small stroke icons (Lucide paths) so arrows don't depend on the font. Decorative: hidden from screen readers. */
const PATHS = {
  external: "M7 7h10v10 M7 17 17 7",
  chevron: "m6 9 6 6 6-6",
} as const;

export function Icon({ name, className = "h-3.5 w-3.5" }: { name: keyof typeof PATHS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={"inline-block shrink-0 " + className} aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
