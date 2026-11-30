import { NextRequest, NextResponse } from "next/server";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";
import { getBaOverview, resolveRange } from "@/lib/server/ba-engine";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const sp = req.nextUrl.searchParams;
  const range = resolveRange(sp);
  const dataMode = sp.get("data") || "real";
  const overview = await getBaOverview(rid, range, dataMode);
  return NextResponse.json(overview);
}
