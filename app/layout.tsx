import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Nav, TabBar } from "@/components/nav";
import "./globals.css";
import { KnowledgeProvider } from "@/components/knowledge-context";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "LeetAnki", template: "%s · LeetAnki" },
  description: "NeetCode 150 spaced-repetition tracker",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <KnowledgeProvider>
        <Nav gateOn={Boolean(process.env.APP_PASSCODE)} />
        <main className="w-full flex-1 px-4 pt-6 pb-24 md:px-6 md:py-8">
          {children}
        </main>
        <TabBar />
        </KnowledgeProvider>
      </body>
    </html>
  );
}
