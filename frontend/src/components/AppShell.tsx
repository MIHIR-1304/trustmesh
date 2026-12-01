"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bot,
  ChevronRight,
  Database,
  FileCheck2,
  FlaskConical,
  Gauge,
  LogOut,
  Menu,
  Radar,
  Scale,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { TrustMeshWordmark } from "./TrustMeshLogo";
import { useAuth } from "@/lib/auth-context";

const NAV_ITEMS = [
  { href: "/command", label: "Command Center", code: "01", icon: Gauge },
  { href: "/agents", label: "Agent Registry", code: "02", icon: Bot },
  { href: "/policies", label: "Policy Studio", code: "03", icon: Scale },
  { href: "/intent", label: "Intent Intelligence", code: "04", icon: Radar },
  { href: "/risk", label: "Risk Observatory", code: "05", icon: Activity },
  { href: "/simulation", label: "Simulation Lab", code: "06", icon: FlaskConical },
  { href: "/execution", label: "Execution Control", code: "07", icon: SlidersHorizontal },
  { href: "/vault", label: "Evidence Vault", code: "08", icon: Database },
];

export function AppShell({
  title,
  kicker,
  children,
  actions,
}: {
  title: string;
  kicker: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, organization, loading, wsConnected, signOut } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-obsidian-bg text-stone-muted font-mono text-xs uppercase tracking-widest">
        Initializing TRUSTMESH Control Plane...
      </div>
    );
  }

  if (!user || !organization) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-obsidian-bg p-6 text-center">
        <div className="tm-panel max-w-md w-full p-8 space-y-5">
          <TrustMeshWordmark />
          <p className="text-sm text-stone-muted">
            Session authentication is required to access the TRUSTMESH operational workspace.
          </p>
          <Link href="/" className="tm-btn-primary w-full">
            Return to Sign In
          </Link>
        </div>
      </div>
    );
  }

  const handleSignOut = async () => {
    await signOut();
    router.push("/");
  };

  return (
    <div className="min-h-screen bg-obsidian-bg tm-industrial-grid flex flex-col lg:flex-row">
      {/* Desktop Left Industrial Rail */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-obsidian-border bg-[#141612]">
        <div className="px-5 py-5 border-b border-obsidian-border">
          <Link href="/command" className="block focus:outline-none">
            <TrustMeshWordmark />
          </Link>
        </div>

        <div className="px-5 py-3 border-b border-obsidian-border bg-[#171914]">
          <div className="tm-kicker text-[10px]">Organization</div>
          <div className="text-sm font-medium text-stone-warm truncate mt-0.5">
            {organization.name}
          </div>
          <div className="flex items-center justify-between mt-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 bg-obsidian-elevated border border-obsidian-border text-stone-muted">
              {organization.security_tier}
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-stone-muted">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  wsConnected ? "bg-acid" : "bg-stone-dim"
                }`}
              />
              {wsConnected ? "LIVE" : "REST"}
            </span>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-1" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 text-sm transition-colors border ${
                  active
                    ? "bg-obsidian-elevated border-obsidian-borderStrong text-acid font-medium"
                    : "border-transparent text-stone-muted hover:text-stone-warm hover:bg-[#1B1D17]"
                }`}
              >
                <span className="font-mono text-[10px] text-stone-dim">{item.code}</span>
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
          <div className="pt-3 mt-3 border-t border-obsidian-border space-y-1">
            <Link
              href="/team"
              className={`flex items-center gap-3 px-3 py-2 text-xs font-mono uppercase tracking-wider border ${
                pathname === "/team"
                  ? "bg-obsidian-elevated border-obsidian-borderStrong text-acid"
                  : "border-transparent text-stone-muted hover:text-stone-warm"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Team &amp; Access
            </Link>
            <Link
              href="/onboarding"
              className={`flex items-center gap-3 px-3 py-2 text-xs font-mono uppercase tracking-wider border ${
                pathname === "/onboarding"
                  ? "bg-obsidian-elevated border-obsidian-borderStrong text-acid"
                  : "border-transparent text-stone-muted hover:text-stone-warm"
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              Setup Guide
            </Link>
            <Link
              href="/brand"
              className={`flex items-center gap-3 px-3 py-2 text-xs font-mono uppercase tracking-wider border ${
                pathname === "/brand"
                  ? "bg-obsidian-elevated border-obsidian-borderStrong text-acid"
                  : "border-transparent text-stone-muted hover:text-stone-warm"
              }`}
            >
              Brand System
            </Link>
          </div>
        </nav>

        <div className="p-4 border-t border-obsidian-border bg-[#131510]">
          <div className="text-xs font-medium text-stone-warm truncate">{user.full_name}</div>
          <div className="font-mono text-[11px] text-stone-muted truncate">{user.email}</div>
          <div className="flex items-center justify-between mt-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-ember">
              {user.role}
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 text-xs font-mono text-stone-muted hover:text-stone-warm"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile & Tablet Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 border-b border-obsidian-border bg-[#141612]/95 backdrop-blur px-4 py-3 flex items-center justify-between">
        <Link href="/command">
          <TrustMeshWordmark compact />
        </Link>
        <div className="flex items-center gap-3">
          <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-1 border border-obsidian-border text-stone-muted">
            {organization.slug}
          </span>
          <button
            type="button"
            aria-label="Toggle Navigation"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="p-2 border border-obsidian-border bg-obsidian-surface text-stone-warm"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/70" onClick={() => setMobileMenuOpen(false)}>
          <div
            className="w-72 max-w-[85vw] h-full bg-[#141612] border-r border-obsidian-border p-4 flex flex-col justify-between overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-obsidian-border">
                <TrustMeshWordmark compact />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 text-stone-muted"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="mt-4 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const active = pathname === item.href;
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2.5 text-sm border ${
                        active
                          ? "bg-obsidian-elevated border-obsidian-borderStrong text-acid"
                          : "border-transparent text-stone-muted"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
                <Link
                  href="/team"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 text-xs font-mono uppercase text-stone-muted"
                >
                  Team &amp; Access
                </Link>
                <Link
                  href="/onboarding"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 text-xs font-mono uppercase text-stone-muted"
                >
                  Setup Guide
                </Link>
                <Link
                  href="/brand"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 text-xs font-mono uppercase text-stone-muted"
                >
                  Brand System
                </Link>
              </nav>
            </div>
            <div className="pt-4 border-t border-obsidian-border">
              <div className="text-xs text-stone-warm">{user.full_name}</div>
              <div className="font-mono text-[11px] text-stone-muted mb-3">{user.email}</div>
              <button type="button" onClick={handleSignOut} className="tm-btn-secondary w-full">
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64 min-w-0">
        <div className="border-b border-obsidian-border bg-[#151712]/80 px-4 sm:px-6 lg:px-8 py-5">
          <div className="flex items-center gap-2 font-mono text-[11px] text-stone-muted mb-2">
            <span>TRUSTMESH</span>
            <ChevronRight className="w-3 h-3" />
            <span className="text-acid uppercase">{kicker}</span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <h1 className="tm-headline text-2xl sm:text-3xl font-bold tracking-tight">
              {title}
            </h1>
            {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
          </div>
        </div>

        <div className="p-4 sm:p-6 lg:p-8 max-w-[1480px]">{children}</div>
      </main>
    </div>
  );
}
