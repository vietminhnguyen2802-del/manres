"use client";
import { useEffect, useRef } from "react";

// Subscribes to /api/events and also calls onTick every 15s as a fallback if SSE drops.
export function useSSE(handlers: Record<string, (d: any) => void>, onTick?: () => void, enabled = true) {
  const h = useRef(handlers); h.current = handlers;
  const tick = useRef(onTick); tick.current = onTick;
  useEffect(() => {
    if (!enabled) return;
    const es = new EventSource("/api/events");
    for (const k of ["order.created", "order.updated", "service.created", "service.updated"])
      es.addEventListener(k, (e) => h.current[k]?.(JSON.parse((e as MessageEvent).data)));
    const iv = setInterval(() => tick.current?.(), 15000);
    return () => { es.close(); clearInterval(iv); };
  }, [enabled]);
}
