import fs from "node:fs";
import path from "node:path";

// Photo attributions, rendered at build time from docs/IMAGE_CREDITS.md (CC BY photos must be credited on the site).
export const dynamic = "force-static";
export const metadata = { title: "Nguồn ảnh · Image credits" };

type Row = { item: string; url: string; site: string; by: string; licence: string; note: string };

function load(): Row[] {
  let md = "";
  try { md = fs.readFileSync(path.join(process.cwd(), "docs", "IMAGE_CREDITS.md"), "utf8"); } catch { return []; }
  return md.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| Item") && !l.startsWith("|---")).map((l) => {
    const [item, , source, by, match] = l.split("|").slice(1, -1).map((c) => c.trim());
    const url = source.match(/https?:\/\/\S+/)?.[0] ?? "";
    const site = url.includes("wikimedia") ? "Wikimedia Commons" : url.includes("pexels") ? "Pexels" : url.includes("unsplash") ? "Unsplash" : "";
    const lic = match.match(/CC0[^·*—]*|CC BY[^·*—]*|Public domain/i)?.[0]?.trim() ?? (site === "Pexels" ? "Pexels License" : "");
    return { item, url, site, by: by === "see page" ? "" : by, licence: lic, note: /approximate/i.test(match) ? "ảnh minh hoạ gần đúng" : "" };
  }).filter((r) => r.url);
}

export default function Credits() {
  const rows = load();
  return (
    <div className="container-x space-y-6 py-10">
      <div><p className="eyebrow">Lửa Hồng</p><h1 className="h-display mt-1 text-4xl">Nguồn ảnh · Image credits</h1>
        <p className="mt-3 max-w-2xl text-sm text-muted">Ảnh món ăn là ảnh minh hoạ từ kho ảnh miễn phí, đã được cắt, đổi kích thước và chỉnh màu. Ảnh giấy phép CC BY được ghi tác giả và giấy phép theo yêu cầu. Food photos are stock illustrations (resized, cropped, colour-graded); CC BY photos are attributed as required.</p></div>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wider text-muted"><tr><th className="p-3">Ảnh / Photo</th><th className="p-3">Tác giả / Author</th><th className="p-3">Giấy phép / Licence</th><th className="p-3">Nguồn / Source</th></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.item}><td className="p-3 font-medium">{r.item}{r.note && <span className="ml-2 text-xs text-muted">({r.note})</span>}</td><td className="p-3">{r.by || "—"}</td><td className="p-3">{r.licence || "—"}</td>
                <td className="p-3"><a className="text-secondary underline-offset-4 hover:underline" href={r.url} target="_blank" rel="noreferrer">{r.site || "link"}</a></td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
