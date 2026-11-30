import { z } from "zod";

// Poster menu card settings (saved in settings.key = 'menu_card'); prices and photos always come from the live menu.
export const GROUPS = {
  hotpot: { label: "Lẩu", cats: ["hotpot"] },
  grill: { label: "Nướng", cats: ["bbq-meat", "bbq-seafood"] },
  combo: { label: "Combo & Set", cats: ["combo"] },
  side: { label: "Ăn kèm", cats: ["side"] },
  drinks: { label: "Đồ uống", cats: ["soft-drinks", "juice-tea", "beer"] },
  dessert: { label: "Tráng miệng", cats: ["dessert"] },
} as const;
export type GroupKey = keyof typeof GROUPS;
export const THEMES = ["charcoal", "ember", "light"] as const;

const slug = z.string().regex(/^[a-z0-9-]{1,60}$/);
export const MenuCardSchema = z.object({
  theme: z.enum(THEMES),
  heroSlug: slug,
  title: z.string().trim().min(1).max(24),
  subtitle: z.string().trim().max(32),
  tagline: z.string().trim().max(80),
  footer: z.string().trim().max(80),
  groups: z.array(z.object({ key: z.enum(Object.keys(GROUPS) as [GroupKey, ...GroupKey[]]), label: z.string().trim().min(1).max(24), limit: z.number().int().min(1).max(10) })).min(1).max(4)
    .refine((g) => new Set(g.map((x) => x.key)).size === g.length, "duplicate group"),
  exclude: z.array(slug).max(80),
  circles: z.array(slug).max(3),
  showDesc: z.boolean(),
  showPin: z.boolean(),
}).strict();
export type MenuCardConfig = z.infer<typeof MenuCardSchema>;

export const DEFAULT_MENU_CARD: MenuCardConfig = {
  theme: "charcoal",
  heroSlug: "suon-bo",
  title: "LỬA HỒNG",
  subtitle: "HOTPOT & BBQ",
  tagline: "Lẩu & nướng chuẩn vị Hàn, gọi món ngay tại bàn",
  footer: "Hỏi trợ lý Mia · Thay vỉ nướng một chạm",
  groups: [
    { key: "hotpot", label: "Lẩu", limit: 6 },
    { key: "grill", label: "Nướng", limit: 8 },
    { key: "combo", label: "Combo & Set", limit: 5 },
    { key: "side", label: "Ăn kèm", limit: 5 },
  ],
  exclude: [],
  circles: ["lau-kim-chi", "ba-chi-bo-my", "tom-nuong"],
  showDesc: true,
  showPin: true,
};

// Merge a stored value with defaults so older/partial rows still render.
export function normalizeMenuCard(v: unknown): MenuCardConfig {
  const r = MenuCardSchema.safeParse({ ...DEFAULT_MENU_CARD, ...(typeof v === "object" && v ? v : {}) });
  return r.success ? r.data : DEFAULT_MENU_CARD;
}
