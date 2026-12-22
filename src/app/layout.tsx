import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Auto blog",
  description: "Research-to-content dashboard",
};

type RootLayoutProps = {
  children: ReactNode;
};

const RootLayout = ({ children }: RootLayoutProps) => (
  <html lang="en" className="h-full antialiased">
    <body className="flex min-h-full flex-col">{children}</body>
  </html>
);

export default RootLayout;
