import type { SyntheticEvent } from "react";

// If a photo fails to load, swap to the generated SVG tile for the same product slug.
export function onImgError(e: SyntheticEvent<HTMLImageElement>) {
  const t = e.currentTarget;
  const m = t.src.match(/\/images\/products\/([a-z0-9-]+)\.jpg/);
  if (m && !t.dataset.fb) { t.dataset.fb = "1"; t.src = `/api/img/${m[1]}`; }
}
