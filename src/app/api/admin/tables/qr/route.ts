import QRCode from "qrcode";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const origin = process.env.APP_URL?.trim() || `${req.nextUrl.protocol}//${req.headers.get("host") || "localhost:3100"}`;
  const rows = await db.query<any>("SELECT * FROM tables WHERE restaurant_id = $1 AND status = 'active' ORDER BY table_number ASC", [rid]);
  const tables = await Promise.all(
    rows.map(async (t) => {
      const url = `${origin}/menu?table=${encodeURIComponent(t.table_number)}&k=${encodeURIComponent(t.qr_key)}`;
      const dataUrl = await QRCode.toDataURL(url, { width: 300, margin: 1 });
      return { id: Number(t.id), table: t.table_number, pin: t.pin, capacity: t.capacity, url, dataUrl };
    }),
  );
  return NextResponse.json({
    origin,
    originSource: process.env.APP_URL ? "APP_URL" : "request",
    originWarning: origin.includes("localhost"),
    appUrlSet: !!process.env.APP_URL,
    tables,
  });
}
