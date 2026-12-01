"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, History, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { apiRequest, ApiError } from "@/lib/api";
import type { Policy, PolicyConflict, PolicyVersion } from "@/lib/types";

export default function PolicyStudioPage() {
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [conflicts, setConflicts] = useState<PolicyConflict[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create / edit state
  const [showEditor, setShowEditor] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<Policy | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [effect, setEffect] = useState<"allow" | "deny" | "require_approval">("require_approval");
  const [priority, setPriority] = useState(100);
  const [agentRolesText, setAgentRolesText] = useState("");
  const [environmentsText, setEnvironmentsText] = useState("");
  const [actionsText, setActionsText] = useState("*");
  const [resourcesText, setResourcesText] = useState("*");
  const [minTrust, setMinTrust] = useState("");
  const [maxRisk, setMaxRisk] = useState("");
  const [blockedKeywordsText, setBlockedKeywordsText] = useState("");
  const [changeSummary, setChangeSummary] = useState("Policy configuration updated");

  // Version history modal
  const [versions, setVersions] = useState<PolicyVersion[]>([]);
  const [versionTitle, setVersionTitle] = useState<string | null>(null);

  // Dry-run validator state
  const [valAction, setValAction] = useState("sandbox_kv_write");
  const [valResource, setValResource] = useState("production/config");
  const [valEnv, setValEnv] = useState("production");
  const [valTrust, setValTrust] = useState(75);
  const [valIntent, setValIntent] = useState("Update runtime threshold");
  const [valResult, setValResult] = useState<{
    decision: string;
    reason: string;
    risk_score: number;
    risk_severity: string;
    evaluation_trace: Array<Record<string, unknown>>;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Policy | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pols, confs] = await Promise.all([
        apiRequest<Policy[]>("/policies"),
        apiRequest<PolicyConflict[]>("/policies/conflicts"),
      ]);
      setPolicies(pols);
      setConflicts(confs);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to load policies.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditingPolicy(null);
    setName("");
    setDescription("");
    setEffect("require_approval");
    setPriority(100);
    setAgentRolesText("");
    setEnvironmentsText("");
    setActionsText("*");
    setResourcesText("*");
    setMinTrust("");
    setMaxRisk("");
    setBlockedKeywordsText("");
    setChangeSummary("Initial policy version");
    setShowEditor(true);
  };

  const openEdit = (p: Policy) => {
    setEditingPolicy(p);
    setName(p.name);
    setDescription(p.description || "");
    setEffect(p.effect);
    setPriority(p.priority);
    setAgentRolesText(p.agent_roles.join(", "));
    setEnvironmentsText(p.environments.join(", "));
    setActionsText(p.actions.join(", "));
    setResourcesText(p.resource_patterns.join(", "));
    setMinTrust(p.conditions.min_trust_score !== undefined ? String(p.conditions.min_trust_score) : "");
    setMaxRisk(p.conditions.max_risk_score !== undefined ? String(p.conditions.max_risk_score) : "");
    setBlockedKeywordsText((p.conditions.blocked_keywords || []).join(", "));
    setChangeSummary("Updated rule conditions");
    setShowEditor(true);
  };

  const splitCsv = (val: string) =>
    val
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const body = {
      name,
      description: description || null,
      effect,
      priority: Number(priority),
      agent_roles: splitCsv(agentRolesText),
      environments: splitCsv(environmentsText),
      actions: splitCsv(actionsText),
      resource_patterns: splitCsv(resourcesText),
      conditions: {
        min_trust_score: minTrust ? Number(minTrust) : null,
        max_risk_score: maxRisk ? Number(maxRisk) : null,
        blocked_keywords: splitCsv(blockedKeywordsText),
      },
      change_summary: changeSummary,
    };
    try {
      if (editingPolicy) {
        await apiRequest(`/policies/${editingPolicy.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        setNotice(`Policy '${name}' updated.`);
      } else {
        await apiRequest("/policies", {
          method: "POST",
          body: JSON.stringify(body),
        });
        setNotice(`Policy '${name}' created.`);
      }
      setShowEditor(false);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to save policy.");
    }
  };

  const handleToggleEnabled = async (p: Policy) => {
    await apiRequest(`/policies/${p.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        enabled: !p.enabled,
        change_summary: !p.enabled ? "Enabled policy" : "Disabled policy",
      }),
    });
    await loadData();
  };

  const handleViewVersions = async (p: Policy) => {
    const rows = await apiRequest<PolicyVersion[]>(`/policies/${p.id}/versions`);
    setVersions(rows);
    setVersionTitle(p.name);
  };

  const handleValidate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest<{
        decision: string;
        reason: string;
        risk_score: number;
        risk_severity: string;
        evaluation_trace: Array<Record<string, unknown>>;
      }>("/policies/validate", {
        method: "POST",
        body: JSON.stringify({
          environment: valEnv,
          trust_score: Number(valTrust),
          action_type: valAction,
          resource: valResource,
          intent_summary: valIntent,
        }),
      });
      setValResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Validation check failed.");
    }
  };

  return (
    <AppShell
      title="Policy Studio"
      kicker="03 // Deterministic Authorization Engine"
      actions={
        <button type="button" onClick={openCreate} className="tm-btn-primary">
          <Plus className="w-4 h-4" />
          New Policy Rule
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

      {/* Conflict Detector Banner */}
      {conflicts.length > 0 && (
        <div className="mb-6 tm-panel p-5 border-l-4 border-l-risk-warning space-y-2">
          <div className="flex items-center gap-2 font-mono text-xs uppercase text-risk-warning">
            <AlertTriangle className="w-4 h-4" />
            {conflicts.length} Overlapping Policy Conflict(s) Detected
          </div>
          <div className="space-y-1.5">
            {conflicts.map((c, idx) => (
              <div key={idx} className="text-xs text-stone-muted font-mono">
                • {c.explanation}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Configured Policies List (7 cols) */}
        <section className="lg:col-span-7 space-y-4">
          {loading ? (
            <div className="tm-panel p-8 text-center font-mono text-xs text-stone-muted">
              Loading policies...
            </div>
          ) : policies.length === 0 ? (
            <div className="tm-panel p-10 text-center space-y-3 border-dashed">
              <div className="tm-kicker">Zero-Trust Fail-Closed Mode Active</div>
              <h2 className="tm-headline text-xl font-semibold">No policies configured yet.</h2>
              <p className="text-sm text-stone-muted max-w-md mx-auto">
                Without an explicit Allow or Require-Approval policy, TRUSTMESH denies every agent
                action by default.
              </p>
              <button type="button" onClick={openCreate} className="tm-btn-primary">
                Create First Policy
              </button>
            </div>
          ) : (
            policies.map((p) => (
              <div key={p.id} className="tm-panel p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs px-2 py-0.5 bg-[#131510] border border-obsidian-border text-stone-muted">
                        PRIO {p.priority}
                      </span>
                      <span
                        className={`font-mono text-[11px] uppercase px-2 py-0.5 border ${
                          p.effect === "allow"
                            ? "border-acid/40 text-acid bg-acid/10"
                            : p.effect === "require_approval"
                            ? "border-risk-warning/40 text-risk-warning bg-risk-warning/10"
                            : "border-risk-critical/40 text-risk-critical bg-risk-critical/10"
                        }`}
                      >
                        {p.effect}
                      </span>
                      <span className="font-mono text-[11px] text-stone-dim">v{p.version}</span>
                    </div>
                    <h3 className="tm-headline text-lg font-semibold mt-2">{p.name}</h3>
                    {p.description && (
                      <p className="text-xs text-stone-muted mt-1">{p.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleEnabled(p)}
                      className={`font-mono text-[11px] uppercase px-2.5 py-1 border ${
                        p.enabled
                          ? "border-acid/40 text-acid"
                          : "border-obsidian-border text-stone-dim"
                      }`}
                    >
                      {p.enabled ? "Enabled" : "Disabled"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="tm-btn-secondary text-xs py-1 px-2.5"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleViewVersions(p)}
                      className="tm-btn-secondary text-xs py-1 px-2.5"
                      title="Version History"
                    >
                      <History className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      className="p-1.5 border border-obsidian-border text-stone-muted hover:text-risk-critical"
                      aria-label={`Delete ${p.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-3 border-t border-obsidian-border font-mono text-[11px] text-stone-muted">
                  <div>
                    <span className="text-stone-dim">ACTIONS: </span>
                    <span className="text-stone-warm">{p.actions.join(", ")}</span>
                  </div>
                  <div>
                    <span className="text-stone-dim">RESOURCES: </span>
                    <span className="text-stone-warm">{p.resource_patterns.join(", ")}</span>
                  </div>
                  <div>
                    <span className="text-stone-dim">ENVS: </span>
                    <span>{p.environments.length ? p.environments.join(", ") : "Any"}</span>
                  </div>
                  <div>
                    <span className="text-stone-dim">CONDITIONS: </span>
                    <span>
                      {Object.keys(p.conditions).length
                        ? JSON.stringify(p.conditions)
                        : "Unconditional"}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </section>

        {/* Right: Explainable Policy Dry-Run Validator (5 cols) */}
        <section className="lg:col-span-5 tm-panel p-6 space-y-4">
          <div>
            <div className="tm-kicker text-acid">Policy Decision Inspector</div>
            <h2 className="tm-headline text-lg font-semibold mt-1">
              Dry-Run Rule Evaluation
            </h2>
            <p className="text-xs text-stone-muted mt-1">
              Test exactly why an action passes or fails against active priority-ordered policies.
            </p>
          </div>

          <form onSubmit={handleValidate} className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block tm-kicker mb-1">Action Type</label>
                <input
                  type="text"
                  required
                  className="tm-input text-xs"
                  value={valAction}
                  onChange={(e) => setValAction(e.target.value)}
                />
              </div>
              <div>
                <label className="block tm-kicker mb-1">Environment</label>
                <select
                  className="tm-input text-xs"
                  value={valEnv}
                  onChange={(e) => setValEnv(e.target.value)}
                >
                  <option value="development">development</option>
                  <option value="staging">staging</option>
                  <option value="production">production</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block tm-kicker mb-1">Target Resource</label>
              <input
                type="text"
                required
                className="tm-input text-xs"
                value={valResource}
                onChange={(e) => setValResource(e.target.value)}
              />
            </div>
            <div>
              <label className="block tm-kicker mb-1">Agent Trust Score (0-100)</label>
              <input
                type="number"
                min={0}
                max={100}
                className="tm-input text-xs"
                value={valTrust}
                onChange={(e) => setValTrust(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="block tm-kicker mb-1">Intent Summary</label>
              <input
                type="text"
                className="tm-input text-xs"
                value={valIntent}
                onChange={(e) => setValIntent(e.target.value)}
              />
            </div>
            <button type="submit" className="tm-btn-primary w-full text-xs">
              Trace Policy Decision
            </button>
          </form>

          {valResult && (
            <div className="pt-4 border-t border-obsidian-border space-y-3">
              <div className="flex items-center justify-between">
                <span className="tm-kicker">Outcome</span>
                <span
                  className={`font-mono text-xs uppercase px-2 py-0.5 border ${
                    valResult.decision === "allow"
                      ? "border-acid/40 text-acid"
                      : valResult.decision === "require_approval"
                      ? "border-risk-warning/40 text-risk-warning"
                      : "border-risk-critical/40 text-risk-critical"
                  }`}
                >
                  {valResult.decision} · Risk {valResult.risk_score}
                </span>
              </div>
              <p className="text-xs text-stone-warm">{valResult.reason}</p>
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {valResult.evaluation_trace.map((step, i) => (
                  <div
                    key={i}
                    className="p-2 bg-[#131510] border border-obsidian-border font-mono text-[11px]"
                  >
                    <div className="flex justify-between text-stone-warm">
                      <span>{String(step.policy_name || step.stage)}</span>
                      <span className="uppercase text-acid">{String(step.result)}</span>
                    </div>
                    <div className="text-stone-muted mt-0.5">{String(step.detail)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Create/Edit Policy Modal */}
      {showEditor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="tm-panel-elevated w-full max-w-2xl p-6 space-y-4 my-8">
            <div className="tm-kicker text-acid">
              {editingPolicy ? `Edit Policy v${editingPolicy.version}` : "Create Security Policy"}
            </div>
            <form onSubmit={handleSavePolicy} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block tm-kicker mb-1">Policy Name</label>
                  <input
                    type="text"
                    required
                    className="tm-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block tm-kicker mb-1">Priority (1 = Highest)</label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    required
                    className="tm-input"
                    value={priority}
                    onChange={(e) => setPriority(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block tm-kicker mb-1">Effect</label>
                  <select
                    className="tm-input"
                    value={effect}
                    onChange={(e) =>
                      setEffect(e.target.value as "allow" | "deny" | "require_approval")
                    }
                  >
                    <option value="allow">allow</option>
                    <option value="require_approval">require_approval</option>
                    <option value="deny">deny</option>
                  </select>
                </div>
                <div>
                  <label className="block tm-kicker mb-1">Environments (CSV, blank=all)</label>
                  <input
                    type="text"
                    className="tm-input"
                    placeholder="production, staging"
                    value={environmentsText}
                    onChange={(e) => setEnvironmentsText(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block tm-kicker mb-1">Actions (CSV glob)</label>
                  <input
                    type="text"
                    required
                    className="tm-input"
                    placeholder="sandbox_kv_write, config_*"
                    value={actionsText}
                    onChange={(e) => setActionsText(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block tm-kicker mb-1">Resource Patterns (CSV glob)</label>
                  <input
                    type="text"
                    required
                    className="tm-input"
                    placeholder="production/*, secrets/*"
                    value={resourcesText}
                    onChange={(e) => setResourcesText(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block tm-kicker mb-1">Min Trust Score</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className="tm-input"
                    placeholder="e.g. 70"
                    value={minTrust}
                    onChange={(e) => setMinTrust(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block tm-kicker mb-1">Max Risk Score</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className="tm-input"
                    placeholder="e.g. 50"
                    value={maxRisk}
                    onChange={(e) => setMaxRisk(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block tm-kicker mb-1">Agent Roles (CSV)</label>
                  <input
                    type="text"
                    className="tm-input"
                    placeholder="autonomous_worker"
                    value={agentRolesText}
                    onChange={(e) => setAgentRolesText(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="block tm-kicker mb-1">Blocked Keywords (CSV)</label>
                <input
                  type="text"
                  className="tm-input"
                  placeholder="drop table, bypass, private_key"
                  value={blockedKeywordsText}
                  onChange={(e) => setBlockedKeywordsText(e.target.value)}
                />
              </div>

              <div>
                <label className="block tm-kicker mb-1">Description</label>
                <textarea
                  className="tm-input"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div>
                <label className="block tm-kicker mb-1">Version Change Note</label>
                <input
                  type="text"
                  required
                  className="tm-input"
                  value={changeSummary}
                  onChange={(e) => setChangeSummary(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditor(false)}
                  className="tm-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" className="tm-btn-primary">
                  Save Policy
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Version History Modal */}
      {versionTitle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="tm-panel-elevated w-full max-w-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="tm-kicker text-acid">Policy Version History</div>
                <h3 className="tm-headline text-lg font-semibold">{versionTitle}</h3>
              </div>
              <button
                type="button"
                onClick={() => setVersionTitle(null)}
                className="tm-btn-secondary text-xs"
              >
                Close
              </button>
            </div>
            <div className="space-y-2.5 max-h-96 overflow-y-auto">
              {versions.map((v) => (
                <div
                  key={v.id}
                  className="p-3 bg-[#141612] border border-obsidian-border text-xs space-y-1"
                >
                  <div className="flex justify-between font-mono">
                    <span className="text-acid">v{v.version_number}</span>
                    <span className="text-stone-dim">
                      {v.changed_by} · {new Date(v.created_at).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-stone-warm">{v.change_summary}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete policy '${deleteTarget?.name || ""}'?`}
        description="Deleting a policy immediately removes it from evaluation. Existing audit history remains intact."
        confirmLabel="Delete Policy"
        onConfirm={async () => {
          if (deleteTarget) {
            await apiRequest(`/policies/${deleteTarget.id}`, { method: "DELETE" });
            setDeleteTarget(null);
            await loadData();
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </AppShell>
  );
}
