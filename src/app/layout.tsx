import type { Metadata, Viewport } from "next";
import { Libre_Franklin, Newsreader, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import TabBar from "@/components/TabBar";

// Libre Franklin: the plain, sturdy sans of newspaper pages. Body and controls.
const franklin = Libre_Franklin({
  variable: "--font-franklin",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

// Newsreader: a newspaper serif for headlines and big figures.
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  weight: ["500", "600"],
});

// Only for VINs, frame numbers and part numbers.
const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["500"],
});

export const viewport: Viewport = {
  themeColor: "#18160F", // masthead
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
        className={`${franklin.variable} ${newsreader.variable} ${jetbrains.variable} font-sans text-ink h-full overflow-hidden flex flex-col`}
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
