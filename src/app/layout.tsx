import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

/** Hind has both Latin and Devanagari letters, so names typed in Hindi match the rest. */
const hind = localFont({
  variable: "--font-hind",
  src: [
    { path: "../fonts/Hind-Regular.woff2", weight: "400" },
    { path: "../fonts/Hind-Medium.woff2", weight: "500" },
    { path: "../fonts/Hind-SemiBold.woff2", weight: "600" },
  ],
});

export const metadata: Metadata = { title: { default: "Shop", template: "%s" }, robots: { index: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1F44C7" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={hind.variable}>
      <body>{children}</body>
    </html>
  );
}
