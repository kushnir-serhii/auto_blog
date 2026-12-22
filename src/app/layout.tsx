import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { ThemeScript } from "@/components/layout/theme-script";
import { cn } from "@/lib/utils";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Auto blog", template: "%s · Auto blog" },
  description: "Research-to-content dashboard",
};

export const viewport: Viewport = {
  viewportFit: "cover",
};

type RootLayoutProps = {
  children: ReactNode;
};

// suppressHydrationWarning: the theme script adds `.dark` to <html> before React hydrates.
const RootLayout = ({ children }: RootLayoutProps) => (
  <html
    lang="en"
    suppressHydrationWarning
    className={cn("h-full antialiased", GeistSans.variable, GeistMono.variable)}
  >
    <head>
      <ThemeScript />
    </head>
    <body className="flex min-h-full flex-col">{children}</body>
  </html>
);

export default RootLayout;
