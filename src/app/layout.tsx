import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

/**
 * Figtree for English, Anek Devanagari for names typed in Hindi. Each file says which letters it has, so the large
 * Hindi one is only fetched when there is something to show with it. The rupee sign is in Figtree's second file.
 * No stand-in font: it would take the rupee sign and the Hindi letters before their own file is asked.
 */
const figtree = localFont({
  variable: "--font-figtree", src: "../fonts/Figtree-latin.woff2", weight: "400 700", adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
});
const figtreeMore = localFont({
  variable: "--font-figtree-ext", src: "../fonts/Figtree-latin-ext.woff2", weight: "400 700", adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF" }],
});
const anek = localFont({
  variable: "--font-anek", src: "../fonts/AnekDevanagari-devanagari.woff2", weight: "400 700", adjustFontFallback: false, preload: false,
  declarations: [{ prop: "unicode-range", value: "U+0900-097F, U+1CD0-1CF4, U+1CF7-1CF9, U+200C-200D, U+20A8, U+20B9, U+20F0, U+25CC, U+A830-A839, U+A8E0-A8FF, U+11B00-11B0A" }],
});

export const metadata: Metadata = { title: { default: "Shop", template: "%s" }, robots: { index: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#10291F" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${figtree.variable} ${figtreeMore.variable} ${anek.variable}`}>
      <body>{children}</body>
    </html>
  );
}
