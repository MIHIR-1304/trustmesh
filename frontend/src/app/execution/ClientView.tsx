"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, RefreshCw, RotateCcw, ShieldAlert, ShieldOff, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { apiRequest, ApiError } from "@/lib/api";
import type { ExecutionBundle } from "@/lib/types";

interface SandboxStateItem {
  id: string;
  namespace: string;
  resource_key: string;
  value_json: Record<string, unknown>;
  updated_at: string;
}

export default function ExecutionControlPage() {
  const [bundles, setBundles] = useState<ExecutionBundle[]>([]);
  const [sandboxState, setSandboxState] = useState<SandboxStateItem[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const qs = new URLSearchParams();
      if (statusFilter) qs.set("status", statusFilter);
      const [execs, stateRows] = await Promise.all([
        apiRequest<ExecutionBundle[]>(`/executions?${qs.toString()}`),
        apiRequest<SandboxStateItem[]>("/executions/sandbox-state"),
      ]);
      setBundles(execs);
      setSandboxState(stateRows);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to load Execution Control.");
    }
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleApprove = async (executionId: string) => {
    try {
      await apiRequest(`/executions/${executionId}/approve`, {
        method: "POST",
        body: JSON.stringify({ note: reviewNote || "Approved via Execution Control" }),
      });
      setReviewNote("");
      setNotice("Action approved and executed safely.");
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Approval failed.");
    }
  };

  const handleDeny = async (executionId: string) => {
    try {
      await apiRequest(`/executions/${executionId}/deny`, {
        method: "POST",
        body: JSON.stringify({ note: reviewNote || "Denied by security operator" }),
      });
      setReviewNote("");
      setNotice("Action denied and logged.");
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Denial failed.");
    }
  };

  const pendingApprovals = bundles.filter(
    (b) => b.execution.status === "awaiting_approval"
  );

  return (
    <AppShell
      title="Execution Control"
      kicker="07 // Approval Gateway, Quarantine & Rollback"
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
      {notice && (
        <div className="mb-4 p-3 border border-acid/40 bg-acid/10 text-xs font-mono text-acid">
          {notice}
        </div>
      )}

      <div className="space-y-6">
        {/* Pending Human Approvals Queue */}
        <section className="tm-panel p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="tm-kicker text-ember">Human-in-the-Loop Gate</div>
              <h2 className="tm-headline text-xl font-semibold">
                Pending Approval Requests ({pendingApprovals.length})
              </h2>
            </div>
            <input
              type="text"
              className="tm-input text-xs w-full sm:w-72"
              placeholder="Optional operator review note..."
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
            />
          </div>

          {pendingApprovals.length === 0 ? (
            <div className="p-8 border border-dashed border-obsidian-border text-center text-xs font-mono text-stone-muted">
              No actions are currently awaiting human approval.
            </div>
          ) : (
            <div className="space-y-3">
              {pendingApprovals.map((b) => (
                <div
                  key={b.execution.id}
                  className="p-4 bg-[#141612] border border-risk-warning/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="font-mono text-xs text-stone-warm">
                      <span className="text-acid">{b.agent_name}</span> · {b.action_type} →{" "}
                      {b.resource}
                    </div>
                    <p className="text-xs text-stone-muted">{b.intent_summary}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleApprove(b.execution.id)}
                      className="tm-btn-primary text-xs"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve &amp; Execute
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeny(b.execution.id)}
                      className="tm-btn-danger text-xs"
                    >
                      <X className="w-3.5 h-3.5" />
                      Deny
                    </button>
                    {b.agent_status === "active" && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            open: true,
                            title: `Quarantine ${b.agent_name}?`,
                            description:
                              "Quarantining immediately halts this agent across all future action evaluations.",
                            confirmLabel: "Quarantine Agent",
                            onConfirm: async () => {
                              await apiRequest(`/agents/${b.execution.agent_id}/status`, {
                                method: "POST",
                                body: JSON.stringify({
                                  status: "quarantined",
                                  reason: "Quarantined from Execution Control pending queue.",
                                }),
                              });
                              setConfirmState(null);
                              setNotice(`Agent '${b.agent_name}' quarantined.`);
                              await loadData();
                            },
                          })
                        }
                        className="tm-btn-secondary text-xs"
                      >
                        <ShieldOff className="w-3.5 h-3.5" />
                        Quarantine Agent
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Execution History & Supported Rollback */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-8 tm-panel p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="tm-kicker">Execution History &amp; Rollback</div>
              <select
                className="tm-input text-xs w-44"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All Statuses</option>
                <option value="awaiting_approval">Awaiting Approval</option>
                <option value="executed">Executed</option>
                <option value="denied">Denied</option>
                <option value="rolled_back">Rolled Back</option>
              </select>
            </div>

            {bundles.length === 0 ? (
              <div className="p-8 border border-dashed border-obsidian-border text-center text-xs font-mono text-stone-muted">
                No execution history available yet.
              </div>
            ) : (
              <div className="space-y-3">
                {bundles.map((b) => (
                  <div
                    key={b.execution.id}
                    className="p-4 bg-[#141612] border border-obsidian-border space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-mono text-xs text-stone-warm">
                        {b.agent_name} · {b.action_type} → {b.resource}
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-mono text-[10px] uppercase px-2 py-0.5 border ${
                            b.execution.status === "executed"
                              ? "border-acid/40 text-acid"
                              : b.execution.status === "rolled_back"
                              ? "border-ember/40 text-ember"
                              : b.execution.status === "awaiting_approval"
                              ? "border-risk-warning/40 text-risk-warning"
                              : "border-risk-critical/40 text-risk-critical"
                          }`}
                        >
                          {b.execution.status}
                        </span>
                        {b.execution.status === "executed" && b.execution.reversible && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                open: true,
                                title: `Rollback '${b.action_type}' on '${b.resource}'?`,
                                description:
                                  "This restores the recorded prior state snapshot in the controlled target store and logs an audit entry.",
                                confirmLabel: "Execute Rollback",
                                onConfirm: async () => {
                                  await apiRequest(`/executions/${b.execution.id}/rollback`, {
                                    method: "POST",
                                    body: JSON.stringify({
                                      note: "Operator initiated state rollback.",
                                    }),
                                  });
                                  setConfirmState(null);
                                  setNotice("Rollback executed and prior state restored.");
                                  await loadData();
                                },
                              })
                            }
                            className="tm-btn-secondary text-[11px] py-1 px-2.5"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Rollback
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="text-xs text-stone-muted">{b.execution.result_message}</div>
                    {b.execution.reversible && b.execution.before_state_json && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 font-mono text-[10px]">
                        <div className="p-2 bg-[#11120F] border border-obsidian-border overflow-x-auto">
                          <span className="text-stone-dim">BEFORE: </span>
                          {JSON.stringify(b.execution.before_state_json)}
                        </div>
                        <div className="p-2 bg-[#11120F] border border-obsidian-border overflow-x-auto">
                          <span className="text-stone-dim">AFTER: </span>
                          {JSON.stringify(b.execution.after_state_json)}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Controlled Target State Store */}
          <section className="lg:col-span-4 tm-panel p-5 space-y-3">
            <div className="tm-kicker">Controlled Sandbox State Store</div>
            <p className="text-xs text-stone-muted">
              Live reversible state committed by authorized agent operations.
            </p>
            {sandboxState.length === 0 ? (
              <div className="p-6 border border-dashed border-obsidian-border text-xs font-mono text-stone-muted">
                No reversible state records committed yet.
              </div>
            ) : (
              <div className="space-y-2">
                {sandboxState.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 bg-[#141612] border border-obsidian-border font-mono text-[11px] space-y-1"
                  >
                    <div className="text-acid">
                      {s.namespace}:{s.resource_key}
                    </div>
                    <div className="text-stone-muted break-all">
                      {JSON.stringify(s.value_json)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {confirmState && (
        <ConfirmDialog
          open={confirmState.open}
          title={confirmState.title}
          description={confirmState.description}
          confirmLabel={confirmState.confirmLabel}
          onConfirm={confirmState.onConfirm}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </AppShell>
  );
}
