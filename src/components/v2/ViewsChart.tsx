"use client";

import { useMemo, useState } from "react";
import type { MeasuredSection } from "@/lib/audit/v2/schema";
import { benchmarkLabel, formatViews, shortDate } from "./copy";
import { Icon } from "./Icon";

/** Validated for the dark surface (#121212): lightness band, CVD and contrast checks pass. */
const COLORS = { you: "#84a91c", them: "#6f9cf5" };
const W = 720;
const H = 300;
const PAD = { l: 48, r: 16, t: 16, b: 28 };

type Dot = { id: string; who: "you" | "them"; handle: string; x: number; y: number; views: number; date: string; text: string; url: string };

export function ViewsChart({ m }: { m: MeasuredSection }) {
  const [hover, setHover] = useState<Dot | null>(null);
  const { dots, yMax, xMin, xMax } = useMemo(() => {
    const series = [
      { who: "you" as const, s: m.target },
      { who: "them" as const, s: m.competitor },
    ];
    const raw = series.flatMap(({ who, s }) =>
      s.posts.filter((p) => p.views != null).map((p) => ({ id: p.id, who, handle: s.profile.handle, t: Date.parse(p.createdAt), views: p.views as number, date: p.createdAt, text: p.text, url: p.url })),
    );
    const now = Date.now();
    const xMin = now - 30 * 86_400_000;
    const yTop = Math.max(1, ...raw.map((d) => d.views), m.benchmark.value ?? 0) * 1.1;
    const sx = (t: number) => PAD.l + ((t - xMin) / (now - xMin)) * (W - PAD.l - PAD.r);
    const sy = (v: number) => H - PAD.b - (v / yTop) * (H - PAD.t - PAD.b);
    return { dots: raw.map((d) => ({ ...d, x: sx(Math.max(d.t, xMin)), y: sy(d.views) })), yMax: yTop, xMin, xMax: now };
  }, [m]);

  if (!dots.length) return <p className="text-neutral-400">Not enough recent posts to measure.</p>;

  const sy = (v: number) => H - PAD.b - (v / yMax) * (H - PAD.t - PAD.b);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * yMax);
  const best = m.target.metrics.bestPostId;
  const worst = m.target.metrics.worstPostId;
  const bench = m.benchmark.value;

  return (
    <figure className="rounded-2xl border border-line bg-panel p-4 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-300">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS.you }} aria-hidden="true" />@{m.target.profile.handle} (you)</span>
        <span className="text-neutral-600" aria-hidden="true">·</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS.them }} aria-hidden="true" />@{m.competitor.profile.handle}</span>
        {bench != null && (
          <>
            <span className="text-neutral-600" aria-hidden="true">·</span>
            <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-neutral-500" aria-hidden="true" />{benchmarkLabel(m.benchmark)}: {formatViews(bench)} / post</span>
          </>
        )}
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Views per post over the last 30 days, you versus your competitor">
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={sy(v)} y2={sy(v)} stroke="var(--color-line)" strokeWidth={1} />
              <text x={PAD.l - 6} y={sy(v) + 4} textAnchor="end" className="fill-neutral-500 font-mono text-[10px]">{formatViews(v)}</text>
            </g>
          ))}
          {[xMin, (xMin + xMax) / 2, xMax].map((t, i) => (
            <text key={t} x={PAD.l + (i / 2) * (W - PAD.l - PAD.r)} y={H - 8} textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"} className="fill-neutral-500 font-mono text-[10px]">
              {shortDate(new Date(t).toISOString())}
            </text>
          ))}
          {bench != null && <line x1={PAD.l} x2={W - PAD.r} y1={sy(bench)} y2={sy(bench)} stroke="#737373" strokeWidth={2} strokeDasharray="6 5" />}
          {dots.map((d) => (
            <g key={d.id} onMouseEnter={() => setHover(d)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(d)} onBlur={() => setHover(null)} tabIndex={0}>
              <circle cx={d.x} cy={d.y} r={12} fill="transparent" />
              <circle cx={d.x} cy={d.y} r={hover?.id === d.id ? 6 : 4.5} fill={COLORS[d.who]} stroke="var(--color-panel)" strokeWidth={2} />
            </g>
          ))}
          {dots
            .filter((d) => d.who === "you" && (d.id === best || d.id === worst))
            .map((d) => (
              <text key={`l${d.id}`} x={Math.min(d.x + 8, W - 60)} y={d.y - 8} className="fill-neutral-200 font-mono text-[10px]">
                {d.id === best ? "your best" : "your worst"}
              </text>
            ))}
        </svg>
        {hover && (
          <div className="pointer-events-none absolute z-10 w-60 rounded-lg border border-line bg-ink p-3 text-xs shadow-lg" style={{ left: `min(calc(${(hover.x / W) * 100}% + 8px), calc(100% - 15rem))`, top: `${(hover.y / H) * 100}%` }}>
            <p className="font-mono text-muted">@{hover.handle} · {shortDate(hover.date)}</p>
            <p className="mt-1 font-semibold text-white">{formatViews(hover.views)} views</p>
            <p className="mt-1 line-clamp-3 text-neutral-300">{hover.text}</p>
          </div>
        )}
      </div>
      <details className="mt-3 text-xs text-muted">
        <summary className="cursor-pointer">Show as a table</summary>
        <table className="mt-2 w-full">
          <tbody>
            {[...dots].sort((a, b) => b.views - a.views).map((d) => (
              <tr key={d.id} className="border-t border-line">
                <td className="py-1 pr-3">@{d.handle}</td>
                <td className="py-1 pr-3">{shortDate(d.date)}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{formatViews(d.views)}</td>
                <td className="py-1"><a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-accent hover:underline">post <Icon name="external" className="h-3 w-3" /></a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <figcaption className="mt-2 text-xs text-muted">Each dot is one original post from the last 30 days (reposts excluded). Views as reported by X.</figcaption>
    </figure>
  );
}
