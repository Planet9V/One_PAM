import type { Metadata } from "next";
import localFont from "next/font/local";
import { LanguageProvider } from "@/context/LanguageContext";
import { AuthProvider } from "@/context/AuthContext";
import { DemoOpsProvider } from "@/context/DemoOpsContext";
import { QueryProvider } from "@/context/QueryProvider";
import { ThemeProvider } from "@/context/ThemeContext";
import { WorkstationCanvasProvider } from "@/context/WorkstationCanvasContext";
import "./globals.css";

const sansFont = localFont({
  src: "./fonts/inter-latin.woff2",
  weight: "300 700",
  style: "normal",
  variable: "--font-sans",
  display: "swap",
});

const monoFont = localFont({
  src: "./fonts/jetbrains-mono-latin.woff2",
  weight: "400 700",
  style: "normal",
  variable: "--font-mono",
  display: "swap",
});

const charterFont = localFont({
  src: "./fonts/charter/charter_regular.woff2",
  weight: "400",
  style: "normal",
  variable: "--font-charter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Eigenia Airlock — Critical Infrastructure PAM",
  description:
    "Local AI-Security-Monitored Privileged Access Management for Critical Infrastructure",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`dark scroll-smooth ${sansFont.variable} ${monoFont.variable} ${charterFont.variable}`}
      suppressHydrationWarning
    >
      <body className="bg-canvas text-primary font-sans antialiased selection:bg-dutchOrange selection:text-white">
        <QueryProvider>
          <ThemeProvider>
            <WorkstationCanvasProvider>
              <LanguageProvider>
                <AuthProvider>
                  <DemoOpsProvider>{children}</DemoOpsProvider>
                </AuthProvider>
              </LanguageProvider>
            </WorkstationCanvasProvider>
          </ThemeProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
