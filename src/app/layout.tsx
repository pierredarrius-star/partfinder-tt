import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Semi_Condensed, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import TabBar from "@/components/TabBar";

// Barlow comes from road signs and licence plates: plain, sturdy, very readable.
const barlow = Barlow({
  variable: "--font-barlow",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const barlowCondensed = Barlow_Semi_Condensed({
  variable: "--font-barlow-condensed",
  subsets: ["latin"],
  weight: ["600", "700"],
});

// Only for VINs, frame numbers and part numbers.
const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["500", "600"],
});

export const viewport: Viewport = {
  themeColor: "#F2F1EE", // ground
  width: "device-width",
  initialScale: 1,
  // Zoom stays allowed so people can enlarge part numbers. Inputs are 16px+,
  // so phones don't auto-zoom when typing.
};

export const metadata: Metadata = {
  title: "PartFinder - T&T Auto Parts Local Search",
  description: "Find auto parts from suppliers across Trinidad and Tobago in seconds.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon-192.png",
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "PartFinder",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full bg-ground antialiased">
      <body
        className={`${barlow.variable} ${barlowCondensed.variable} ${jetbrains.variable} font-sans text-ink h-full overflow-hidden flex flex-col`}
      >
        <div className="flex-1 overflow-y-auto pb-safe">
          <main className="mx-auto max-w-md w-full min-h-full bg-ground relative pb-24">
            {children}
          </main>
        </div>
        <TabBar />
      </body>
    </html>
  );
}
