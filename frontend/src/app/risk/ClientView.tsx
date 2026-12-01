"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Activity, RefreshCw, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RiskDistributionBars, RiskTrendChart } from "@/components/Charts";
import { apiRequest, ApiError } from "@/lib/api";
import type { RiskAssessment } from "@/lib/types";

interface RiskSummary {
  total_assessments: number;
  average_risk_score: number;
  severity_distribution: { low: number; medium: number; high: number; critical: number };
  suspicious_patterns: Array<{ signal: string; count: number }>;
  agent_profiles: Array<{
    agent_id: string;
    name: string;
    status: string;
    environment: string;
    trust_score: number;
    evaluations_count: number;
    avg_risk_score: number;
    peak_risk_score: number;
  }>;
  trend: Array<{ id: string; score: number; severity: string; created_at: string }>;
  agents_map: Record<string, string>;
}

export default function RiskObservatoryPage() {
  const [summary, setSummary] = useState<RiskSummary | null>(null);
  const [assessments, setAssessments] = useState<RiskAssessment[]>([]);
  const [severityFilter, setSeverityFilter] = useState("");
  const [selected, setSelected] = useState<RiskAssessment | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const qs = new URLSearchParams();
      if (severityFilter) qs.set("severity", severityFilter);
      const [sum, list] = await Promise.all([
        apiRequest<RiskSummary>("/risk/summary"),
        apiRequest<RiskAssessment[]>(`/risk/assessments?${qs.toString()}`),
      ]);
      setSummary(sum);
      setAssessments(list);
      if (list.length > 0 && (!selected || !list.some((x) => x.id === selected.id))) {
        setSelected(list[0]);
      } else if (list.length === 0) {
        setSelected(null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to load risk telemetry.");
    }
  }, [severityFilter, selected]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <AppShell
      title="Risk Observatory"
      kicker="05 // Traceable Risk Intelligence"
      actions={
        <button type="button" onClick={loadData} className="tm-btn-secondary">
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      }
    >
      {error && (
        <div className="mb-4 p-3 border border-risk-critical/50 bg-risk-critical/10 text-xs text-[#f8928c] flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {summary && (
        <div className="space-y-6">
          {/* Top Metrics + Trend Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 tm-panel p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="tm-kicker">Mean Risk Index</div>
                  <div className="font-mono text-4xl font-bold text-ember mt-1">
                    {summary.total_assessments > 0 ? summary.average_risk_score : "—"}
                  </div>
                </div>
                <Activity className="w-6 h-6 text-ember" />
              </div>
              <RiskDistributionBars distribution={summary.severity_distribution} />
            </div>

            <div className="lg:col-span-8 tm-panel p-6 space-y-3">
              <div className="flex items-center justify-between">
                <div className="tm-kicker">Historical Risk Score Trajectory</div>
                <span className="font-mono text-[11px] text-stone-muted">
                  {summary.total_assessments} total assessments
                </span>
              </div>
              <RiskTrendChart points={summary.trend} />
            </div>
          </div>

          {/* Agent Risk Profiles & Suspicious Patterns */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 tm-panel p-6 space-y-4">
              <div className="tm-kicker">Agent Risk Profiles</div>
              {summary.agent_profiles.length === 0 ? (
                <div className="p-6 border border-dashed border-obsidian-border text-xs font-mono text-stone-muted">
                  No agents registered yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-obsidian-border font-mono text-[10px] uppercase text-stone-muted">
                      <tr>
                        <th className="py-2 pr-3">Agent</th>
                        <th className="py-2 pr-3">Env / Status</th>
                        <th className="py-2 pr-3">Trust</th>
                        <th className="py-2 pr-3">Evaluations</th>
                        <th className="py-2 pr-3">Avg Risk</th>
                        <th className="py-2">Peak Risk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-obsidian-border font-mono">
                      {summary.agent_profiles.map((p) => (
                        <tr key={p.agent_id}>
                          <td className="py-2.5 pr-3 font-sans font-medium text-stone-warm">
                            {p.name}
                          </td>
                          <td className="py-2.5 pr-3 text-stone-muted">
                            {p.environment} · {p.status}
                          </td>
                          <td className="py-2.5 pr-3 text-acid">{p.trust_score.toFixed(0)}</td>
                          <td className="py-2.5 pr-3">{p.evaluations_count}</td>
                          <td className="py-2.5 pr-3">{p.avg_risk_score}</td>
                          <td className="py-2.5 text-ember">{p.peak_risk_score}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="lg:col-span-4 tm-panel p-6 space-y-4">
              <div className="tm-kicker">Suspicious Behaviour Patterns</div>
              {summary.suspicious_patterns.length === 0 ? (
                <div className="p-6 border border-dashed border-obsidian-border text-xs font-mono text-stone-muted">
                  No suspicious instruction or exfiltration signals detected.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {summary.suspicious_patterns.map((pat) => (
                    <div
                      key={pat.signal}
                      className="p-3 bg-[#141612] border border-obsidian-border flex items-center justify-between text-xs font-mono"
                    >
                      <span className="text-[#f8928c]">{pat.signal}</span>
                      <span className="text-stone-warm font-bold">{pat.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Explainable Factor Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 tm-panel p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="tm-kicker">Assessments</div>
                <select
                  className="tm-input text-xs w-36"
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value)}
                >
                  <option value="">All Severities</option>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              {assessments.length === 0 ? (
                <div className="p-6 border border-dashed border-obsidian-border text-xs font-mono text-stone-muted">
                  No risk assessments match the current filter.
                </div>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {assessments.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setSelected(a)}
                      className={`w-full text-left p-3 border transition-colors ${
                        selected?.id === a.id
                          ? "bg-obsidian-elevated border-acid"
                          : "bg-[#141612] border-obsidian-border hover:bg-[#1C1E18]"
                      }`}
                    >
                      <div className="flex justify-between font-mono text-xs">
                        <span className="text-stone-warm">
                          {summary.agents_map[a.agent_id] || a.agent_id}
                        </span>
                        <span className="text-ember font-bold">
                          {a.score} ({a.severity.toUpperCase()})
                        </span>
                      </div>
                      <div className="text-[11px] text-stone-muted truncate mt-1">
                        {a.explanation}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-7 tm-panel p-6 space-y-4">
              <div className="tm-kicker">Traceable Risk Factor Breakdown</div>
              {!selected ? (
                <div className="text-xs font-mono text-stone-muted">
                  Select an assessment to inspect rule-linked evidence factors.
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-obsidian-border pb-3">
                    <div>
                      <div className="text-sm font-semibold text-stone-warm">
                        {summary.agents_map[selected.agent_id] || "Agent"}
                      </div>
                      <div className="text-xs text-stone-muted mt-0.5">
                        {selected.explanation}
                      </div>
                    </div>
                    <div className="font-mono text-2xl font-bold text-ember">
                      {selected.score}
                    </div>
                  </div>
                  <div className="space-y-2">
                    {selected.factors_json.map((f, idx) => (
                      <div
                        key={idx}
                        className="p-3 bg-[#141612] border border-obsidian-border space-y-1"
                      >
                        <div className="flex items-center justify-between font-mono text-xs">
                          <span className="text-acid">{f.rule_id}</span>
                          <span className="text-stone-warm">+{f.weight} pts</span>
                        </div>
                        <div className="text-xs text-stone-muted">{f.evidence}</div>
                      </div>
                    ))}
                  </div>
                  {selected.correlations_json.length > 0 && (
                    <div className="pt-2 border-t border-obsidian-border">
                      <div className="tm-kicker text-[10px] mb-1.5">Security Event Correlations</div>
                      <div className="flex flex-wrap gap-2">
                        {selected.correlations_json.map((c) => (
                          <span
                            key={c}
                            className="font-mono text-[11px] px-2 py-0.5 bg-ember/10 border border-ember/40 text-ember"
                          >
                            {c}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
