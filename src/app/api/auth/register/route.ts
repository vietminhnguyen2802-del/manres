import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { createAuthToken, hashPassword, jsonError, setAuthCookie } from "@/lib/server/auth";

export async function POST(req: NextRequest) {
  const { name, email, password } = await req.json().catch(() => ({}));
  if (!name || !email || !password || String(password).length < 6) {
    return jsonError("validation_failed", 400);
  }
  const exists = await db.one("SELECT id FROM users WHERE lower(email) = lower($1)", [String(email).trim()]);
  if (exists) return jsonError("email_taken", 409);

  const user = await db.one<any>(
    `INSERT INTO users(name,email,password_hash,role,restaurant_id) VALUES($1,$2,$3,'customer',1) RETURNING id,name,email,role,restaurant_id,token_version`,
    [String(name).trim(), String(email).trim().toLowerCase(), hashPassword(String(password))],
  );
  const token = createAuthToken({
    id: Number(user.id),
    role: user.role,
    restaurant_id: Number(user.restaurant_id || 1),
    token_version: Number(user.token_version || 0),
  });
  const res = NextResponse.json({ user }, { status: 201 });
  setAuthCookie(res, token);
  return res;
}
