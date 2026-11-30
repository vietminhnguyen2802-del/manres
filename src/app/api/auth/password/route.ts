import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { createAuthToken, getAuthUser, hashPassword, jsonError, setAuthCookie, verifyPassword } from "@/lib/server/auth";

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return jsonError("unauthorized", 401);
  const { currentPassword, newPassword } = await req.json().catch(() => ({}));
  if (!currentPassword || !newPassword || String(newPassword).length < 8) return jsonError("validation_failed", 400);
  if (currentPassword === newPassword) return jsonError("same_password", 422);

  const row = await db.one<any>("SELECT password_hash, token_version FROM users WHERE id = $1", [user.id]);
  if (!row || !verifyPassword(String(currentPassword), row.password_hash)) return jsonError("wrong_password", 403);

  const nextVer = Number(row.token_version || 0) + 1;
  await db.query("UPDATE users SET password_hash = $1, token_version = $2 WHERE id = $3", [hashPassword(String(newPassword)), nextVer, user.id]);
  const res = NextResponse.json({ ok: true });
  setAuthCookie(res, createAuthToken({ id: user.id, role: user.role, restaurant_id: user.restaurant_id, token_version: nextVer }));
  return res;
}
