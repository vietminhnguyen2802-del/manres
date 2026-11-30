import { ProductDetail } from "@/components/ProductDetail";

// Static export: pre-render the seeded product ids; newer items use /product?id=… (the server also maps /product/<n> there).
export const dynamicParams = false;
export function generateStaticParams() {
  return Array.from({ length: 100 }, (_, i) => ({ id: String(i + 1) }));
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProductDetail id={Number(id)} />;
}
