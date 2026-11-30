"use client";
import { useEffect, useState } from "react";
import { ProductDetail } from "@/components/ProductDetail";

// Any product without a pre-rendered page: /product?id=42, or /product/42 when the server falls back to this file.
export default function Page() {
  const [id, setId] = useState<number | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("id");
    const m = window.location.pathname.match(/\/product\/(\d+)/);
    setId(Number(q ?? m?.[1] ?? 0));
  }, []);
  if (id === null) return null;
  return <ProductDetail id={id} />;
}
