"use client";
import { useEffect, useState } from "react";

export interface MenuData { products: any[]; categories: any[]; promotions: any[] }
let cache: Promise<MenuData> | null = null;

// Shared, in-memory cache of the full menu for Home, product sheets and suggestions.
export function loadMenu(fresh = false) {
  if (fresh || !cache) cache = fetch("/api/menu").then((r) => r.json()).catch((e) => { cache = null; throw e; });
  return cache;
}
export function useMenu() {
  const [d, setD] = useState<MenuData | null>(null);
  useEffect(() => { let live = true; loadMenu().then((x) => live && setD(x)).catch(() => {}); return () => { live = false; }; }, []);
  return d;
}
