import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const fd = await req.formData().catch(() => null);
  const file = fd?.get("file") as File | null;
  if (!file) return jsonError("no_file", 400);
  if (file.size > 3 * 1024 * 1024) return jsonError("file_too_large", 400);
  // Store safely as data URL so serverless cloud environments (Vercel) need zero ephemeral disk persistence.
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = file.type || "image/jpeg";
  return NextResponse.json({ url: `data:${mime};base64,${buf.toString("base64")}` });
}
