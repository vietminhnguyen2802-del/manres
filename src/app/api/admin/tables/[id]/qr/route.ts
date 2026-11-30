import QRCode from "qrcode";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { id } = await params;
  const t = await db.one<any>("SELECT * FROM tables WHERE id = $1 AND restaurant_id = $2", [Number(id), rid]);
  if (!t) return jsonError("not_found", 404);
  const origin = process.env.APP_URL?.trim() || `${req.nextUrl.protocol}//${req.headers.get("host") || "localhost:3100"}`;
  const url = `${origin}/menu?table=${encodeURIComponent(t.table_number)}&k=${encodeURIComponent(t.qr_key)}`;
  const dataUrl = await QRCode.toDataURL(url, { width: 320, margin: 1 });
  return NextResponse.json({ table: t.table_number, pin: t.pin, url, dataUrl, origin, originSource: process.env.APP_URL ? "APP_URL" : "request", originWarning: origin.includes("localhost") });
}
