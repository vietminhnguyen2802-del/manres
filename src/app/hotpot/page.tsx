"use client";
import { MenuView } from "@/components/MenuView";
import { useApp } from "@/components/Providers";
export default function Page() { const { t } = useApp(); return <MenuView group="hotpot" title={t("nav.hotpot")} />; }
