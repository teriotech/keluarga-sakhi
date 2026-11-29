import type { Viewport } from "next";
import type { ReactNode } from "react";

// viewport-fit=cover mengaktifkan env(safe-area-inset-*) yang sudah dipakai header shell,
// navigasi bawah, dan bottom-sheet Dream List pada layar dengan notch/home indicator.
// interactive-widget=resizes-content menyusutkan layout saat keyboard smartphone terbuka
// sehingga form pada bottom-sheet tidak tertutup keyboard (Chrome/Android; diabaikan yang lain).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function DreamBagLayout({ children }: { children: ReactNode }) {
  return children;
}
