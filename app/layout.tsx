import { digestPath } from "@/lib/digest-path";
import type { Metadata } from "next";
import "./globals.css";
import "./journal-improvements.css";
import "./food-search.css";
import "./modal-improvements.css";

export const metadata: Metadata = {
  title: "Digest — your food & gut journal",
  description: "A private place to connect your meals, enzymes, symptoms, and wellbeing.",
  manifest: digestPath("/manifest.webmanifest"),
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Digest" },
  icons: {
    icon: digestPath("/favicon.svg"),
    shortcut: digestPath("/favicon.svg"),
    apple: digestPath("/icon-192.png"),
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
