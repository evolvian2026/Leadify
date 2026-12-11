"use client";

import { useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  GripVertical,
  Table2,
  X,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import {
  SIZE_LABELS,
  WIDGET_SIZES,
  snapSize,
  type WidgetId,
  type WidgetSize,
} from "@/lib/dashboard-layout";
import { cn } from "@/lib/utils";

/** Grid spans per size. Thirds only start on wide screens, where they have room. */
export const SPAN: Record<WidgetSize, string> = {
  4: "lg:col-span-6 xl:col-span-4",
  6: "lg:col-span-6",
  8: "lg:col-span-12 xl:col-span-8",
  12: "lg:col-span-12",
};

export interface FrameProps {
  id: WidgetId;
  title: string;
  subtitle?: string;
  size: WidgetSize;
  editing: boolean;
  /** When given, a toggle swaps the chart for its table. */
  table?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  index: number;
  count: number;
  dragging: boolean;
  dropTarget: boolean;
  onResize: (size: WidgetSize) => void;
  onMove: (toIndex: number) => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDragOver: () => void;
  onDrop: () => void;
  onDragEnd: () => void;
}

export function WidgetFrame(p: FrameProps) {
  const titleId = useId();
  const [asTable, setAsTable] = useState(false);
  const [preview, setPreview] = useState<WidgetSize | null>(null);
  const ref = useRef<HTMLElement>(null);
  const size = preview ?? p.size;

  // Drag the corner handle: the width snaps to the nearest allowed size.
  const startResize = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = ref.current;
    const grid = el?.parentElement;
    if (!el || !grid) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const colW = grid.getBoundingClientRect().width / 12;
    const left = el.getBoundingClientRect().left;
    const move = (ev: PointerEvent) =>
      setPreview(snapSize((ev.clientX - left) / colW, p.id));
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setPreview(null);
      p.onResize(snapSize((ev.clientX - left) / colW, p.id));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // Only the header starts a drag, so the resize corner and the controls keep working.
  const dragHandle = p.editing
    ? {
        draggable: true,
        onDragStart: (e: DragEvent) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", p.id);
          if (ref.current) e.dataTransfer.setDragImage(ref.current, 24, 16);
          p.onDragStart();
        },
        onDragEnd: p.onDragEnd,
      }
    : {};
  const dropZone = p.editing
    ? {
        onDragOver: (e: DragEvent) => {
          e.preventDefault();
          p.onDragOver();
        },
        onDrop: (e: DragEvent) => {
          e.preventDefault();
          p.onDrop();
        },
      }
    : {};

  return (
    <section
      ref={ref}
      aria-labelledby={titleId}
      data-widget={p.id}
      className={cn(
        "col-span-1 min-w-0",
        SPAN[size],
        p.dragging && "opacity-50",
      )}
      {...dropZone}
    >
      <Card
        className={cn(
          "relative flex h-full flex-col",
          p.editing && "border-dashed",
          p.dropTarget && "ring-2 ring-indigo-500",
          preview && "ring-2 ring-indigo-300",
        )}
      >
        <header
          className={cn(
            "flex items-start gap-2 px-4 pt-3",
            p.editing && "cursor-grab",
          )}
          {...dragHandle}
        >
          {p.editing && (
            <GripVertical
              aria-hidden
              className="mt-0.5 h-4 w-4 shrink-0 cursor-grab text-zinc-400"
            />
          )}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-sm font-semibold">
              {p.title}
            </h2>
            {p.subtitle && (
              <p className="text-xs text-zinc-500">{p.subtitle}</p>
            )}
          </div>
          {p.editing ? (
            <div className="flex shrink-0 items-center gap-1">
              <label className="sr-only" htmlFor={`${titleId}-size`}>
                Width of {p.title}
              </label>
              <select
                id={`${titleId}-size`}
                value={p.size}
                onChange={(e) =>
                  p.onResize(Number(e.target.value) as WidgetSize)
                }
                className="h-7 rounded-md border border-zinc-200 bg-white px-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
              >
                {WIDGET_SIZES.map((s) => (
                  <option key={s} value={s} disabled={snapSize(s, p.id) !== s}>
                    {SIZE_LABELS[s]}
                  </option>
                ))}
              </select>
              <IconBtn
                label={`Move ${p.title} earlier`}
                disabled={p.index === 0}
                onClick={() => p.onMove(p.index - 1)}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                label={`Move ${p.title} later`}
                disabled={p.index === p.count - 1}
                onClick={() => p.onMove(p.index + 1)}
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn label={`Remove ${p.title}`} onClick={p.onRemove}>
                <X className="h-3.5 w-3.5" />
              </IconBtn>
            </div>
          ) : (
            <div className="flex shrink-0 items-center gap-2">
              {p.action}
              {p.table && (
                <IconBtn
                  label={
                    asTable
                      ? `Show ${p.title} as a chart`
                      : `Show ${p.title} as a table`
                  }
                  pressed={asTable}
                  onClick={() => setAsTable((v) => !v)}
                >
                  {asTable ? (
                    <BarChart3 className="h-3.5 w-3.5" />
                  ) : (
                    <Table2 className="h-3.5 w-3.5" />
                  )}
                </IconBtn>
              )}
            </div>
          )}
        </header>
        <div className="flex-1 px-4 pt-3 pb-4">
          {asTable && p.table ? p.table : p.children}
        </div>
        {p.editing && (
          <button
            type="button"
            aria-label={`Resize ${p.title}`}
            title="Drag to resize"
            onPointerDown={startResize}
            className="absolute right-0 bottom-0 h-5 w-5 cursor-ew-resize touch-none rounded-br-xl"
          >
            <svg
              viewBox="0 0 10 10"
              className="absolute right-1.5 bottom-1.5 h-2.5 w-2.5 text-zinc-400"
              aria-hidden
            >
              <path
                d="M9 1L1 9M9 5L5 9"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        )}
      </Card>
    </section>
  );
}

function IconBtn({
  label,
  onClick,
  disabled,
  pressed,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-40 disabled:hover:bg-transparent dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
    >
      {children}
    </button>
  );
}
