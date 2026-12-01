"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiRequest, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { DashboardOverview, Organization } from "@/lib/types";

export default function OnboardingPage() {
  const { organization, refreshSession } = useAuth();
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [orgName, setOrgName] = useState(organization?.name || "");
  const [industry, setIndustry] = useState(organization?.industry || "");
  const [tier, setTier] = useState<"strict" | "balanced" | "permissive">(
    organization?.security_tier || "strict"
  );
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<DashboardOverview>("/dashboard/overview")
      .then(setOverview)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (organization) {
      setOrgName(organization.name);
      setIndustry(organization.industry || "");
      setTier(organization.security_tier);
    }
  }, [organization]);

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      await apiRequest<Organization>("/auth/organization", {
        method: "PUT",
        body: JSON.stringify({
          name: orgName,
          industry: industry || null,
          security_tier: tier,
        }),
      });
      await refreshSession();
      setMsg("Organization security posture saved.");
    } catch (error) {
      setErr(error instanceof ApiError ? error.detail : "Failed to update organization.");
    } finally {
      setSaving(false);
    }
  };

  const handleCompleteOnboarding = async () => {
    setSaving(true);
    try {
      await apiRequest<Organization>("/auth/organization", {
        method: "PUT",
        body: JSON.stringify({ onboarding_completed: true }),
      });
      await refreshSession();
      setMsg("Onboarding marked complete.");
    } finally {
      setSaving(false);
    }
  };

  const ob = overview?.onboarding;
  const steps = [
    {
      title: "1. Configure Organization & Security Tier",
      done: Boolean(ob?.organization_configured),
      desc: "Verify organization metadata and baseline zero-trust tier below.",
      href: "/onboarding",
      cta: "Configured",
    },
    {
      title: "2. Register Your First AI Agent",
      done: Boolean(ob?.agent_registered),
      desc: "Issue a verifiable Ed25519 identity and one-time API key in Agent Registry.",
      href: "/agents",
      cta: "Open Agent Registry",
    },
    {
      title: "3. Create Your First Deterministic Security Policy",
      done: Boolean(ob?.policy_created),
      desc: "Define explicit allow, deny, or human-approval boundaries in Policy Studio.",
      href: "/policies",
      cta: "Open Policy Studio",
    },
    {
      title: "4. Connect an Authorized Integration Target",
      done: Boolean(ob?.connector_connected),
      desc: "Bind a sandbox key-value store, config flag scope, or webhook connector.",
      href: "/agents",
      cta: "Configure Connector",
    },
    {
      title: "5. Submit an Action for Intent & Risk Evaluation",
      done: Boolean(ob?.action_evaluated),
      desc: "Inspect how TRUSTMESH classifies intent, scores risk, and enforces policy.",
      href: "/intent",
      cta: "Open Intent Intelligence",
    },
    {
      title: "6. Verify Audit Evidence & Chain Integrity",
      done: (overview?.counts.total_audit_events || 0) > 0,
      desc: "Inspect SHA-256 hash-chained audit logs in the Evidence Vault.",
      href: "/vault",
      cta: "Open Evidence Vault",
    },
  ];

  return (
    <AppShell
      title="First-Run Deployment Guide"
      kicker="Onboarding & Organization Setup"
      actions={
        <Link href="/command" className="tm-btn-secondary">
          Go to Command Center
        </Link>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 tm-panel p-6 space-y-5">
          <div>
            <div className="tm-kicker text-acid mb-1">Organization Configuration</div>
            <h2 className="tm-headline text-xl font-semibold">Tenant Security Profile</h2>
          </div>

          {msg && (
            <div className="p-3 border border-acid/40 bg-acid/10 text-xs text-acid font-mono">
              {msg}
            </div>
          )}
          {err && (
            <div className="p-3 border border-risk-critical/50 bg-risk-critical/10 text-xs text-[#f8928c]">
              {err}
            </div>
          )}

          <form onSubmit={handleSaveOrg} className="space-y-4">
            <div>
              <label className="block tm-kicker mb-1.5" htmlFor="ob-org-name">
                Organization Name
              </label>
              <input
                id="ob-org-name"
                type="text"
                required
                className="tm-input"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
              />
            </div>
            <div>
              <label className="block tm-kicker mb-1.5" htmlFor="ob-industry">
                Industry Sector
              </label>
              <input
                id="ob-industry"
                type="text"
                className="tm-input"
                placeholder="e.g., Cloud Infrastructure, FinTech"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
              />
            </div>
            <div>
              <label className="block tm-kicker mb-1.5" htmlFor="ob-tier">
                Governance Enforcement Tier
              </label>
              <select
                id="ob-tier"
                className="tm-input"
                value={tier}
                onChange={(e) => setTier(e.target.value as "strict" | "balanced" | "permissive")}
              >
                <option value="strict">Strict (Zero-Trust Fail-Closed)</option>
                <option value="balanced">Balanced (Scoped Autonomy + Review)</option>
                <option value="permissive">Permissive (Staging Evaluation)</option>
              </select>
            </div>
            <button type="submit" disabled={saving} className="tm-btn-primary w-full">
              {saving ? "Saving..." : "Save Organization Settings"}
            </button>
          </form>

          {!organization?.onboarding_completed && (
            <div className="pt-4 border-t border-obsidian-border">
              <button
                type="button"
                onClick={handleCompleteOnboarding}
                disabled={saving}
                className="tm-btn-secondary w-full"
              >
                Mark Onboarding Complete
              </button>
            </div>
          )}
        </section>

        <section className="lg:col-span-7 tm-panel p-6 space-y-5">
          <div>
            <div className="tm-kicker">Activation Checklist</div>
            <h2 className="tm-headline text-xl font-semibold">
              Operational Readiness Sequence
            </h2>
          </div>

          <div className="space-y-3">
            {steps.map((s) => (
              <div
                key={s.title}
                className="p-4 bg-[#141612] border border-obsidian-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  {s.done ? (
                    <CheckCircle2 className="w-5 h-5 text-acid shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-5 h-5 text-stone-dim shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="text-sm font-semibold text-stone-warm">{s.title}</div>
                    <p className="text-xs text-stone-muted mt-0.5">{s.desc}</p>
                  </div>
                </div>
                <Link href={s.href} className="tm-btn-secondary shrink-0 text-xs">
                  {s.cta}
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
