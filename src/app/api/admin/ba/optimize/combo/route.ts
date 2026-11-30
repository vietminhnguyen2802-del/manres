import { NextRequest, NextResponse } from "next/server";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";
import { optimizeComboPlans } from "@/lib/server/ba-engine";

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { budget = 600000, people = 4, mode = "both" } = await req.json().catch(() => ({}));
  const res = await optimizeComboPlans(rid, Math.max(100000, Number(budget)), Math.min(20, Math.max(1, Number(people))), String(mode));
  return NextResponse.json(res);
}
