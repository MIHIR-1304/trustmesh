"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, RefreshCw, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  PolicyTrendBars,
  PostureGauge,
  RiskDistributionBars,
} from "@/components/Charts";
import { apiRequest, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { DashboardOverview } from "@/lib/types";

export default function CommandCenterPage() {
  const { lastLiveEvent } = useAuth();
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      setError(null);
      const res = await apiRequest<DashboardOverview>("/dashboard/overview");
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to load Command Center telemetry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (lastLiveEvent) {
      loadOverview();
    }
  }, [lastLiveEvent, loadOverview]);

  return (
    <AppShell
      title="Command Center"
      kicker="01 // Operational Posture"
      actions={
        <>
          <button type="button" onClick={loadOverview} className="tm-btn-secondary">
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <Link href="/intent" className="tm-btn-primary">
            Evaluate Action
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </>
      }
    >
      {error && (
        <div className="mb-6 p-4 border border-risk-critical/50 bg-risk-critical/10 text-sm text-[#f8928c] flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="tm-panel p-12 text-center font-mono text-xs uppercase tracking-widest text-stone-muted">
          Querying Operational Database...
        </div>
      ) : data ? (
        <div className="space-y-6">
          {/* Honest Empty State Guide when new organization has no agents or policies */}
          {!data.has_data && (
            <div className="tm-panel-elevated p-6 border-l-2 border-l-acid flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-1.5">
                <div className="tm-kicker text-acid">Clean Tenant State — No Integrations Yet</div>
                <h2 className="tm-headline text-xl font-semibold">
                  No agents, policies, or security events recorded yet.
                </h2>
                <p className="text-sm text-stone-muted max-w-2xl">
                  TRUSTMESH never fabricates telemetry. Register your first AI agent and configure a
                  deterministic security policy to begin monitoring real authorization decisions.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 shrink-0">
                <Link href="/agents" className="tm-btn-primary">
                  Register First Agent
                </Link>
                <Link href="/onboarding" className="tm-btn-secondary">
                  Setup Checklist
                </Link>
              </div>
            </div>
          )}

          {/* Asymmetric Top Row: Posture Gauge (4 cols) + Telemetry Matrix (8 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 tm-panel p-6 flex items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="tm-kicker">Security Posture</div>
                <div className="tm-headline text-lg font-semibold">
                  {data.posture_score === null ? "Awaiting Baseline" : "Live Trust Index"}
                </div>
                <p className="text-xs text-stone-muted leading-relaxed">
                  {data.posture_score === null
                    ? "Requires at least 1 registered agent and 1 policy."
                    : "Computed from agent trust scores, enabled policies, and critical alerts."}
                </p>
              </div>
              <PostureGauge score={data.posture_score} />
            </div>

            <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-4">
              {[
                {
                  label: "Registered Agents",
                  value: data.counts.registered_agents,
                  sub: `${data.counts.active_agents} active · ${data.counts.quarantined_agents} quarantined`,
                  accent: "text-stone-warm",
                },
                {
                  label: "Operator Sessions",
                  value: data.counts.active_operator_sessions,
                  sub: "Active authenticated sessions",
                  accent: "text-acid",
                },
                {
                  label: "Pending Approvals",
                  value: data.counts.pending_approvals,
                  sub: "Awaiting human review",
                  accent: data.counts.pending_approvals > 0 ? "text-ember" : "text-stone-warm",
                },
                {
                  label: "Critical Events",
                  value: data.counts.critical_events,
                  sub: "Audit & risk critical flags",
                  accent: data.counts.critical_events > 0 ? "text-risk-critical" : "text-stone-warm",
                },
                {
                  label: "Active Policies",
                  value: data.counts.enabled_policies,
                  sub: `of ${data.counts.configured_policies} configured`,
                  accent: "text-stone-warm",
                },
                {
                  label: "Actions Evaluated",
                  value: data.counts.total_actions_evaluated,
                  sub: `${data.counts.configured_connectors} connectors bound`,
                  accent: "text-stone-warm",
                },
              ].map((stat) => (
                <div key={stat.label} className="tm-panel p-4 flex flex-col justify-between">
                  <div className="tm-kicker text-[10px]">{stat.label}</div>
                  <div className={`font-mono text-3xl font-bold mt-2 ${stat.accent}`}>
                    {stat.value}
                  </div>
                  <div className="font-mono text-[11px] text-stone-muted mt-1">{stat.sub}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Middle Asymmetric Split: Risk Distribution (4 cols) + Policy Violation Trends (8 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 tm-panel p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="tm-kicker">Risk Distribution</div>
                <Link href="/risk" className="font-mono text-[11px] text-acid hover:underline">
                  Observatory →
                </Link>
              </div>
              <RiskDistributionBars distribution={data.risk_distribution} />
            </div>

            <div className="lg:col-span-8 tm-panel p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="tm-kicker">Authorization &amp; Policy Violation Trends</div>
                  <div className="text-xs text-stone-muted mt-0.5">
                    Daily breakdown: Allow (Lime), Approval Required (Amber), Denied (Red)
                  </div>
                </div>
                <div className="flex items-center gap-4 font-mono text-[11px]">
                  <span className="text-acid">Allow: {data.decision_breakdown.allow}</span>
                  <span className="text-risk-warning">
                    Review: {data.decision_breakdown.require_approval}
                  </span>
                  <span className="text-risk-critical">Deny: {data.decision_breakdown.deny}</span>
                </div>
              </div>
              <PolicyTrendBars series={data.policy_violation_trends} />
            </div>
          </div>

          {/* Bottom Split: Recent Authorization Decisions (7 cols) + Agent Activity Timeline (5 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 tm-panel p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="tm-kicker">Recent Authorization Decisions</div>
                <Link href="/intent" className="font-mono text-[11px] text-acid hover:underline">
                  Inspect All →
                </Link>
              </div>
              {data.recent_decisions.length === 0 ? (
                <div className="p-8 border border-dashed border-obsidian-border text-center text-xs font-mono text-stone-muted">
                  No authorization decisions recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-obsidian-border font-mono text-[10px] uppercase text-stone-muted">
                      <tr>
                        <th className="py-2 pr-3">Agent</th>
                        <th className="py-2 pr-3">Action / Resource</th>
                        <th className="py-2 pr-3">Risk</th>
                        <th className="py-2">Decision</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-obsidian-border">
                      {data.recent_decisions.map((d) => (
                        <tr key={d.id}>
                          <td className="py-2.5 pr-3 font-medium text-stone-warm">
                            {d.agent_name}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[11px] text-stone-muted">
                            <span className="text-stone-warm">{d.action_type}</span> → {d.resource}
                          </td>
                          <td className="py-2.5 pr-3 font-mono">
                            {d.risk_score !== null ? `${d.risk_score}` : "—"}
                          </td>
                          <td className="py-2.5">
                            <span
                              className={`font-mono text-[10px] uppercase px-2 py-0.5 border ${
                                d.decision === "allow"
                                  ? "border-acid/40 text-acid bg-acid/10"
                                  : d.decision === "require_approval"
                                  ? "border-risk-warning/40 text-risk-warning bg-risk-warning/10"
                                  : "border-risk-critical/40 text-risk-critical bg-risk-critical/10"
                              }`}
                            >
                              {d.decision}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 tm-panel p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="tm-kicker">Agent Activity Timeline</div>
                <Link href="/vault" className="font-mono text-[11px] text-acid hover:underline">
                  Evidence Vault →
                </Link>
              </div>
              {data.activity_timeline.length === 0 ? (
                <div className="p-8 border border-dashed border-obsidian-border text-center text-xs font-mono text-stone-muted">
                  No agent activity recorded yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {data.activity_timeline.map((item) => (
                    <div
                      key={item.id}
                      className="pl-3 border-l-2 border-obsidian-borderStrong flex items-start justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-medium text-stone-warm">
                          {item.agent_name}{" "}
                          <span className="font-mono text-stone-muted">({item.action_type})</span>
                        </div>
                        <div className="font-mono text-[10px] text-stone-muted mt-0.5">
                          {item.category} · via {item.submitted_via}
                        </div>
                      </div>
                      <span className="font-mono text-[10px] text-stone-dim shrink-0">
                        {new Date(item.created_at).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
