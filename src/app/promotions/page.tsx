"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/Providers";
import { PromoCard } from "@/components/PromoCard";

export default function Page() {
  const { t, lang } = useApp();
  const [promos, setPromos] = useState<any[] | null>(null);
  useEffect(() => { fetch("/api/menu?group=combo").then((r) => r.json()).then((j) => setPromos(j.promotions)); }, []);
  return (
    <div>
      <p className="eyebrow">Lửa Hồng</p>
      <h1 className="h-display mt-1 text-4xl sm:text-5xl">{t("nav.promo")}</h1>
      <p className="mt-2 max-w-xl text-sm text-muted">{lang === "vi" ? "Nhập mã ở bước thanh toán trong giỏ hàng. Ưu đãi tự động được áp dụng khi đơn đủ điều kiện." : "Enter a code at checkout in your cart. Automatic offers apply once your order qualifies."}</p>
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {promos ? promos.map((p) => <PromoCard key={p.id} p={p} />) : [0, 1].map((i) => <div key={i} className="skeleton h-36 rounded-3xl" />)}
      </div>
    </div>
  );
}
