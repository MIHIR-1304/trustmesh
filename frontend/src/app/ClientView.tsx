"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, LockKeyhole, ShieldAlert } from "lucide-react";
import { TrustMeshMark, TrustMeshWordmark } from "@/components/TrustMeshLogo";
import { apiRequest, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { AuthSession } from "@/lib/types";

export default function HomePage() {
  const router = useRouter();
  const { user, organization, loading, setSessionData } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [industry, setIndustry] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "login") {
        const res = await apiRequest<AuthSession>("/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        setSessionData(res);
        router.push("/command");
      } else {
        const res = await apiRequest<AuthSession>("/auth/register", {
          method: "POST",
          body: JSON.stringify({
            email,
            password,
            full_name: fullName,
            organization_name: organizationName,
            industry: industry || null,
          }),
        });
        setSessionData(res);
        router.push("/onboarding");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Authentication request failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-obsidian-bg tm-industrial-grid flex flex-col">
      <header className="border-b border-obsidian-border px-6 lg:px-12 py-4 flex items-center justify-between">
        <TrustMeshWordmark />
        <div className="flex items-center gap-4">
          <Link
            href="/brand"
            className="font-mono text-xs uppercase tracking-widest text-stone-muted hover:text-acid transition-colors"
          >
            Brand System
          </Link>
          {user && (
            <Link href="/command" className="tm-btn-primary">
              Open Console
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </header>

      <main className="flex-1 px-6 lg:px-12 py-10 lg:py-16 max-w-[1380px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Asymmetric Editorial Left Column */}
        <section className="lg:col-span-7 space-y-8">
          <div className="inline-flex items-center gap-2.5 px-3 py-1.5 border border-obsidian-border bg-obsidian-surface font-mono text-[11px] uppercase tracking-[0.16em] text-acid">
            <span className="h-2 w-2 bg-acid inline-block" />
            Obsidian Industrial Governance Infrastructure
          </div>

          <div className="space-y-4">
            <h1 className="tm-headline text-4xl sm:text-5xl lg:text-6xl font-bold leading-[1.03]">
              Autonomy without{" "}
              <span className="text-acid">accountability</span> is an incident
              waiting to execute.
            </h1>
            <p className="text-base sm:text-lg text-stone-muted max-w-2xl leading-relaxed">
              TRUSTMESH verifies cryptographic agent identity, inspects every action
              intent, evaluates deterministic security policies, isolates risky
              simulations, gates sensitive execution behind human approval, and
              records tamper-evident cryptographic audit chains.
            </p>
          </div>

          <div className="tm-panel p-5 border-l-2 border-l-ember">
            <div className="tm-kicker text-ember mb-1.5">Core Doctrine</div>
            <p className="font-mono text-sm text-stone-warm">
              NEVER TRUST AN ACTION JUST BECAUSE AN AUTHENTICATED AGENT REQUESTED IT.
            </p>
          </div>

          {/* Architectural Topology Schematic (explicitly labeled as blueprint, not telemetry) */}
          <div className="tm-panel p-6 space-y-4">
            <div className="flex items-center justify-between">
              <span className="tm-kicker">Architecture Flow // Zero-Trust Action Pipeline</span>
              <span className="font-mono text-[10px] text-stone-dim uppercase">
                Deterministic Gate
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
              {[
                { step: "01", title: "Ed25519 Identity", desc: "Agent credential + lifecycle check" },
                { step: "02", title: "Intent + Risk", desc: "Signal scan & traceable score" },
                { step: "03", title: "Policy Authority", desc: "ABAC/RBAC priority rules" },
                { step: "04", title: "Vault & Rollback", desc: "SHA-256 chain + state restore" },
              ].map((node) => (
                <div
                  key={node.step}
                  className="p-3.5 bg-[#141612] border border-obsidian-border space-y-1.5"
                >
                  <div className="text-[10px] text-acid">{node.step}</div>
                  <div className="text-stone-warm font-semibold">{node.title}</div>
                  <div className="text-[11px] text-stone-muted leading-snug">{node.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Right Operational Access Card */}
        <section className="lg:col-span-5">
          {!loading && user && organization ? (
            <div className="tm-panel-elevated p-7 space-y-6">
              <div className="flex items-center gap-3">
                <TrustMeshMark size={36} />
                <div>
                  <div className="tm-kicker">Active Operator Session</div>
                  <div className="text-lg font-semibold text-stone-warm">
                    {organization.name}
                  </div>
                </div>
              </div>
              <div className="p-4 bg-[#141612] border border-obsidian-border font-mono text-xs space-y-1">
                <div>
                  <span className="text-stone-muted">Operator: </span>
                  <span className="text-stone-warm">{user.email}</span>
                </div>
                <div>
                  <span className="text-stone-muted">Role: </span>
                  <span className="text-acid uppercase">{user.role}</span>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <Link href="/command" className="tm-btn-primary flex-1">
                  Enter Command Center
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link href="/onboarding" className="tm-btn-secondary">
                  Setup Guide
                </Link>
              </div>
            </div>
          ) : (
            <div className="tm-panel-elevated p-6 sm:p-8 space-y-6">
              <div className="flex border-b border-obsidian-border">
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                  }}
                  className={`flex-1 pb-3 font-mono text-xs uppercase tracking-widest border-b-2 transition-colors ${
                    mode === "login"
                      ? "border-acid text-acid font-semibold"
                      : "border-transparent text-stone-muted hover:text-stone-warm"
                  }`}
                >
                  Operator Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("register");
                    setError(null);
                  }}
                  className={`flex-1 pb-3 font-mono text-xs uppercase tracking-widest border-b-2 transition-colors ${
                    mode === "register"
                      ? "border-acid text-acid font-semibold"
                      : "border-transparent text-stone-muted hover:text-stone-warm"
                  }`}
                >
                  Create Organization
                </button>
              </div>

              {error && (
                <div className="p-3 border border-risk-critical/50 bg-risk-critical/10 text-xs text-[#f8928c] flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === "register" && (
                  <>
                    <div>
                      <label className="block tm-kicker mb-1.5" htmlFor="full-name">
                        Full Name
                      </label>
                      <input
                        id="full-name"
                        type="text"
                        required
                        className="tm-input"
                        placeholder="Ada Lovelace"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="block tm-kicker mb-1.5" htmlFor="org-name">
                        Organization Name
                      </label>
                      <input
                        id="org-name"
                        type="text"
                        required
                        className="tm-input"
                        placeholder="Meridian Systems"
                        value={organizationName}
                        onChange={(e) => setOrganizationName(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="block tm-kicker mb-1.5" htmlFor="industry">
                        Industry (Optional)
                      </label>
                      <input
                        id="industry"
                        type="text"
                        className="tm-input"
                        placeholder="Financial Infrastructure"
                        value={industry}
                        onChange={(e) => setIndustry(e.target.value)}
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block tm-kicker mb-1.5" htmlFor="email">
                    Work Email
                  </label>
                  <input
                    id="email"
                    type="email"
                    required
                    className="tm-input"
                    placeholder="security@organization.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <div>
                  <label className="block tm-kicker mb-1.5" htmlFor="password">
                    Password {mode === "register" && "(min 10 chars)"}
                  </label>
                  <input
                    id="password"
                    type="password"
                    required
                    minLength={mode === "register" ? 10 : 1}
                    className="tm-input"
                    placeholder="••••••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="tm-btn-primary w-full mt-2"
                >
                  <LockKeyhole className="w-4 h-4" />
                  {submitting
                    ? "Authenticating..."
                    : mode === "login"
                    ? "Sign In to Control Plane"
                    : "Initialize Organization"}
                </button>
              </form>

              <p className="text-[11px] font-mono text-stone-muted leading-relaxed border-t border-obsidian-border pt-4">
                New workspaces start completely clean with zero synthetic agents,
                policies, or telemetry. Follow the guided setup after creating your
                organization.
              </p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
