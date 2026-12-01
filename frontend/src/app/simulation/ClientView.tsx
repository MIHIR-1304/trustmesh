"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FlaskConical, Play, Save, ShieldAlert, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiRequest, ApiError } from "@/lib/api";
import type { Agent, SimulationRun, SimulationScenario } from "@/lib/types";

export default function SimulationLabPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [scenarios, setScenarios] = useState<SimulationScenario[]>([]);
  const [runs, setRuns] = useState<SimulationRun[]>([]);
  const [activeRun, setActiveRun] = useState<SimulationRun | null>(null);

  const [scenarioName, setScenarioName] = useState("");
  const [agentId, setAgentId] = useState("");
  const [hypoEnv, setHypoEnv] = useState<"development" | "staging" | "production">("production");
  const [hypoTrust, setHypoTrust] = useState(75);
  const [actionType, setActionType] = useState("sandbox_kv_write");
  const [resource, setResource] = useState("production/secrets/stripe_key");
  const [intentSummary, setIntentSummary] = useState("Rotate billing secret key");
  const [paramsText, setParamsText] = useState('{"rotate": true}');

  // Hypothetical policy override for side-by-side comparison
  const [useOverride, setUseOverride] = useState(true);
  const [overrideName, setOverrideName] = useState("Require Approval on Production Secrets");
  const [overrideEffect, setOverrideEffect] = useState<"allow" | "deny" | "require_approval">(
    "require_approval"
  );
  const [overridePriority, setOverridePriority] = useState(10);
  const [overrideActions, setOverrideActions] = useState("*");
  const [overrideResources, setOverrideResources] = useState("production/*");

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [agList, scList, runList] = await Promise.all([
        apiRequest<Agent[]>("/agents"),
        apiRequest<SimulationScenario[]>("/simulations/scenarios"),
        apiRequest<SimulationRun[]>("/simulations/runs"),
      ]);
      setAgents(agList);
      setScenarios(scList);
      setRuns(runList);
      if (runList.length > 0 && !activeRun) {
        setActiveRun(runList[0]);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to load Simulation Lab.");
    }
  }, [activeRun]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const buildOverrides = () =>
    useOverride
      ? [
          {
            name: overrideName,
            effect: overrideEffect,
            priority: Number(overridePriority),
            enabled: true,
            actions: overrideActions.split(",").map((s) => s.trim()).filter(Boolean),
            resource_patterns: overrideResources.split(",").map((s) => s.trim()).filter(Boolean),
          },
        ]
      : [];

  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    let parsedParams: Record<string, unknown> = {};
    try {
      parsedParams = paramsText.trim() ? JSON.parse(paramsText) : {};
    } catch {
      setError("Parameters JSON is invalid.");
      return;
    }
    setRunning(true);
    try {
      const run = await apiRequest<SimulationRun>("/simulations/run", {
        method: "POST",
        body: JSON.stringify({
          agent_id: agentId || null,
          hypothetical_agent_json: {
            environment: hypoEnv,
            trust_score: Number(hypoTrust),
            agent_type: "autonomous_worker",
            status: "active",
          },
          action_type: actionType,
          resource,
          intent_summary: intentSummary,
          parameters_json: parsedParams,
          policy_overrides_json: buildOverrides(),
        }),
      });
      setActiveRun(run);
      await loadAll();
      setNotice("Isolated simulation executed with zero production side effects.");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Simulation failed.");
    } finally {
      setRunning(false);
    }
  };

  const handleSaveScenario = async () => {
    if (!scenarioName.trim()) {
      setError("Enter a scenario name before saving.");
      return;
    }
    setError(null);
    try {
      await apiRequest("/simulations/scenarios", {
        method: "POST",
        body: JSON.stringify({
          name: scenarioName,
          agent_id: agentId || null,
          hypothetical_agent_json: {
            environment: hypoEnv,
            trust_score: Number(hypoTrust),
            agent_type: "autonomous_worker",
            status: "active",
          },
          action_type: actionType,
          resource,
          intent_summary: intentSummary,
          parameters_json: paramsText.trim() ? JSON.parse(paramsText) : {},
          policy_overrides_json: buildOverrides(),
        }),
      });
      setScenarioName("");
      await loadAll();
      setNotice("Scenario saved to explorer.");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to save scenario.");
    }
  };

  const loadScenarioIntoForm = (sc: SimulationScenario) => {
    setAgentId(sc.agent_id || "");
    setActionType(sc.action_type);
    setResource(sc.resource);
    setIntentSummary(sc.intent_summary);
    setParamsText(JSON.stringify(sc.parameters_json || {}, null, 2));
    if (sc.hypothetical_agent_json?.environment) {
      setHypoEnv(
        sc.hypothetical_agent_json.environment as "development" | "staging" | "production"
      );
    }
    if (sc.hypothetical_agent_json?.trust_score !== undefined) {
      setHypoTrust(Number(sc.hypothetical_agent_json.trust_score));
    }
    if (sc.policy_overrides_json && sc.policy_overrides_json.length > 0) {
      const ov = sc.policy_overrides_json[0];
      setUseOverride(true);
      setOverrideName(String(ov.name || "Override"));
      setOverrideEffect((ov.effect as "allow" | "deny" | "require_approval") || "deny");
      setOverridePriority(Number(ov.priority || 10));
      setOverrideActions(((ov.actions as string[]) || ["*"]).join(", "));
      setOverrideResources(((ov.resource_patterns as string[]) || ["*"]).join(", "));
    } else {
      setUseOverride(false);
    }
  };

  return (
    <AppShell
      title="Simulation Lab"
      kicker="06 // Isolated Virtual Sandbox & Conflict Explorer"
    >
      <div className="mb-6 tm-panel p-4 border-l-4 border-l-acid flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <FlaskConical className="w-5 h-5 text-acid shrink-0" />
          <div className="text-xs text-stone-muted">
            <strong className="text-stone-warm font-mono uppercase">Isolation Guarantee:</strong>{" "}
            Simulations evaluate against an in-memory snapshot and never modify production resources,
            connectors, agent trust scores, or execution queues.
          </div>
        </div>
        <span className="font-mono text-[10px] uppercase px-2 py-1 border border-acid/40 text-acid">
          SANDBOX ISOLATED
        </span>
      </div>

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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Scenario Builder (5 cols) */}
        <section className="lg:col-span-5 space-y-6">
          <form onSubmit={handleRunSimulation} className="tm-panel p-6 space-y-4">
            <div className="tm-kicker text-acid">Hypothetical Action &amp; Policy Override</div>

            <div>
              <label className="block tm-kicker mb-1">Base Agent (or Hypothetical)</label>
              <select
                className="tm-input"
                value={agentId}
                onChange={(e) => setAgentId(e.target.value)}
              >
                <option value="">Hypothetical Agent (In-Memory)</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.environment} · trust {a.trust_score})
                  </option>
                ))}
              </select>
            </div>

            {!agentId && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block tm-kicker mb-1">Virtual Env</label>
                  <select
                    className="tm-input text-xs"
                    value={hypoEnv}
                    onChange={(e) =>
                      setHypoEnv(e.target.value as "development" | "staging" | "production")
                    }
                  >
                    <option value="development">development</option>
                    <option value="staging">staging</option>
                    <option value="production">production</option>
                  </select>
                </div>
                <div>
                  <label className="block tm-kicker mb-1">Virtual Trust</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className="tm-input text-xs"
                    value={hypoTrust}
                    onChange={(e) => setHypoTrust(Number(e.target.value))}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block tm-kicker mb-1">Action Type</label>
                <input
                  type="text"
                  required
                  className="tm-input text-xs"
                  value={actionType}
                  onChange={(e) => setActionType(e.target.value)}
                />
              </div>
              <div>
                <label className="block tm-kicker mb-1">Resource</label>
                <input
                  type="text"
                  required
                  className="tm-input text-xs"
                  value={resource}
                  onChange={(e) => setResource(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="block tm-kicker mb-1">Intent Summary</label>
              <input
                type="text"
                required
                className="tm-input text-xs"
                value={intentSummary}
                onChange={(e) => setIntentSummary(e.target.value)}
              />
            </div>

            <div>
              <label className="block tm-kicker mb-1">Parameters (JSON)</label>
              <textarea
                rows={2}
                className="tm-input font-mono text-xs"
                value={paramsText}
                onChange={(e) => setParamsText(e.target.value)}
              />
            </div>

            {/* Policy override block */}
            <div className="p-4 bg-[#141612] border border-obsidian-border space-y-3">
              <label className="inline-flex items-center gap-2 text-xs font-mono text-stone-warm">
                <input
                  type="checkbox"
                  checked={useOverride}
                  onChange={(e) => setUseOverride(e.target.checked)}
                />
                Test Candidate Policy Override
              </label>
              {useOverride && (
                <div className="space-y-2.5">
                  <input
                    type="text"
                    className="tm-input text-xs"
                    placeholder="Candidate policy name"
                    value={overrideName}
                    onChange={(e) => setOverrideName(e.target.value)}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      className="tm-input text-xs"
                      value={overrideEffect}
                      onChange={(e) =>
                        setOverrideEffect(
                          e.target.value as "allow" | "deny" | "require_approval"
                        )
                      }
                    >
                      <option value="allow">allow</option>
                      <option value="require_approval">require_approval</option>
                      <option value="deny">deny</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      className="tm-input text-xs"
                      value={overridePriority}
                      onChange={(e) => setOverridePriority(Number(e.target.value))}
                      placeholder="Priority"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      className="tm-input text-xs"
                      value={overrideActions}
                      onChange={(e) => setOverrideActions(e.target.value)}
                      placeholder="Actions CSV"
                    />
                    <input
                      type="text"
                      className="tm-input text-xs"
                      value={overrideResources}
                      onChange={(e) => setOverrideResources(e.target.value)}
                      placeholder="Resources CSV"
                    />
                  </div>
                </div>
              )}
            </div>

            <button type="submit" disabled={running} className="tm-btn-primary w-full">
              <Play className="w-3.5 h-3.5" />
              {running ? "Running Isolated Simulation..." : "Run Isolated Simulation"}
            </button>

            <div className="flex gap-2 pt-2 border-t border-obsidian-border">
              <input
                type="text"
                className="tm-input text-xs"
                placeholder="Scenario name to save..."
                value={scenarioName}
                onChange={(e) => setScenarioName(e.target.value)}
              />
              <button
                type="button"
                onClick={handleSaveScenario}
                className="tm-btn-secondary text-xs shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                Save
              </button>
            </div>
          </form>

          {/* Saved Scenario Explorer */}
          <div className="tm-panel p-5 space-y-3">
            <div className="tm-kicker">Saved Scenario Explorer</div>
            {scenarios.length === 0 ? (
              <div className="text-xs font-mono text-stone-muted">
                No saved scenarios yet. Save a configuration above for repeatable regression checks.
              </div>
            ) : (
              <div className="space-y-2">
                {scenarios.map((sc) => (
                  <div
                    key={sc.id}
                    className="p-3 bg-[#141612] border border-obsidian-border flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => loadScenarioIntoForm(sc)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-xs font-semibold text-stone-warm truncate">
                        {sc.name}
                      </div>
                      <div className="font-mono text-[10px] text-stone-muted truncate">
                        {sc.action_type} → {sc.resource}
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete scenario"
                      onClick={async () => {
                        await apiRequest(`/simulations/scenarios/${sc.id}`, {
                          method: "DELETE",
                        });
                        loadAll();
                      }}
                      className="text-stone-dim hover:text-risk-critical p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right: Baseline vs Simulated Outcome Comparison & Trace (7 cols) */}
        <section className="lg:col-span-7 space-y-6">
          {!activeRun ? (
            <div className="tm-panel p-12 text-center text-sm text-stone-muted">
              Run a simulation to compare Baseline vs Candidate Policy outcomes, inspect detected
              conflicts, and review the step-by-step execution trace.
            </div>
          ) : (
            <div className="tm-panel-elevated p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div className="tm-kicker text-acid">Simulation Outcome Comparison</div>
                <span className="font-mono text-[11px] text-stone-muted">
                  {new Date(activeRun.created_at).toLocaleString()}
                </span>
              </div>

              {/* Side-by-side Allowed vs Denied Comparison */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 bg-[#141612] border border-obsidian-border space-y-1">
                  <div className="tm-kicker text-[10px]">Baseline Production Policies</div>
                  <div className="font-mono text-lg font-bold uppercase text-stone-warm">
                    {activeRun.baseline_decision}
                  </div>
                  <div className="font-mono text-xs text-stone-muted">
                    Risk Score: {activeRun.baseline_risk_score}
                  </div>
                </div>
                <div className="p-4 bg-[#141612] border border-acid/40 space-y-1">
                  <div className="tm-kicker text-[10px] text-acid">
                    Simulated Candidate State
                  </div>
                  <div className="font-mono text-lg font-bold uppercase text-acid">
                    {activeRun.simulated_decision}
                  </div>
                  <div className="font-mono text-xs text-stone-muted">
                    Risk Score: {activeRun.simulated_risk_score}
                  </div>
                </div>
              </div>

              <div className="p-3 bg-[#141612] border border-obsidian-border text-xs text-stone-warm">
                {activeRun.impact_summary}
              </div>

              {activeRun.conflicts_detected.length > 0 && (
                <div className="p-4 border border-risk-warning/50 bg-risk-warning/10 space-y-2">
                  <div className="font-mono text-xs uppercase text-risk-warning">
                    Permission Conflicts Detected ({activeRun.conflicts_detected.length})
                  </div>
                  {activeRun.conflicts_detected.map((c, idx) => (
                    <div key={idx} className="text-xs font-mono text-stone-warm">
                      • {c.explanation}
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                <div className="tm-kicker">Isolated Execution Trace</div>
                <pre className="p-4 bg-[#11120F] border border-obsidian-border font-mono text-[11px] text-stone-muted overflow-x-auto max-h-80">
                  {JSON.stringify(activeRun.execution_trace, null, 2)}
                </pre>
              </div>
            </div>
          )}

          {/* Recent Simulation Runs */}
          <div className="tm-panel p-5 space-y-3">
            <div className="tm-kicker">Recent Simulation Runs</div>
            {runs.length === 0 ? (
              <div className="text-xs font-mono text-stone-muted">No simulation runs yet.</div>
            ) : (
              <div className="space-y-2">
                {runs.slice(0, 8).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setActiveRun(r)}
                    className={`w-full text-left p-3 border font-mono text-xs flex items-center justify-between gap-2 ${
                      activeRun?.id === r.id
                        ? "bg-obsidian-elevated border-acid"
                        : "bg-[#141612] border-obsidian-border"
                    }`}
                  >
                    <span className="truncate text-stone-warm">
                      {r.baseline_decision.toUpperCase()} → {r.simulated_decision.toUpperCase()}
                    </span>
                    <span className="text-stone-dim shrink-0">
                      {r.conflicts_detected.length} conflicts
                    </span>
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
