import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "./db";

export type AppRole = "super_admin" | "tenant_admin" | "admin" | "staff" | "customer";

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: AppRole;
  restaurant_id: number;
  is_active: boolean;
  token_version: number;
  loyalty_points?: number;
  loyalty_stamps?: number;
}

export interface TableSession {
  gsid: string;
  tid: number | null;
  rid: number;
}

const DEV_JWT_FALLBACK = "dev-only-jwt-secret-change-me-32-chars-minimum";
const DEV_TSESS_FALLBACK = "dev-only-tsess-secret-change-me-32-chars-minimum";

function jwtSecret(): string {
  return process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16
    ? process.env.JWT_SECRET
    : DEV_JWT_FALLBACK;
}

function tsessSecret(): string {
  return process.env.TABLE_SESSION_SECRET && process.env.TABLE_SESSION_SECRET.length >= 16
    ? process.env.TABLE_SESSION_SECRET
    : DEV_TSESS_FALLBACK;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 32).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (stored.startsWith("scrypt$")) {
    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    const [, salt, hex] = parts;
    const derived = crypto.scryptSync(password, salt, 32);
    const target = Buffer.from(hex, "hex");
    if (derived.length !== target.length) return false;
    return crypto.timingSafeEqual(derived, target);
  }
  return false;
}

function signPayload(payload: object, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

function verifyPayload<T>(token: string | undefined, secret: string): T | null {
  if (!token || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = crypto.createHmac("sha256", secret).update(body).digest();
  const got = Buffer.from(sig, "base64url");
  if (expected.length !== got.length || !crypto.timingSafeEqual(expected, got)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

export function createAuthToken(u: { id: number; role: string; restaurant_id: number; token_version: number }): string {
  return signPayload(
    {
      uid: u.id,
      role: u.role,
      rid: u.restaurant_id || 1,
      tv: u.token_version ?? 0,
      exp: Date.now() + 7 * 86400_000,
    },
    jwtSecret(),
  );
}

export function createTableToken(s: TableSession): string {
  return signPayload(
    {
      gsid: s.gsid,
      tid: s.tid,
      rid: s.rid || 1,
      exp: Date.now() + 2 * 86400_000,
    },
    tsessSecret(),
  );
}

export function setAuthCookie(res: NextResponse, token: string): void {
  res.cookies.set("auth", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "true",
    path: "/",
    maxAge: 7 * 86400,
  });
}

export function clearAuthCookie(res: NextResponse): void {
  res.cookies.set("auth", "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
}

export function setTableCookie(res: NextResponse, token: string): void {
  res.cookies.set("tsess", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "true",
    path: "/",
    maxAge: 2 * 86400,
  });
}

export async function getAuthUser(req: NextRequest): Promise<AuthUser | null> {
  const token = req.cookies.get("auth")?.value;
  const decoded = verifyPayload<{ uid: number; tv: number }>(token, jwtSecret());
  if (!decoded?.uid) return null;
  const row = await db.one<AuthUser>(
    "SELECT id, name, email, role, COALESCE(restaurant_id, 1) AS restaurant_id, is_active, token_version, loyalty_points, loyalty_stamps FROM users WHERE id = $1",
    [decoded.uid],
  );
  if (!row || !row.is_active || Number(row.token_version) !== Number(decoded.tv)) return null;
  return {
    ...row,
    id: Number(row.id),
    restaurant_id: Number(row.restaurant_id || 1),
    token_version: Number(row.token_version || 0),
    loyalty_points: Number(row.loyalty_points || 0),
    loyalty_stamps: Number(row.loyalty_stamps || 0),
  };
}

export function getTableSession(req: NextRequest): TableSession {
  const token = req.cookies.get("tsess")?.value;
  const decoded = verifyPayload<TableSession>(token, tsessSecret());
  if (decoded?.gsid) {
    return {
      gsid: decoded.gsid,
      tid: decoded.tid ?? null,
      rid: Number(decoded.rid || 1),
    };
  }
  return {
    gsid: `guest-${crypto.randomBytes(8).toString("hex")}`,
    tid: null,
    rid: 1,
  };
}

export function isTenantAdmin(role?: string | null): boolean {
  return role === "tenant_admin" || role === "admin" || role === "super_admin";
}

export function isStaffOrAbove(role?: string | null): boolean {
  return role === "staff" || isTenantAdmin(role);
}

export function isSuperAdmin(role?: string | null): boolean {
  return role === "super_admin";
}

export function effectiveRestaurantId(req: NextRequest, user: AuthUser | null, tsess?: TableSession): number {
  const qRid = req.nextUrl.searchParams.get("restaurant_id");
  if (user?.role === "super_admin" && qRid && /^\d+$/.test(qRid)) {
    return Number(qRid);
  }
  if (user?.restaurant_id) return user.restaurant_id;
  if (tsess?.rid) return tsess.rid;
  return 1;
}

export function jsonError(code: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: code, ...(extra ?? {}) }, { status });
}
