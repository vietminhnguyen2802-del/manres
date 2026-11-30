"use client";
import { useEffect, useRef, useState } from "react";
import { QrCode, Keyboard, Loader2, X, CameraOff, Check } from "lucide-react";
import { useApp } from "./Providers";
import { Sheet } from "./ui";

// Accept only this system's table links: /menu?table=<id>&k=<key>. The server re-checks the key.
export function parseTableQr(text: string) {
  try {
    const u = new URL(text.trim(), window.location.href);
    const table = u.searchParams.get("table"), k = u.searchParams.get("k");
    if (u.pathname.replace(/\/+$/, "") !== "/menu" || !table || !k || !/^[A-Za-z0-9-]{1,10}$/.test(table)) return null;
    return { table, k };
  } catch { return null; }
}

type CamState = "idle" | "starting" | "scanning";

export function TablePicker({ onDone, autoScan = false }: { onDone?: () => void; autoScan?: boolean }) {
  const { t, pinRequired, openTable, toast } = useApp();
  const [num, setNum] = useState(""), [pin, setPin] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const [cam, setCam] = useState<CamState>("idle"), [camMsg, setCamMsg] = useState("");
  const [canScan, setCanScan] = useState<"ok" | "insecure" | "noapi">("ok");
  useEffect(() => {
    if (!window.isSecureContext) setCanScan("insecure");
    else if (!navigator.mediaDevices?.getUserMedia) setCanScan("noapi");
    else if (autoScan) setCam("starting"); // opened from a "Scan QR" entry point: start the camera right away
  }, [autoScan]);

  async function submit(body: { table: string; k?: string; pin?: string }) {
    setBusy(true); setErr("");
    const r = await openTable(body);
    setBusy(false);
    if (r.ok) { toast(t("tp.ok")); setCam("idle"); onDone?.(); return true; }
    setErr(t(r.error ?? "error"));
    return false;
  }

  return (
    <div className="space-y-5" data-testid="table-picker">
      <div>
        {canScan === "ok" ? (
          cam === "idle" ? (
            <button className="btn-primary h-12 w-full text-base" onClick={() => { setCamMsg(""); setCam("starting"); }} data-testid="tp-scan"><QrCode size={20} />{t("tp.scan")}</button>
          ) : (
            <Scanner
              onReady={() => setCam("scanning")}
              onCode={async (text) => {
                const hit = parseTableQr(text);
                if (!hit) { setCamMsg(t("tp.foreign")); return false; }
                return submit(hit);
              }}
              onError={(m) => { setCam("idle"); setCamMsg(m); }}
              onClose={() => setCam("idle")}
              starting={cam === "starting"}
            />
          )
        ) : (
          <p className="flex gap-2.5 rounded-2xl bg-white/[.05] p-3.5 text-sm text-neutral-300 ring-1 ring-inset ring-white/10" data-testid="tp-scan-unavailable">
            <CameraOff size={18} className="mt-0.5 shrink-0 text-muted" />{t(canScan === "insecure" ? "tp.insecure" : "tp.noCamApi")}
          </p>
        )}
        {camMsg && <p className="mt-2 text-sm text-amber-300" role="alert">{camMsg}</p>}
      </div>

      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (num.trim()) submit({ table: num.trim(), ...(pin.trim() ? { pin: pin.trim() } : {}) }); }}>
        <p className="flex items-center gap-2 text-sm font-semibold text-neutral-200"><Keyboard size={16} className="text-secondary" />{t("tp.manual")}</p>
        <div className={`grid gap-2 ${pinRequired ? "grid-cols-2" : ""}`}>
          <label className="block"><span className="sr-only">{t("tp.tableLabel")}</span>
            <input className="input h-12 text-base uppercase placeholder:normal-case" inputMode="text" autoCapitalize="characters" maxLength={10} placeholder={t("tp.tablePh")} aria-label={t("tp.tableLabel")} value={num} onChange={(e) => setNum(e.target.value)} data-testid="tp-table" /></label>
          {pinRequired && <label className="block"><span className="sr-only">{t("tp.pin")}</span>
            <input className="input h-12 text-base tracking-[0.3em]" inputMode="numeric" pattern="[0-9]*" maxLength={8} placeholder="••••••" aria-label={t("tp.pin")} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} data-testid="tp-pin" /></label>}
        </div>
        {pinRequired && <p className="text-xs text-muted">{t("tp.pin")}</p>}
        {err && <p className="text-sm text-red-300" role="alert" data-testid="tp-error">{err}</p>}
        <button className="btn-ghost h-12 w-full" disabled={busy || !num.trim() || (pinRequired && pin.length < 4)} data-testid="tp-submit">
          {busy ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />}{t("tp.open")}
        </button>
      </form>
    </div>
  );
}

// Camera preview + decoder: BarcodeDetector when the browser has it, otherwise jsQR on canvas frames.
function Scanner({ onCode, onError, onReady, onClose, starting }: { onCode: (s: string) => Promise<boolean>; onError: (m: string) => void; onReady: () => void; onClose: () => void; starting: boolean }) {
  const { t } = useApp();
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef({ onCode, onError, onReady }); cb.current = { onCode, onError, onReady };
  useEffect(() => {
    let stream: MediaStream | null = null, stop = false, timer: any, lastBad = "";
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch (e: any) {
        const n = e?.name;
        cb.current.onError(t(n === "NotAllowedError" || n === "SecurityError" ? "tp.denied" : n === "NotFoundError" || n === "OverconstrainedError" ? "tp.nocam" : "tp.camErr"));
        return;
      }
      if (stop || !video.current) { stream.getTracks().forEach((x) => x.stop()); return; }
      video.current.srcObject = stream;
      await video.current.play().catch(() => {});
      cb.current.onReady();
      const BD = (window as any).BarcodeDetector;
      let detector: any = null;
      try { if (BD && (!BD.getSupportedFormats || (await BD.getSupportedFormats()).includes("qr_code"))) detector = new BD({ formats: ["qr_code"] }); } catch {}
      const jsQR = detector ? null : (await import("jsqr")).default;
      const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
      const tick = async () => {
        if (stop || !video.current) return;
        const v = video.current;
        let text: string | null = null;
        if (v.readyState >= 2) {
          if (detector) text = (await detector.detect(v).catch(() => []))[0]?.rawValue ?? null;
          else if (ctx && jsQR) {
            canvas.width = v.videoWidth; canvas.height = v.videoHeight;
            ctx.drawImage(v, 0, 0);
            text = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data ?? null;
          }
        }
        if (text && text !== lastBad) {
          const ok = await cb.current.onCode(text);
          if (ok) return;
          lastBad = text;
        }
        timer = setTimeout(tick, 220);
      };
      tick();
    })();
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((x) => x.stop()); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="relative overflow-hidden rounded-3xl bg-black ring-1 ring-white/10" data-testid="tp-camera">
      <video ref={video} playsInline muted className="aspect-square w-full object-cover sm:aspect-video" />
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        <div className="h-[58%] w-[58%] rounded-3xl border-[3px] border-secondary/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] sm:h-[70%] sm:w-[40%]" />
      </div>
      <p className="absolute inset-x-0 bottom-3 text-center text-sm font-semibold text-white drop-shadow">{starting ? <Loader2 className="mx-auto animate-spin" /> : t("tp.aim")}</p>
      <button className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full bg-black/60" aria-label={t("tp.stop")} onClick={onClose}><X size={18} /></button>
    </div>
  );
}

export function TablePickerSheet() {
  const { picker, pickerScan, closePicker, t } = useApp();
  return (
    <Sheet open={picker} onClose={closePicker} label={t("tp.title")} testid="table-picker-sheet">
      <div className="space-y-4 p-6">
        <div className="flex items-start justify-between gap-3">
          <div><h2 className="text-xl font-bold">{t("tp.title")}</h2><p className="mt-1 text-sm text-muted">{t("tp.sub")}</p></div>
          <button className="icon-btn shrink-0" aria-label={t("close")} onClick={closePicker}><X size={18} /></button>
        </div>
        {picker && <TablePicker onDone={closePicker} autoScan={pickerScan} />}
      </div>
    </Sheet>
  );
}
