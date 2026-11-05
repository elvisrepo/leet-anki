import type { Metadata } from "next";
import { Suspense } from 'react';
import { SearchResultFocus } from '@/components/search-result-focus';
import { BrowserSelectionSave } from '@/components/browser-selection-save';
import { SendToStudy } from '@/components/study/send-to-study';
import localFont from "next/font/local";
import { FocusProvider, FocusControl } from '@/components/focus/context';
import { Nav, TabBar } from "@/components/nav";
import "./globals.css";
import { KnowledgeProvider } from "@/components/knowledge-context";

const geistSans = localFont({
  src: "./fonts/Geist.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
  display: "swap",
});

const geistMono = localFont({
  src: "./fonts/GeistMono.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
  adjustFontFallback: false,
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "monospace"],
});

export const metadata: Metadata = {
  title: { default: "LeetAnki", template: "%s · LeetAnki" },
  description: "Practice coding and system design, study materials, connect notes, and review what you learn.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <KnowledgeProvider>
        <FocusProvider>
        <Nav gateOn={Boolean(process.env.APP_PASSCODE)} />
        <FocusControl />
        <Suspense fallback={null}><SearchResultFocus /></Suspense>
        <SendToStudy />
        <BrowserSelectionSave />
        <main data-app-main className="w-full flex-1 px-4 pt-6 pb-24 md:px-6 md:py-8">
          {children}
        </main>
        <TabBar />
        </FocusProvider>
        </KnowledgeProvider>
      </body>
    </html>
  );
}
