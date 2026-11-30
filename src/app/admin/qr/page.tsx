"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Printer, Flame } from "lucide-react";
import { useApp } from "@/components/Providers";
import { OriginNotice } from "@/components/OriginNotice";

// Printable sheet with every table's QR code (A4, two cards per row).
export default function PrintQr() {
  const router = useRouter();
  const { t, lang } = useApp();
  const [d, setD] = useState<any>(null);
  useEffect(() => {
    fetch("/api/admin/tables/qr").then(async (r) => (r.status === 401 || r.status === 403 ? router.push("/login") : setD(await r.json())));
  }, [router]);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/admin#Tables" className="btn-ghost"><ArrowLeft size={17} />{t("back")}</Link>
        <h1 className="h-display mr-auto min-w-0 text-2xl sm:text-3xl">{t("ad.printAll")}</h1>
        <Link href="/admin/menu-cards" className="btn-ghost" data-testid="mc-link">{lang === "vi" ? "Thẻ menu (poster)" : "Menu cards (poster)"}</Link>
        <Link href="/admin/table-cards" className="btn-ghost" data-testid="tent-link">{lang === "vi" ? "Thẻ đặt bàn (gấp đôi)" : "Table tent cards"}</Link>
        <button className="btn-primary" disabled={!d} onClick={() => window.print()} data-testid="print-btn"><Printer size={17} />{lang === "vi" ? "In" : "Print"}</button>
      </div>
      {d && <OriginNotice origin={d.origin} source={d.originSource} warning={d.originWarning} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-2 print:gap-6 [&>*]:min-w-0" data-testid="qr-sheet">
        {!d && Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-96 rounded-3xl" />)}
        {d?.tables.map((x: any) => (
          <div key={x.table} className="flex break-inside-avoid flex-col items-center gap-3 rounded-3xl bg-white p-6 text-center text-neutral-900 print:rounded-2xl print:border print:border-neutral-300" data-testid="qr-card">
            <div className="flex flex-wrap items-center justify-center gap-x-2 text-xs font-semibold uppercase tracking-[0.15em] text-neutral-600 sm:text-sm sm:tracking-[0.2em]"><Flame size={16} className="text-primary" />Lửa Hồng · Hotpot & BBQ</div>
            <div className="font-display text-5xl font-bold">{x.table}</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={x.dataUrl} alt={`QR ${x.table}`} className="w-56" />
            <div className="text-lg font-bold">Quét mã để gọi món</div>
            <div className="-mt-2 text-sm text-neutral-600">Scan to order · Gọi nhân viên · Thay vỉ nướng</div>
            <div className="rounded-xl border border-dashed border-neutral-300 px-4 py-1.5 text-sm text-neutral-700">Mã bàn / Table code: <b className="font-mono text-base tracking-[0.25em] text-neutral-900" data-testid="qr-pin">{x.pin}</b></div>
            <div className="max-w-full break-all text-[10px] text-neutral-400">{x.url}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
