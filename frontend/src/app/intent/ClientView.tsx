"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Radar, Send, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiRequest, ApiError } from "@/lib/api";
import type {
  ActionRequest,
  Agent,
  ExecutionRecord,
  RiskAssessment,
} from "@/lib/types";

export default function IntentIntelligencePage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [actions, setActions] = useState<ActionRequest[]>([]);
  const [selectedDetail, setSelectedDetail] = useState<{
    action_request: ActionRequest;
    risk_assessment: RiskAssessment;
    execution_record: ExecutionRecord;
  } | null>(null);

  const [agentId, setAgentId] = useState("");
  const [actionType, setActionType] = useState("sandbox_kv_write");
  const [resource, setResource] = useState("staging/feature-flags/checkout");
  const [intentSummary, setIntentSummary] = useState("Update checkout flag timeout threshold");
  const [paramsText, setParamsText] = useState('{"timeout_ms": 2500, "enabled": true}');

  const [decisionFilter, setDecisionFilter] = useState("");
  const [search, setSearch] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (decisionFilter) qs.set("decision", decisionFilter);
      if (search) qs.set("search", search);
      const [agList, actList] = await Promise.all([
        apiRequest<Agent[]>("/agents"),
        apiRequest<ActionRequest[]>(`/actions?${qs.toString()}`),
      ]);
      setAgents(agList);
      setActions(actList);
      if (!agentId && agList.length > 0) {
        setAgentId(agList[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to load intent stream.");
    }
  }, [decisionFilter, search, agentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleInspectAction = async (id: string) => {
    try {
      const detail = await apiRequest<{
        action_request: ActionRequest;
        risk_assessment: RiskAssessment;
        execution_record: ExecutionRecord;
      }>(`/actions/${id}`);
      setSelectedDetail(detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to load inspection detail.");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    let parsedParams: Record<string, unknown> = {};
    try {
      parsedParams = paramsText.trim() ? JSON.parse(paramsText) : {};
    } catch {
      setError("Parameters JSON is invalid.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        action_request: ActionRequest;
        risk_assessment: RiskAssessment;
        execution_record: ExecutionRecord;
      }>("/actions/evaluate", {
        method: "POST",
        body: JSON.stringify({
          agent_id: agentId,
          action_type: actionType,
          resource,
          intent_summary: intentSummary,
          parameters_json: parsedParams,
        }),
      });
      setSelectedDetail(res);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Action evaluation failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell
      title="Intent Intelligence"
      kicker="04 // Action Classification & Deterministic Inspection"
    >
      {error && (
        <div className="mb-4 p-3 border border-risk-critical/50 bg-risk-critical/10 text-xs text-[#f8928c] flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="mb-6 tm-panel p-4 border-l-2 border-l-acid text-xs text-stone-muted">
        <strong className="text-stone-warm font-mono uppercase">Enforcement Note:</strong>{" "}
        Heuristic signals highlight suspicious patterns for risk scoring and operator review, while
        deterministic RBAC/ABAC security policies serve as the sole enforcement authority.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Action Submission Workbench (5 cols) */}
        <section className="lg:col-span-5 tm-panel p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Radar className="w-4 h-4 text-acid" />
            <div className="tm-kicker">Submit Action Request for Inspection</div>
          </div>

          {agents.length === 0 ? (
            <div className="p-6 border border-dashed border-obsidian-border text-center space-y-3">
              <div className="text-xs font-mono text-stone-muted">
                Register an agent before submitting actions for inspection.
              </div>
              <Link href="/agents" className="tm-btn-primary text-xs">
                Go to Agent Registry
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block tm-kicker mb-1">Requesting Agent</label>
                <select
                  className="tm-input"
                  value={agentId}
                  onChange={(e) => setAgentId(e.target.value)}
                  required
                >
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.environment} · {a.status})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block tm-kicker mb-1">Action Type</label>
                  <input
                    type="text"
                    required
                    className="tm-input"
                    value={actionType}
                    onChange={(e) => setActionType(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block tm-kicker mb-1">Target Resource</label>
                  <input
                    type="text"
                    required
                    className="tm-input"
                    value={resource}
                    onChange={(e) => setResource(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="block tm-kicker mb-1">Intent Summary</label>
                <textarea
                  rows={2}
                  required
                  className="tm-input"
                  value={intentSummary}
                  onChange={(e) => setIntentSummary(e.target.value)}
                />
              </div>
              <div>
                <label className="block tm-kicker mb-1">Parameters (JSON)</label>
                <textarea
                  rows={3}
                  className="tm-input font-mono text-xs"
                  value={paramsText}
                  onChange={(e) => setParamsText(e.target.value)}
                />
              </div>
              <button type="submit" disabled={submitting} className="tm-btn-primary w-full">
                <Send className="w-3.5 h-3.5" />
                {submitting ? "Inspecting & Evaluating..." : "Inspect & Evaluate Action"}
              </button>
            </form>
          )}
        </section>

        {/* Right: Inspection Result + Stream (7 cols) */}
        <section className="lg:col-span-7 space-y-6">
          {selectedDetail && (
            <div className="tm-panel-elevated p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="tm-kicker">Explainable Evaluation Result</div>
                  <div className="font-mono text-sm text-stone-warm mt-1">
                    {selectedDetail.action_request.action_type} →{" "}
                    {selectedDetail.action_request.resource}
                  </div>
                </div>
                <span
                  className={`font-mono text-xs uppercase px-2.5 py-1 border ${
                    selectedDetail.action_request.decision === "allow"
                      ? "border-acid/40 text-acid bg-acid/10"
                      : selectedDetail.action_request.decision === "require_approval"
                      ? "border-risk-warning/40 text-risk-warning bg-risk-warning/10"
                      : "border-risk-critical/40 text-risk-critical bg-risk-critical/10"
                  }`}
                >
                  {selectedDetail.action_request.decision}
                </span>
              </div>

              <p className="text-sm text-stone-warm">
                {selectedDetail.action_request.decision_reason}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs">
                <div className="p-3 bg-[#141612] border border-obsidian-border">
                  <div className="text-[10px] text-stone-muted">CATEGORY</div>
                  <div className="text-stone-warm mt-1">
                    {selectedDetail.action_request.classified_category}
                  </div>
                </div>
                <div className="p-3 bg-[#141612] border border-obsidian-border">
                  <div className="text-[10px] text-stone-muted">RISK SCORE</div>
                  <div className="text-ember mt-1">
                    {selectedDetail.risk_assessment.score} / 100 (
                    {selectedDetail.risk_assessment.severity.toUpperCase()})
                  </div>
                </div>
                <div className="p-3 bg-[#141612] border border-obsidian-border">
                  <div className="text-[10px] text-stone-muted">EXECUTION STATE</div>
                  <div className="text-acid mt-1">
                    {selectedDetail.execution_record.status}
                  </div>
                </div>
              </div>

              {selectedDetail.action_request.suspicious_signals.length > 0 && (
                <div className="p-3 border border-risk-critical/40 bg-risk-critical/10">
                  <div className="font-mono text-[10px] uppercase text-risk-critical mb-1">
                    Suspicious Signals Flagged
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedDetail.action_request.suspicious_signals.map((sig) => (
                      <span
                        key={sig}
                        className="font-mono text-[11px] px-2 py-0.5 bg-[#11120F] border border-risk-critical/40 text-[#f8928c]"
                      >
                        {sig}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="tm-kicker text-[10px]">Policy Trace</div>
                {selectedDetail.action_request.evaluation_trace.map((t, i) => (
                  <div
                    key={i}
                    className="p-2 bg-[#141612] border border-obsidian-border font-mono text-[11px] flex justify-between gap-4"
                  >
                    <span className="text-stone-muted">
                      [{String(t.policy_name || t.stage)}] {String(t.detail)}
                    </span>
                    <span className="text-acid uppercase shrink-0">{String(t.result)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Action Stream Table */}
          <div className="tm-panel p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="tm-kicker">Inspected Action Stream</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  className="tm-input text-xs w-44"
                  placeholder="Search actions..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  className="tm-input text-xs w-36"
                  value={decisionFilter}
                  onChange={(e) => setDecisionFilter(e.target.value)}
                >
                  <option value="">All Decisions</option>
                  <option value="allow">Allow</option>
                  <option value="require_approval">Require Approval</option>
                  <option value="deny">Deny</option>
                </select>
              </div>
            </div>

            {actions.length === 0 ? (
              <div className="p-8 border border-dashed border-obsidian-border text-center text-xs font-mono text-stone-muted">
                No inspected actions yet. Submit an action request to inspect its evaluation.
              </div>
            ) : (
              <div className="space-y-2">
                {actions.map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => handleInspectAction(act.id)}
                    className="w-full text-left p-3 bg-[#141612] hover:bg-[#1C1E18] border border-obsidian-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-stone-warm truncate">
                        {act.action_type} → {act.resource}
                      </div>
                      <div className="text-xs text-stone-muted truncate mt-0.5">
                        {act.intent_summary}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[10px] text-stone-dim">
                        {act.classified_category}
                      </span>
                      <span
                        className={`font-mono text-[10px] uppercase px-2 py-0.5 border ${
                          act.decision === "allow"
                            ? "border-acid/40 text-acid"
                            : act.decision === "require_approval"
                            ? "border-risk-warning/40 text-risk-warning"
                            : "border-risk-critical/40 text-risk-critical"
                        }`}
                      >
                        {act.decision}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
