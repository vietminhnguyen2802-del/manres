import { NextRequest, NextResponse } from "next/server";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const label = slug.replace(/-/g, " ").toUpperCase().slice(0, 24);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="450" viewBox="0 0 600 450">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#3a1a0c"/><stop offset="100%" stop-color="#171717"/></linearGradient></defs>
    <rect width="600" height="450" fill="url(#g)"/>
    <circle cx="300" cy="200" r="85" fill="#E85D26" fill-opacity="0.22" stroke="#F5A623" stroke-opacity="0.4"/>
    <text x="300" y="210" text-anchor="middle" fill="#F5A623" font-family="sans-serif" font-size="22" font-weight="700">${label}</text>
    <text x="300" y="245" text-anchor="middle" fill="#A3A3A3" font-family="sans-serif" font-size="13">Lửa Hồng Hotpot &amp; BBQ</text>
  </svg>`;
  return new NextResponse(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" } });
}
