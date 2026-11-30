import { NextResponse } from "next/server";
import { db } from "@/lib/server/db";

export async function GET() {
  try {
    const r = await db.one<{ count: string }>("SELECT count(*)::text AS count FROM restaurants");
    return NextResponse.json({
      ok: true,
      dbMode: db.mode,
      restaurants: Number(r?.count ?? 0),
      demoSandbox: process.env.NEXT_PUBLIC_DEMO_SANDBOX !== "false",
      timestamp: new Date().toISOString(),
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message ?? "db_error" }, { status: 500 });
  }
}
