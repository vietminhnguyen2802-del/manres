import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { createAuthToken, getAuthUser, hashPassword, jsonError, setAuthCookie, clearAuthCookie, verifyPassword } from "@/lib/server/auth";

export async function POST(req: NextRequest) {
  const { email, password } = await req.json().catch(() => ({}));
  if (!email || !password) return jsonError("validation_failed", 400);
  const user = await db.one<any>("SELECT * FROM users WHERE lower(email) = lower($1)", [String(email).trim()]);
  if (!user || !verifyPassword(String(password), user.password_hash)) {
    return jsonError("invalid_credentials", 401);
  }
  if (!user.is_active) return jsonError("account_locked", 403);

  const token = createAuthToken({
    id: Number(user.id),
    role: user.role,
    restaurant_id: Number(user.restaurant_id || 1),
    token_version: Number(user.token_version || 0),
  });
  const res = NextResponse.json({
    user: {
      id: Number(user.id),
      name: user.name,
      email: user.email,
      role: user.role,
      restaurant_id: Number(user.restaurant_id || 1),
      loyalty_points: Number(user.loyalty_points || 0),
      loyalty_stamps: Number(user.loyalty_stamps || 0),
    },
  });
  setAuthCookie(res, token);
  return res;
}
