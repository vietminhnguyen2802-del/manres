import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { DEFAULT_MENU_CARD } from "@/lib/menu-card";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const row = await db.one<{ value: string }>("SELECT value FROM settings WHERE key = $1", [`menu_card_${rid}`]);
  const config = row ? JSON.parse(row.value) : DEFAULT_MENU_CARD;
  return NextResponse.json({ config, saved: !!row, defaults: DEFAULT_MENU_CARD });
}

export async function PUT(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const b = await req.json().catch(() => null);
  if (!b) return jsonError("validation_failed", 400);
  await db.query("INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT (key) DO UPDATE SET value = $2", [`menu_card_${rid}`, JSON.stringify(b)]);
  return NextResponse.json({ config: b, saved: true });
}

export async function DELETE(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  await db.query("DELETE FROM settings WHERE key = $1", [`menu_card_${rid}`]);
  return NextResponse.json({ config: DEFAULT_MENU_CARD, saved: false });
}
