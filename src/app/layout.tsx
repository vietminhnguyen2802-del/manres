import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/Providers";
import { Header } from "@/components/Header";
import { ChatWidget } from "@/components/ChatWidget";
import { BottomNav, CartBar, Footer, Shell } from "@/components/Chrome";
import { ProductSheet } from "@/components/ProductDetail";
import { TablePickerSheet } from "@/components/TablePicker";

export const metadata: Metadata = { title: "Lửa Hồng — Hotpot & BBQ", description: "Korean hotpot & BBQ: digital menu, QR table ordering and Mia, your AI dining assistant." };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#171717", viewportFit: "cover" };

export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <Providers>
          <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-black">Skip to content</a>
          <Header />
          <div id="main"><Shell>{children}</Shell></div>
          <Footer />
          <CartBar />
          <BottomNav />
          <ProductSheet />
          <TablePickerSheet />
          <ChatWidget />
        </Providers>
      </body>
    </html>
  );
}
