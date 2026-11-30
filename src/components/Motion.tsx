"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

interface PillRect {
  x: number;
  y: number;
  w: number;
  h: number;
  ready: boolean;
  animated: boolean;
}

/**
 * Shared-layout sliding highlight pill (Emil Kowalski / FLIP GPU pattern).
 * Uses a callback ref so it measures immediately even when the nav mounts
 * after async auth/data loading, and tracks resizes via ResizeObserver.
 */
export function useSlidingPill(activeKey: string) {
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const [rect, setRect] = useState<PillRect>({ x: 0, y: 0, w: 0, h: 0, ready: false, animated: false });
  const hasMeasuredRef = useRef(false);

  const measure = useCallback(
    (animate: boolean) => {
      if (!containerEl) return;
      const el = containerEl.querySelector<HTMLElement>(`[data-tab-key="${CSS.escape(activeKey)}"]`);
      if (!el) return;
      const x = el.offsetLeft;
      const y = el.offsetTop;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (w === 0 && h === 0) return;
      setRect({ x, y, w, h, ready: true, animated: animate });
      hasMeasuredRef.current = true;
    },
    [containerEl, activeKey],
  );

  useLayoutEffect(() => {
    if (!containerEl) return;
    measure(hasMeasuredRef.current);
  }, [containerEl, measure]);

  useEffect(() => {
    if (!containerEl || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure(false));
    ro.observe(containerEl);
    return () => ro.disconnect();
  }, [containerEl, measure]);

  const style: React.CSSProperties = rect.ready
    ? {
        width: rect.w,
        height: rect.h,
        transform: `translate3d(${rect.x}px, ${rect.y}px, 0)`,
        opacity: 1,
        transition: rect.animated
          ? "transform 240ms cubic-bezier(0.22, 1, 0.36, 1), width 240ms cubic-bezier(0.22, 1, 0.36, 1), height 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease"
          : "none",
      }
    : { opacity: 0 };

  return { containerRef: setContainerEl, pillStyle: style, ready: rect.ready };
}

export interface SlidingTabItem<T extends string> {
  key: T;
  label: string;
  icon?: React.ElementType;
  testId?: string;
}

export function SlidingTabs<T extends string>({
  items,
  value,
  onChange,
  variant = "primary",
  ariaLabel,
  className = "",
}: {
  items: readonly SlidingTabItem<T>[];
  value: T;
  onChange: (k: T) => void;
  variant?: "primary" | "light" | "amber";
  ariaLabel?: string;
  className?: string;
}) {
  const { containerRef, pillStyle } = useSlidingPill(value);

  const pillColor =
    variant === "light"
      ? "bg-white shadow-sm"
      : variant === "amber"
        ? "bg-secondary shadow-sm"
        : "bg-primary-strong shadow-glow";

  const activeText =
    variant === "light" || variant === "amber" ? "text-neutral-900 font-semibold" : "text-white font-semibold";

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`relative inline-flex max-w-full flex-wrap items-center gap-1 rounded-2xl border border-white/10 bg-black/30 p-1 ${className}`}
    >
      <span
        aria-hidden
        style={pillStyle}
        className={`pointer-events-none absolute left-0 top-0 rounded-xl will-change-transform ${pillColor}`}
      />
      {items.map((item) => {
        const Icon = item.icon;
        const active = item.key === value;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={active}
            data-tab-key={item.key}
            data-testid={item.testId}
            onClick={() => onChange(item.key)}
            className={`relative z-10 flex min-h-[38px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-xs transition-colors duration-150 active:scale-[.98] sm:text-sm ${
              active ? activeText : "font-medium text-neutral-300 hover:text-white"
            }`}
          >
            {Icon && <Icon size={15} className="shrink-0" />}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
