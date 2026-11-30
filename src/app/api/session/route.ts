import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { createTableToken, getTableSession, jsonError, setTableCookie } from "@/lib/server/auth";

function normalizeTable(raw: string): string {
  const s = raw.trim().toUpperCase();
  if (/^\d{1,2}$/.test(s)) return `T${s.padStart(2, "0")}`;
  if (/^T\d{1}$/.test(s)) return `T0${s.slice(1)}`;
  return s;
}

export async function GET(req: NextRequest) {
  const ts = getTableSession(req);
  const pinRequired = process.env.QR_KEY_REQUIRED === "true";
  if (!ts.tid) return NextResponse.json({ table: null, pinRequired });
  const t = await db.one<any>("SELECT id, table_number FROM tables WHERE id = $1 AND status = 'active'", [ts.tid]);
  if (!t) return NextResponse.json({ table: null, pinRequired });
  return NextResponse.json({ table: { id: Number(t.id), number: t.table_number }, pinRequired });
}

export async function POST(req: NextRequest) {
  const ts = getTableSession(req);
  const pinRequired = process.env.QR_KEY_REQUIRED === "true";
  const body = await req.json().catch(() => ({}));
  const rid = Number(body.restaurantId || ts.rid || 1);

  if (!body.table) {
    let tableObj = null;
    if (ts.tid) {
      const t = await db.one<any>("SELECT id, table_number FROM tables WHERE id = $1 AND status = 'active'", [ts.tid]);
      if (t) tableObj = { id: Number(t.id), number: t.table_number };
    }
    const res = NextResponse.json({ table: tableObj, pinRequired });
    setTableCookie(res, createTableToken(ts));
    return res;
  }

  const num = normalizeTable(String(body.table));
  const row = await db.one<any>(
    "SELECT id, restaurant_id, table_number, qr_key, pin FROM tables WHERE restaurant_id = $1 AND table_number = $2 AND status = 'active'",
    [rid, num],
  );
  if (!row) return jsonError("table_not_found", 404);

  if (pinRequired) {
    if (body.k) {
      if (String(body.k) !== String(row.qr_key)) return jsonError("invalid_qr_key", 403);
    } else if (body.pin) {
      if (String(body.pin) !== String(row.pin)) return jsonError("invalid_pin", 403);
    } else {
      return jsonError("pin_required", 403);
    }
  }

  const nextSess = { gsid: ts.gsid, tid: Number(row.id), rid: Number(row.restaurant_id) };
  await db.query(
    `INSERT INTO selection_timings(restaurant_id,guest_session_id,table_id,started_at)
     SELECT $1,$2,$3,now() WHERE NOT EXISTS (SELECT 1 FROM selection_timings WHERE guest_session_id = $2 AND ordered_at IS NULL)`,
    [nextSess.rid, nextSess.gsid, nextSess.tid],
  );

  const res = NextResponse.json({ table: { id: Number(row.id), number: row.table_number }, pinRequired });
  setTableCookie(res, createTableToken(nextSess));
  return res;
}
