import type { Metadata } from "next";
import "@/styles/globals.css";
import { AuthProvider } from "@/lib/auth-context";

export const metadata: Metadata = {
  title: "TRUSTMESH — AI Agent Trust, Security & Governance",
  description:
    "Obsidian Industrial Intelligence platform for verifiable agent identity, deterministic policy enforcement, isolated simulation, and tamper-evident audit evidence.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-obsidian-bg text-stone-warm antialiased">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
