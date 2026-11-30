"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Printer, Flame, QrCode, Sparkles, ConciergeBell, Droplet } from "lucide-react";
import { useApp } from "@/components/Providers";
import { OriginNotice } from "@/components/OriginNotice";
import { SITE } from "@/lib/site";

// Fold-in-half table tent: one A4 sheet per table, two A5 panels (top one upside down) so both sides read when standing.
export default function TableCards() {
  const router = useRouter();
  const { t, lang } = useApp();
  const [d, setD] = useState<any>(null);
  const [light, setLight] = useState(false);
  useEffect(() => {
    fetch("/api/admin/tables/qr").then(async (r) => (r.status === 401 || r.status === 403 ? router.push("/login") : setD(await r.json())));
  }, [router]);
  const host = d ? d.origin.replace(/^https?:\/\//, "") : "";
  const vi = lang === "vi";
  return (
    <div className="space-y-5">
      {/* Print only the sheets, edge to edge, with background colours kept */}
      <style>{`@media print { @page { size: A4 portrait; margin: 0; } body * { visibility: hidden !important; } .tent-print, .tent-print * { visibility: visible !important; } .tent-print { position: absolute; left: 0; top: 0; } .tent-sheet { break-after: page; box-shadow: none !important; margin: 0 !important; } * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/admin/qr" className="btn-ghost"><ArrowLeft size={17} />{t("back")}</Link>
        <h1 className="h-display mr-auto min-w-0 text-2xl sm:text-3xl">{vi ? "Thẻ đặt bàn" : "Table tent cards"}</h1>
        <label className="chip h-10 cursor-pointer gap-2 bg-white/[.07] px-4 ring-1 ring-inset ring-white/10">
          <input type="checkbox" checked={light} onChange={(e) => setLight(e.target.checked)} data-testid="tent-light" />{vi ? "Nền sáng (tiết kiệm mực)" : "Light background (saves ink)"}
        </label>
        <button className="btn-primary" disabled={!d} onClick={() => window.print()} data-testid="tent-print"><Printer size={17} />{vi ? "In" : "Print"}</button>
      </div>
      <p className="text-sm text-muted print:hidden">{vi ? "In khổ A4, tỉ lệ 100% (tắt \"Vừa trang\"), bật \"Hình nền\". Mỗi tờ là một bàn: gấp đôi theo đường nét đứt, dựng thành chữ A — hai mặt đều đọc được." : "Print on A4 at 100% scale with background graphics on. One sheet per table: fold along the dashed line and stand it as a tent — both sides read upright."}</p>
      {d && <OriginNotice origin={d.origin} source={d.originSource} warning={d.originWarning} />}
      {!d && <div className="skeleton h-[60vh] rounded-3xl" />}
      <div className="overflow-x-auto pb-4 print:overflow-visible print:p-0">
        <div className="tent-print flex flex-col items-center gap-8 print:block" data-testid="tent-sheets">
          {d?.tables.map((x: any) => (
            <div key={x.table} className="tent-sheet relative shrink-0 overflow-hidden bg-white shadow-2xl" style={{ width: "210mm", height: "297mm" }} data-testid="tent-sheet">
              <div style={{ height: "148.5mm", transform: "rotate(180deg)" }}><Panel x={x} host={host} light={light} /></div>
              <div style={{ height: "148.5mm" }}><Panel x={x} host={host} light={light} /></div>
              <div className="absolute inset-x-0 border-t border-dashed border-neutral-400" style={{ top: "148.5mm" }} aria-hidden />
              <span className="absolute right-[6mm] -translate-y-1/2 bg-white px-1 text-[8pt] text-neutral-500 print:hidden" style={{ top: "148.5mm" }}>✂ {vi ? "gấp tại đây" : "fold here"}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Panel({ x, host, light }: { x: any; host: string; light: boolean }) {
  const c = light
    ? { bg: "#FFFFFF", fg: "#1A1714", sub: "#5C5048", card: "#F6EFE6", line: "#E6DACB", accent: "#C2410C" }
    : { bg: "#171310", fg: "#F6EFE6", sub: "#C9BCAE", card: "#241F1A", line: "#3A322B", accent: "#F5A623" };
  const steps: [any, string, string][] = [
    [QrCode, "Quét mã, chọn món", "Thực đơn có ảnh, giá rõ ràng · Scan & order"],
    [Sparkles, "Hỏi trợ lý Mia", "Gợi ý món theo ngân sách nhóm · Ask Mia"],
    [Flame, "Thay vỉ nướng một chạm", "Thêm than, nước, gọi nhân viên, thanh toán"],
  ];
  return (
    <div className="flex h-full w-full" style={{ background: light ? c.bg : `radial-gradient(120mm 90mm at 85% 0%, #3A2215, ${c.bg} 70%)`, color: c.fg, padding: "12mm 13mm", gap: "10mm" }}>
      <div className="flex shrink-0 flex-col items-center justify-center" style={{ width: "70mm", gap: "4mm" }}>
        <div className="rounded-[5mm] bg-white" style={{ padding: "3mm", boxShadow: light ? "none" : "0 0 0 1.2mm #E85D26" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={x.dataUrl} alt={`QR ${x.table}`} style={{ width: "60mm", height: "60mm", display: "block" }} />
        </div>
        <div className="text-center" style={{ fontSize: "9pt", color: c.sub }}>Mã bàn · Table code</div>
        <div className="font-mono font-bold" style={{ fontSize: "17pt", letterSpacing: "0.3em", marginTop: "-3mm" }} data-testid="tent-pin">{x.pin}</div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between">
        <div>
          <div className="flex items-center font-semibold uppercase" style={{ gap: "2mm", fontSize: "9pt", letterSpacing: "0.22em", color: c.accent }}>
            <Flame style={{ width: "4.5mm", height: "4.5mm" }} />Lửa Hồng · Hotpot &amp; BBQ
          </div>
          <div className="font-display font-bold" style={{ fontSize: "40pt", lineHeight: 1.05, marginTop: "2mm" }}>Bàn {x.table.replace(/^T/, "")}</div>
          <div className="font-semibold" style={{ fontSize: "14pt", marginTop: "1mm" }}>Quét mã QR để gọi món</div>
          <div style={{ fontSize: "9.5pt", color: c.sub }}>Scan the QR code to order from your table</div>
        </div>
        <div className="flex flex-col" style={{ gap: "2.5mm" }}>
          {steps.map(([I, h, s]) => (
            <div key={h} className="flex items-center rounded-[3mm]" style={{ background: c.card, border: `0.3mm solid ${c.line}`, padding: "2.4mm 3mm", gap: "3mm" }}>
              <I style={{ width: "6mm", height: "6mm", color: "#E85D26", flexShrink: 0 }} />
              <div className="min-w-0"><div className="font-bold" style={{ fontSize: "10.5pt", lineHeight: 1.2 }}>{h}</div><div style={{ fontSize: "8pt", color: c.sub, lineHeight: 1.3 }}>{s}</div></div>
            </div>
          ))}
        </div>
        <div style={{ fontSize: "7.5pt", color: c.sub, lineHeight: 1.45 }}>
          <div className="flex items-start" style={{ gap: "1.5mm" }}><ConciergeBell style={{ width: "3.5mm", height: "3.5mm", flexShrink: 0, marginTop: "0.4mm" }} /><span>Không quét được? Mở <b style={{ color: c.fg }}>{host}</b> → Giỏ hàng → Chọn bàn, nhập số bàn và mã bàn.</span></div>
          <div className="flex items-start" style={{ gap: "1.5mm" }}><Droplet style={{ width: "3.5mm", height: "3.5mm", flexShrink: 0, marginTop: "0.4mm" }} /><span>Wi-Fi: hỏi nhân viên · {SITE.address}</span></div>
        </div>
      </div>
    </div>
  );
}
