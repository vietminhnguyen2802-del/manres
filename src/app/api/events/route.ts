import { NextRequest } from "next/server";
import { getAuthUser, getTableSession, isStaffOrAbove } from "@/lib/server/auth";
import { subscribeEvents } from "@/lib/server/events";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  const ts = getTableSession(req);
  const staff = isStaffOrAbove(user?.role);

  const stream = new ReadableStream({
    start(controller) {
      const enc = new TextEncoder();
      const send = (evt: string, data: unknown) => {
        try {
          controller.enqueue(enc.encode(`event: ${evt}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          // ignore closed stream
        }
      };
      send("ping", { ok: true });
      const unsub = subscribeEvents((evt, data, meta) => {
        if (staff) {
          if (!user?.restaurant_id || meta.restaurantId === user.restaurant_id || user.role === "super_admin") {
            send(evt, data);
          }
        } else if (ts.tid && meta.tableId === ts.tid) {
          send(evt, data);
        }
      });
      const iv = setInterval(() => send("ping", { t: Date.now() }), 20000);
      req.signal.addEventListener("abort", () => {
        clearInterval(iv);
        unsub();
        try { controller.close(); } catch {}
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
