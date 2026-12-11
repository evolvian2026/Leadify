"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { formatTick, niceTicks } from "@/lib/dashboard";
import { cn } from "@/lib/utils";

/** Tracks an element's width so SVG charts can draw at real pixel size. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setWidth(Math.floor(e.contentRect.width)),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

// --- Tooltip & legend --------------------------------------------------------------

export interface TipRow {
  /** Series colour for the short line key; omit for a plain row. */
  color?: string;
  value: string;
  label: string;
}

/** Values lead, labels follow; keyed with a short stroke of the series colour. */
export function Tooltip({
  x,
  y,
  title,
  rows,
  width,
}: {
  x: number;
  y: number;
  title?: string;
  rows: TipRow[];
  width: number;
}) {
  const w = 184;
  const left = Math.max(0, Math.min(x - w / 2, width - w));
  return (
    <div
      role="presentation"
      className="pointer-events-none absolute z-10 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
      style={{
        left,
        top: Math.max(0, y),
        width: w,
        transform: "translateY(-100%) translateY(-8px)",
      }}
    >
      {title && (
        <p className="mb-1 text-zinc-500 dark:text-zinc-400">{title}</p>
      )}
      <ul className="space-y-0.5">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-2">
            {r.color && (
              <span
                aria-hidden
                className="h-0.5 w-3 shrink-0 rounded"
                style={{ background: r.color }}
              />
            )}
            <span className="font-semibold text-zinc-900 tabular-nums dark:text-zinc-100">
              {r.value}
            </span>
            <span className="truncate text-zinc-500 dark:text-zinc-400">
              {r.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Legend for two or more series. Line keys for lines, swatches for bars. */
export function Legend({
  items,
  shape = "rect",
}: {
  items: { label: string; color: string }[];
  shape?: "rect" | "line";
}) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={
              shape === "line"
                ? "h-0.5 w-3.5 rounded"
                : "h-2.5 w-2.5 rounded-sm"
            }
            style={{ background: i.color }}
          />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

// --- Table view ----------------------------------------------------------------------

export interface TableSpec {
  columns: { label: string; numeric?: boolean }[];
  rows: (string | number)[][];
}

/** The plain-table twin of every chart. */
export function DataTable({
  spec,
  caption,
}: {
  spec: TableSpec;
  caption: string;
}) {
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 bg-white text-xs text-zinc-500 dark:bg-zinc-900">
          <tr>
            {spec.columns.map((c) => (
              <th
                key={c.label}
                scope="col"
                className={cn(
                  "px-2 py-1.5 font-medium",
                  c.numeric ? "text-right" : "text-left",
                )}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {spec.rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td
                  key={j}
                  className={cn(
                    "px-2 py-1.5",
                    spec.columns[j]?.numeric && "text-right tabular-nums",
                  )}
                >
                  {typeof cell === "number"
                    ? cell.toLocaleString("en-IN")
                    : cell}
                </td>
              ))}
            </tr>
          ))}
          {spec.rows.length === 0 && (
            <tr>
              <td
                colSpan={spec.columns.length}
                className="px-2 py-4 text-zinc-500"
              >
                Nothing in this period.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Empty({
  children = "Nothing in this period.",
}: {
  children?: ReactNode;
}) {
  return (
    <p className="flex h-32 items-center justify-center text-sm text-zinc-500">
      {children}
    </p>
  );
}

// --- Horizontal bars (ranked or ordered) ---------------------------------------------

export interface BarRow {
  id: string;
  label: string;
  value: number;
}

/**
 * One series, one hue: a bar per row on a shared baseline, value at the tip.
 * Rows keep the order given (ranked, or the natural order of stages).
 */
export function BarList({
  rows,
  format = (v) => v.toLocaleString("en-IN"),
  detail,
  label,
}: {
  rows: BarRow[];
  format?: (v: number) => string;
  /** Extra tooltip rows for a bar. */
  detail?: (row: BarRow, index: number) => TipRow[];
  label: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{
    i: number;
    x: number;
    y: number;
  } | null>(null);
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <Empty />;
  const show = (i: number, el: HTMLElement) => {
    const box = ref.current!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    setHover({ i, x: r.left - box.left + r.width / 2, y: r.top - box.top });
  };
  const h = hover && rows[hover.i];
  return (
    <div ref={ref} className="relative" onPointerLeave={() => setHover(null)}>
      <ul aria-label={label} className="space-y-1">
        {rows.map((r, i) => (
          <li
            key={r.id}
            tabIndex={0}
            aria-label={`${r.label}: ${format(r.value)}`}
            onPointerEnter={(e) => show(i, e.currentTarget)}
            onFocus={(e) => show(i, e.currentTarget)}
            onBlur={() => setHover(null)}
            className={cn(
              "grid grid-cols-[minmax(6rem,38%)_1fr] items-center gap-3 rounded-md px-1 py-1 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
              hover?.i === i && "bg-zinc-50 dark:bg-zinc-800/60",
            )}
          >
            <span
              className="truncate text-sm text-zinc-700 dark:text-zinc-300"
              title={r.label}
            >
              {r.label}
            </span>
            <span className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden
                className="h-4 shrink-0 rounded-r"
                style={{
                  width: r.value
                    ? `calc((100% - 4.5rem) * ${r.value / max})`
                    : 0,
                  minWidth: r.value ? 2 : 0,
                  background: "var(--viz-1)",
                }}
              />
              <span className="text-sm text-zinc-900 tabular-nums dark:text-zinc-100">
                {format(r.value)}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {h && hover && (
        <Tooltip
          x={hover.x}
          y={hover.y}
          width={width}
          title={h.label}
          rows={
            detail
              ? detail(h, hover.i)
              : [{ value: format(h.value), label: "" }]
          }
        />
      )}
    </div>
  );
}

// --- Shared axis helpers -------------------------------------------------------------

const PAD = { top: 16, right: 16, bottom: 24, left: 40 };

function YAxis({
  ticks,
  y,
  width,
  max,
}: {
  ticks: number[];
  y: (v: number) => number;
  width: number;
  max: number;
}) {
  return (
    <g>
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={PAD.left}
            x2={width - PAD.right}
            y1={y(t)}
            y2={y(t)}
            stroke={t === 0 ? "var(--viz-axis)" : "var(--viz-grid)"}
            strokeWidth={1}
            shapeRendering="crispEdges"
          />
          <text
            x={PAD.left - 8}
            y={y(t)}
            dy="0.32em"
            textAnchor="end"
            fontSize={11}
            fill="var(--viz-ink-2)"
            className="tabular-nums"
          >
            {formatTick(t, max)}
          </text>
        </g>
      ))}
    </g>
  );
}

function xLabelStep(n: number, plotWidth: number) {
  return Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotWidth / 60))));
}

function useIndexKeys(
  n: number,
  setIndex: (f: (i: number | null) => number | null) => void,
) {
  return (e: KeyboardEvent) => {
    if (
      e.key !== "ArrowLeft" &&
      e.key !== "ArrowRight" &&
      e.key !== "Home" &&
      e.key !== "End"
    )
      return;
    e.preventDefault();
    setIndex((i) => {
      if (e.key === "Home") return 0;
      if (e.key === "End") return n - 1;
      const cur = i ?? n - 1;
      return Math.max(
        0,
        Math.min(n - 1, cur + (e.key === "ArrowLeft" ? -1 : 1)),
      );
    });
  };
}

// --- Line chart: this period against the previous one ------------------------------

export interface LinePoint {
  label: string;
  value: number;
  previous: number;
}

export function LineChart({
  points,
  height = 220,
  currentLabel,
  previousLabel,
  label,
}: {
  points: LinePoint[];
  height?: number;
  currentLabel: string;
  previousLabel: string;
  label: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [index, setIndex] = useState<number | null>(null);
  const onKey = useIndexKeys(points.length, setIndex);
  const max = Math.max(1, ...points.flatMap((p) => [p.value, p.previous]));
  const ticks = niceTicks(max);
  const top = ticks.at(-1)!;
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const x = (i: number) =>
    PAD.left +
    (points.length < 2 ? plotW / 2 : (i * plotW) / (points.length - 1));
  const y = (v: number) =>
    PAD.top + (1 - v / top) * (height - PAD.top - PAD.bottom);
  const path = (key: "value" | "previous") =>
    points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p[key])}`).join("");
  const step = xLabelStep(points.length, plotW);
  const last = points.length - 1;

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const rel = e.clientX - box.left;
    setIndex(
      points.length < 2
        ? 0
        : Math.max(0, Math.min(last, Math.round((rel / box.width) * last))),
    );
  };
  const p = index !== null ? points[index] : null;

  return (
    <div className="space-y-2">
      <Legend
        shape="line"
        items={[
          { label: currentLabel, color: "var(--viz-1)" },
          { label: previousLabel, color: "var(--viz-muted)" },
        ]}
      />
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={label}
            tabIndex={0}
            onKeyDown={onKey}
            onFocus={() => setIndex((i) => i ?? last)}
            onBlur={() => setIndex(null)}
            className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <YAxis ticks={ticks} y={y} width={width} max={top} />
            {points.map((pt, i) =>
              (i % step === 0 && last - i >= step) || i === last ? (
                <text
                  key={i}
                  x={x(i)}
                  y={height - 6}
                  textAnchor={
                    i === 0 && points.length > 1
                      ? "start"
                      : i === last && points.length > 1
                        ? "end"
                        : "middle"
                  }
                  fontSize={11}
                  fill="var(--viz-ink-2)"
                >
                  {pt.label}
                </text>
              ) : null,
            )}
            <path
              d={`${path("value")}L${x(last)},${y(0)}L${x(0)},${y(0)}Z`}
              fill="var(--viz-1)"
              opacity={0.1}
            />
            <path
              d={path("previous")}
              fill="none"
              stroke="var(--viz-muted)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path
              d={path("value")}
              fill="none"
              stroke="var(--viz-1)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {p && index !== null && (
              <g>
                <line
                  x1={x(index)}
                  x2={x(index)}
                  y1={PAD.top}
                  y2={y(0)}
                  stroke="var(--viz-axis)"
                  strokeWidth={1}
                />
                <circle
                  cx={x(index)}
                  cy={y(p.previous)}
                  r={4}
                  fill="var(--viz-muted)"
                  stroke="var(--viz-surface)"
                  strokeWidth={2}
                />
                <circle
                  cx={x(index)}
                  cy={y(p.value)}
                  r={4}
                  fill="var(--viz-1)"
                  stroke="var(--viz-surface)"
                  strokeWidth={2}
                />
              </g>
            )}
            {index === null && points.length > 0 && (
              <g>
                <circle
                  cx={x(last)}
                  cy={y(points[last].value)}
                  r={4}
                  fill="var(--viz-1)"
                  stroke="var(--viz-surface)"
                  strokeWidth={2}
                />
                <text
                  x={x(last) - 8}
                  y={y(points[last].value) - 10}
                  textAnchor="end"
                  fontSize={12}
                  fontWeight={600}
                  fill="var(--viz-ink)"
                >
                  {points[last].value.toLocaleString("en-IN")}
                </text>
              </g>
            )}
            <rect
              x={PAD.left}
              y={PAD.top}
              width={plotW}
              height={height - PAD.top - PAD.bottom}
              fill="transparent"
              onPointerMove={onMove}
              onPointerLeave={() => setIndex(null)}
            />
          </svg>
        )}
        {p && index !== null && (
          <Tooltip
            x={x(index)}
            y={Math.min(y(p.value), y(p.previous))}
            width={width}
            title={p.label}
            rows={[
              {
                color: "var(--viz-1)",
                value: p.value.toLocaleString("en-IN"),
                label: currentLabel,
              },
              {
                color: "var(--viz-muted)",
                value: p.previous.toLocaleString("en-IN"),
                label: previousLabel,
              },
            ]}
          />
        )}
      </div>
    </div>
  );
}

// --- Stacked columns -----------------------------------------------------------------

export interface Series<K extends string> {
  key: K;
  label: string;
  color: string;
}

/** A column path with a 4px rounded top and a square foot. */
function columnPath(
  x: number,
  y: number,
  w: number,
  h: number,
  round: boolean,
) {
  const r = round ? Math.min(4, w / 2, h) : 0;
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

export function StackedColumns<K extends string>({
  points,
  series,
  height = 220,
  label,
}: {
  points: ({ label: string } & Record<K, number>)[];
  series: Series<K>[];
  height?: number;
  label: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [index, setIndex] = useState<number | null>(null);
  const onKey = useIndexKeys(points.length, setIndex);
  const totals = points.map((p) => series.reduce((n, s) => n + p[s.key], 0));
  const ticks = niceTicks(Math.max(1, ...totals));
  const top = ticks.at(-1)!;
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const band = points.length ? plotW / points.length : 0;
  const colW = Math.min(24, band * 0.6);
  const y = (v: number) =>
    PAD.top + (1 - v / top) * (height - PAD.top - PAD.bottom);
  const step = xLabelStep(points.length, plotW);
  const GAP = 2;

  const p = index !== null ? points[index] : null;
  return (
    <div className="space-y-2">
      <Legend items={series.map((s) => ({ label: s.label, color: s.color }))} />
      <div
        ref={ref}
        className="relative"
        style={{ height }}
        onPointerLeave={() => setIndex(null)}
      >
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={label}
            tabIndex={0}
            onKeyDown={onKey}
            onFocus={() => setIndex((i) => i ?? points.length - 1)}
            onBlur={() => setIndex(null)}
            className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <YAxis ticks={ticks} y={y} width={width} max={top} />
            {points.map((pt, i) => {
              const cx = PAD.left + band * i + band / 2;
              let acc = 0;
              const visible = series.filter((s) => pt[s.key] > 0);
              return (
                <g key={i} opacity={index === null || index === i ? 1 : 0.55}>
                  {visible.map((s, j) => {
                    const bottom = y(acc);
                    acc += pt[s.key];
                    const topY = y(acc);
                    // A 2px surface gap separates each segment from the one below it.
                    const h = Math.max(0, bottom - topY - (j > 0 ? GAP : 0));
                    return (
                      <path
                        key={s.key}
                        d={columnPath(
                          cx - colW / 2,
                          topY,
                          colW,
                          h,
                          j === visible.length - 1,
                        )}
                        fill={s.color}
                      />
                    );
                  })}
                  {((i % step === 0 && points.length - 1 - i >= step) ||
                    i === points.length - 1) && (
                    <text
                      x={cx}
                      y={height - 6}
                      textAnchor="middle"
                      fontSize={11}
                      fill="var(--viz-ink-2)"
                    >
                      {pt.label}
                    </text>
                  )}
                  <rect
                    x={PAD.left + band * i}
                    y={PAD.top}
                    width={band}
                    height={height - PAD.top - PAD.bottom}
                    fill="transparent"
                    onPointerEnter={() => setIndex(i)}
                  />
                </g>
              );
            })}
          </svg>
        )}
        {p && index !== null && (
          <Tooltip
            x={PAD.left + band * index + band / 2}
            y={y(totals[index])}
            width={width}
            title={`${p.label} · ${totals[index].toLocaleString("en-IN")} in all`}
            rows={[...series]
              .reverse()
              .map((s) => ({
                color: s.color,
                value: p[s.key].toLocaleString("en-IN"),
                label: s.label,
              }))}
          />
        )}
      </div>
    </div>
  );
}

// --- Meter (one ratio against its whole) ---------------------------------------------

export function Meter({
  value,
  max,
  label,
}: {
  value: number;
  max: number;
  label: string;
}) {
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className="block h-2 w-full rounded-full"
      style={{ background: "var(--viz-track)" }}
    >
      <span
        className="block h-2 rounded-full"
        style={{ width: `${pct * 100}%`, background: "var(--viz-1)" }}
      />
    </span>
  );
}
