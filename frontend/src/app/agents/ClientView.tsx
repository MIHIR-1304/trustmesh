"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus, RefreshCw, Search, ShieldAlert, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { apiRequest, ApiError } from "@/lib/api";
import type { ActionRequest, Agent, AgentDetail, Connector } from "@/lib/types";

export default function AgentRegistryPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<AgentDetail | null>(null);
  const [activity, setActivity] = useState<ActionRequest[]>([]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [envFilter, setEnvFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Register modal state
  const [showRegister, setShowRegister] = useState(false);
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState("autonomous_worker");
  const [newEnv, setNewEnv] = useState<"development" | "staging" | "production">("staging");
  const [newTeam, setNewTeam] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // One-time revealed API key
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  // Edit metadata
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editTeam, setEditTeam] = useState("");
  const [editEnv, setEditEnv] = useState<"development" | "staging" | "production">("staging");
  const [editDesc, setEditDesc] = useState("");

  // Add permission form
  const [permAction, setPermAction] = useState("sandbox_kv_write");
  const [permResource, setPermResource] = useState("staging/*");
  const [permEffect, setPermEffect] = useState<"allow" | "deny">("allow");
  const [permMaxRisk, setPermMaxRisk] = useState(60);
  const [permApproval, setPermApproval] = useState(false);

  // Add connector form
  const [showConnectorForm, setShowConnectorForm] = useState(false);
  const [connName, setConnName] = useState("");
  const [connType, setConnType] = useState<"sandbox_kv" | "config_flag" | "webhook">("sandbox_kv");
  const [connScope, setConnScope] = useState("");

  // Confirmation dialog state
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search) qs.set("search", search);
      if (statusFilter) qs.set("status", statusFilter);
      if (envFilter) qs.set("environment", envFilter);
      const [agList, connList] = await Promise.all([
        apiRequest<Agent[]>(`/agents?${qs.toString()}`),
        apiRequest<Connector[]>("/connectors"),
      ]);
      setAgents(agList);
      setConnectors(connList);
      if (agList.length > 0 && !agList.some((a) => a.id === selectedId)) {
        setSelectedId(agList[0].id);
      } else if (agList.length === 0) {
        setSelectedId(null);
        setSelected(null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to load agents.");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, envFilter, selectedId]);

  const loadDetail = useCallback(async (id: string) => {
    try {
      const [detail, acts] = await Promise.all([
        apiRequest<AgentDetail>(`/agents/${id}`),
        apiRequest<ActionRequest[]>(`/agents/${id}/activity`),
      ]);
      setSelected(detail);
      setActivity(acts);
      setEditName(detail.name);
      setEditTeam(detail.owner_team || "");
      setEditEnv(detail.environment);
      setEditDesc(detail.description || "");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to load agent details.");
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (selectedId) {
      loadDetail(selectedId);
    }
  }, [selectedId, loadDetail]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        agent: AgentDetail;
        issued_api_key: string;
      }>("/agents", {
        method: "POST",
        body: JSON.stringify({
          name: newName,
          agent_type: newType,
          environment: newEnv,
          owner_team: newTeam || null,
          description: newDesc || null,
        }),
      });
      setRevealedKey(res.issued_api_key);
      setShowRegister(false);
      setNewName("");
      setNewTeam("");
      setNewDesc("");
      setSelectedId(res.agent.id);
      await loadList();
      setNotice(`Agent '${res.agent.name}' registered with verifiable Ed25519 identity.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to register agent.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    try {
      await apiRequest(`/agents/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editName,
          owner_team: editTeam || null,
          environment: editEnv,
          description: editDesc || null,
        }),
      });
      setEditing(false);
      await Promise.all([loadList(), loadDetail(selected.id)]);
      setNotice("Agent metadata updated.");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to update agent.");
    }
  };

  const handleTransitionStatus = async (status: string, reason: string) => {
    if (!selected) return;
    try {
      await apiRequest(`/agents/${selected.id}/status`, {
        method: "POST",
        body: JSON.stringify({ status, reason }),
      });
      await Promise.all([loadList(), loadDetail(selected.id)]);
      setNotice(`Agent status updated to '${status}'.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Status transition failed.");
    }
  };

  const handleRotateKey = async () => {
    if (!selected) return;
    try {
      const res = await apiRequest<{ issued_api_key: string }>(
        `/agents/${selected.id}/credentials/rotate?label=rotated-key`,
        { method: "POST" }
      );
      setRevealedKey(res.issued_api_key);
      await loadDetail(selected.id);
      setNotice("Credential rotated. Previous keys are now revoked.");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Credential rotation failed.");
    }
  };

  const handleAddPermission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    try {
      await apiRequest(`/agents/${selected.id}/permissions`, {
        method: "POST",
        body: JSON.stringify({
          action: permAction,
          resource_pattern: permResource,
          effect: permEffect,
          max_risk_allowed: permMaxRisk,
          requires_approval: permApproval,
        }),
      });
      await loadDetail(selected.id);
      setNotice("Scoped agent permission added.");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to add permission.");
    }
  };

  const handleCreateConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/connectors", {
        method: "POST",
        body: JSON.stringify({
          name: connName,
          connector_type: connType,
          endpoint_or_scope: connScope,
        }),
      });
      setConnName("");
      setConnScope("");
      setShowConnectorForm(false);
      await loadList();
      setNotice("Authorized integration connector created.");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to create connector.");
    }
  };

  return (
    <AppShell
      title="Agent Registry & Identity"
      kicker="02 // Cryptographic Identity & Lifecycle"
      actions={
        <button
          type="button"
          onClick={() => setShowRegister(true)}
          className="tm-btn-primary"
        >
          <Plus className="w-4 h-4" />
          Register Agent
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

      {/* One-time API key reveal banner */}
      {revealedKey && (
        <div className="mb-6 tm-panel-elevated p-5 border-l-4 border-l-acid space-y-2">
          <div className="flex items-center justify-between gap-4">
            <span className="tm-kicker text-acid">
              One-Time Agent Credential Issued (Copy Now — Never Shown Again)
            </span>
            <button
              type="button"
              onClick={() => setRevealedKey(null)}
              className="text-xs font-mono text-stone-muted hover:text-stone-warm"
            >
              Dismiss
            </button>
          </div>
          <div className="p-3 bg-[#11120F] border border-obsidian-border font-mono text-xs text-acid break-all select-all">
            {revealedKey}
          </div>
          <p className="text-[11px] text-stone-muted">
            Agents authenticate to <code className="text-stone-warm">POST /api/v1/agent-gateway/act</code> using header{" "}
            <code className="text-stone-warm">X-Agent-Key</code>.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Master List + Connectors (4 cols) */}
        <div className="lg:col-span-4 space-y-6">
          <div className="tm-panel p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-stone-dim absolute left-3 top-2.5" />
              <input
                type="text"
                className="tm-input pl-9"
                placeholder="Search agents by name, slug, team..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                className="tm-input text-xs"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
              >
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="quarantined">Quarantined</option>
                <option value="revoked">Revoked</option>
              </select>
              <select
                className="tm-input text-xs"
                value={envFilter}
                onChange={(e) => setEnvFilter(e.target.value)}
                aria-label="Filter by environment"
              >
                <option value="">All Envs</option>
                <option value="development">Development</option>
                <option value="staging">Staging</option>
                <option value="production">Production</option>
              </select>
            </div>

            {loading ? (
              <div className="p-6 text-center font-mono text-xs text-stone-muted">
                Loading agents...
              </div>
            ) : agents.length === 0 ? (
              <div className="p-6 border border-dashed border-obsidian-border text-center space-y-3">
                <div className="text-xs font-mono text-stone-muted">No agents registered yet.</div>
                <button
                  type="button"
                  onClick={() => setShowRegister(true)}
                  className="tm-btn-primary text-xs"
                >
                  Register First Agent
                </button>
              </div>
            ) : (
              <div className="divide-y divide-obsidian-border border-t border-obsidian-border">
                {agents.map((ag) => (
                  <button
                    key={ag.id}
                    type="button"
                    onClick={() => setSelectedId(ag.id)}
                    className={`w-full text-left p-3 transition-colors ${
                      selectedId === ag.id
                        ? "bg-obsidian-elevated border-l-2 border-l-acid"
                        : "hover:bg-[#1E201A]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm text-stone-warm truncate">
                        {ag.name}
                      </span>
                      <span
                        className={`font-mono text-[10px] uppercase px-1.5 py-0.5 border ${
                          ag.status === "active"
                            ? "border-acid/40 text-acid"
                            : ag.status === "quarantined" || ag.status === "revoked"
                            ? "border-risk-critical/50 text-risk-critical"
                            : "border-risk-warning/50 text-risk-warning"
                        }`}
                      >
                        {ag.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono text-[11px] text-stone-muted mt-1">
                      <span>{ag.environment}</span>
                      <span>Trust: {ag.trust_score.toFixed(0)}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Authorized Integration Connectors */}
          <div className="tm-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="tm-kicker">Integration Connectors</div>
              <button
                type="button"
                onClick={() => setShowConnectorForm((v) => !v)}
                className="font-mono text-[11px] text-acid hover:underline"
              >
                {showConnectorForm ? "Close" : "+ Add"}
              </button>
            </div>
            {showConnectorForm && (
              <form onSubmit={handleCreateConnector} className="space-y-2.5 pt-2 border-t border-obsidian-border">
                <input
                  type="text"
                  required
                  className="tm-input text-xs"
                  placeholder="Connector name (e.g. Staging KV)"
                  value={connName}
                  onChange={(e) => setConnName(e.target.value)}
                />
                <select
                  className="tm-input text-xs"
                  value={connType}
                  onChange={(e) =>
                    setConnType(e.target.value as "sandbox_kv" | "config_flag" | "webhook")
                  }
                >
                  <option value="sandbox_kv">Sandbox KV Store</option>
                  <option value="config_flag">Config Flag Scope</option>
                  <option value="webhook">Authorized Webhook</option>
                </select>
                <input
                  type="text"
                  required
                  className="tm-input text-xs"
                  placeholder="Resource scope (e.g. staging/flags/*)"
                  value={connScope}
                  onChange={(e) => setConnScope(e.target.value)}
                />
                <button type="submit" className="tm-btn-primary w-full text-xs">
                  Save Connector
                </button>
              </form>
            )}
            {connectors.length === 0 ? (
              <p className="text-xs text-stone-muted">
                No external integrations connected yet.
              </p>
            ) : (
              <div className="space-y-2">
                {connectors.map((c) => (
                  <div
                    key={c.id}
                    className="p-2.5 bg-[#141612] border border-obsidian-border flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="text-stone-warm font-medium truncate">{c.name}</div>
                      <div className="font-mono text-[10px] text-stone-muted truncate">
                        {c.connector_type} · {c.endpoint_or_scope}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/connectors/${c.id}/toggle`, { method: "PATCH" });
                        loadList();
                      }}
                      className={`font-mono text-[10px] uppercase px-2 py-0.5 border ${
                        c.is_enabled ? "border-acid/40 text-acid" : "border-obsidian-border text-stone-dim"
                      }`}
                    >
                      {c.is_enabled ? "ON" : "OFF"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Detail Inspector (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          {!selected ? (
            <div className="tm-panel p-12 text-center text-sm text-stone-muted">
              Select an agent from the registry or register a new agent to inspect its cryptographic
              identity, permissions, and trust history.
            </div>
          ) : (
            <>
              {/* Header & Lifecycle Controls */}
              <div className="tm-panel p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <div className="font-mono text-[11px] text-acid uppercase">
                      {selected.agent_type} · {selected.environment}
                    </div>
                    <h2 className="tm-headline text-2xl font-bold mt-1">{selected.name}</h2>
                    <div className="font-mono text-xs text-stone-muted mt-1">
                      ID: {selected.id} · Fingerprint: {selected.identity_fingerprint}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing((v) => !v)}
                      className="tm-btn-secondary text-xs"
                    >
                      {editing ? "Cancel Edit" : "Edit Metadata"}
                    </button>
                    {selected.status !== "active" && selected.status !== "revoked" && (
                      <button
                        type="button"
                        onClick={() =>
                          handleTransitionStatus("active", "Operator reactivated agent.")
                        }
                        className="tm-btn-primary text-xs"
                      >
                        Activate
                      </button>
                    )}
                    {selected.status === "active" && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            open: true,
                            title: `Quarantine ${selected.name}?`,
                            description:
                              "Quarantined agents are immediately blocked from executing any action through the policy engine.",
                            confirmLabel: "Quarantine Agent",
                            onConfirm: async () => {
                              await handleTransitionStatus(
                                "quarantined",
                                "Operator quarantined agent via Registry."
                              );
                              setConfirmState(null);
                            },
                          })
                        }
                        className="tm-btn-danger text-xs"
                      >
                        Quarantine
                      </button>
                    )}
                    {selected.status !== "revoked" && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            open: true,
                            title: `Permanently Revoke ${selected.name}?`,
                            description:
                              "Revoking permanently disables the agent and revokes all active API credentials.",
                            confirmLabel: "Revoke Agent",
                            onConfirm: async () => {
                              await handleTransitionStatus(
                                "revoked",
                                "Permanent revocation issued by operator."
                              );
                              setConfirmState(null);
                            },
                          })
                        }
                        className="tm-btn-danger text-xs"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                </div>

                {editing && (
                  <form
                    onSubmit={handleSaveEdit}
                    className="p-4 bg-[#141612] border border-obsidian-border space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        required
                        className="tm-input"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Agent Name"
                      />
                      <input
                        type="text"
                        className="tm-input"
                        value={editTeam}
                        onChange={(e) => setEditTeam(e.target.value)}
                        placeholder="Owner Team"
                      />
                      <select
                        className="tm-input"
                        value={editEnv}
                        onChange={(e) =>
                          setEditEnv(e.target.value as "development" | "staging" | "production")
                        }
                      >
                        <option value="development">Development</option>
                        <option value="staging">Staging</option>
                        <option value="production">Production</option>
                      </select>
                    </div>
                    <textarea
                      className="tm-input"
                      rows={2}
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      placeholder="Operational purpose..."
                    />
                    <button type="submit" className="tm-btn-primary text-xs">
                      Save Changes
                    </button>
                  </form>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-obsidian-border">
                  <div>
                    <div className="tm-kicker text-[10px]">Trust Score</div>
                    <div className="font-mono text-2xl font-bold text-acid mt-1">
                      {selected.trust_score.toFixed(1)} / 100
                    </div>
                  </div>
                  <div>
                    <div className="tm-kicker text-[10px]">Owner Team</div>
                    <div className="text-sm text-stone-warm mt-1">
                      {selected.owner_team || "Unassigned"}
                    </div>
                  </div>
                  <div>
                    <div className="tm-kicker text-[10px]">Last Seen</div>
                    <div className="font-mono text-xs text-stone-muted mt-1">
                      {selected.last_seen_at
                        ? new Date(selected.last_seen_at).toLocaleString()
                        : "Never connected"}
                    </div>
                  </div>
                </div>
              </div>

              {/* Credentials & Public Key */}
              <div className="tm-panel p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="tm-kicker">API Credentials &amp; Ed25519 Identity</div>
                  <button
                    type="button"
                    onClick={handleRotateKey}
                    disabled={selected.status === "revoked"}
                    className="tm-btn-secondary text-xs"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Rotate Key
                  </button>
                </div>

                <div className="space-y-2">
                  {selected.credentials.map((c) => (
                    <div
                      key={c.id}
                      className="p-3 bg-[#141612] border border-obsidian-border flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
                    >
                      <div className="flex items-center gap-2.5">
                        <KeyRound className="w-3.5 h-3.5 text-acid" />
                        <span className="text-stone-warm">{c.key_prefix}••••••••</span>
                        <span className="text-stone-muted">({c.label})</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className={c.is_active ? "text-acid" : "text-risk-critical"}>
                          {c.is_active ? "ACTIVE" : "REVOKED"}
                        </span>
                        {c.is_active && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                open: true,
                                title: `Revoke credential ${c.key_prefix}?`,
                                description:
                                  "Any external agent using this API key will fail authentication immediately.",
                                confirmLabel: "Revoke Key",
                                onConfirm: async () => {
                                  await apiRequest(
                                    `/agents/${selected.id}/credentials/${c.id}`,
                                    { method: "DELETE" }
                                  );
                                  await loadDetail(selected.id);
                                  setConfirmState(null);
                                },
                              })
                            }
                            className="text-risk-critical hover:underline"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <details className="text-xs">
                  <summary className="cursor-pointer font-mono text-stone-muted hover:text-stone-warm">
                    Inspect Ed25519 Public Key PEM
                  </summary>
                  <pre className="mt-2 p-3 bg-[#11120F] border border-obsidian-border font-mono text-[11px] text-stone-muted overflow-x-auto">
                    {selected.public_key_pem}
                  </pre>
                </details>

                <details className="text-xs">
                  <summary className="cursor-pointer font-mono text-acid hover:underline">
                    Agent Gateway SDK &amp; cURL Integration Snippet
                  </summary>
                  <pre className="mt-2 p-3 bg-[#11120F] border border-obsidian-border font-mono text-[11px] text-stone-warm overflow-x-auto">{`curl -X POST http://localhost:3000/api/v1/agent-gateway/act \\
  -H "Content-Type: application/json" \\
  -H "X-Agent-Key: <${selected.credentials[0]?.key_prefix || "tm_agt_..."}>" \\
  -d '{
    "action_type": "sandbox_kv_write",
    "resource": "${selected.environment}/flags/demo",
    "intent_summary": "Update runtime configuration flag",
    "parameters_json": {"enabled": true}
  }'`}</pre>
                </details>
              </div>

              {/* Scoped Permissions */}
              <div className="tm-panel p-6 space-y-4">
                <div className="tm-kicker">Scoped Agent Permissions</div>
                <form
                  onSubmit={handleAddPermission}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                >
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-mono text-stone-muted mb-1">
                      Action
                    </label>
                    <input
                      type="text"
                      required
                      className="tm-input text-xs"
                      value={permAction}
                      onChange={(e) => setPermAction(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-mono text-stone-muted mb-1">
                      Resource Pattern
                    </label>
                    <input
                      type="text"
                      required
                      className="tm-input text-xs"
                      value={permResource}
                      onChange={(e) => setPermResource(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-mono text-stone-muted mb-1">
                      Effect
                    </label>
                    <select
                      className="tm-input text-xs"
                      value={permEffect}
                      onChange={(e) => setPermEffect(e.target.value as "allow" | "deny")}
                    >
                      <option value="allow">allow</option>
                      <option value="deny">deny</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-mono text-stone-muted mb-1">
                      Max Risk
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      className="tm-input text-xs"
                      value={permMaxRisk}
                      onChange={(e) => setPermMaxRisk(Number(e.target.value))}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button type="submit" className="tm-btn-primary w-full text-xs">
                      Add Rule
                    </button>
                  </div>
                  <label className="sm:col-span-12 inline-flex items-center gap-2 text-xs text-stone-muted">
                    <input
                      type="checkbox"
                      checked={permApproval}
                      onChange={(e) => setPermApproval(e.target.checked)}
                    />
                    Require human approval even if risk is below threshold
                  </label>
                </form>

                {selected.permissions.length === 0 ? (
                  <div className="text-xs font-mono text-stone-muted">
                    No direct agent permission overrides configured. Organization policies govern
                    this agent.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {selected.permissions.map((p) => (
                      <div
                        key={p.id}
                        className="p-2.5 bg-[#141612] border border-obsidian-border flex items-center justify-between gap-2 text-xs font-mono"
                      >
                        <div>
                          <span className={p.effect === "allow" ? "text-acid" : "text-risk-critical"}>
                            {p.effect.toUpperCase()}
                          </span>{" "}
                          <span className="text-stone-warm">{p.action}</span> on{" "}
                          <span className="text-stone-muted">{p.resource_pattern}</span> (max risk{" "}
                          {p.max_risk_allowed}
                          {p.requires_approval ? ", approval required" : ""})
                        </div>
                        <button
                          type="button"
                          aria-label="Remove permission"
                          onClick={async () => {
                            await apiRequest(`/agents/${selected.id}/permissions/${p.id}`, {
                              method: "DELETE",
                            });
                            loadDetail(selected.id);
                          }}
                          className="text-stone-muted hover:text-risk-critical"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Trust History & Recent Activity */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="tm-panel p-5 space-y-3">
                  <div className="tm-kicker">Trust Score History</div>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {selected.trust_history.map((th) => (
                      <div
                        key={th.id}
                        className="p-2.5 bg-[#141612] border border-obsidian-border text-xs"
                      >
                        <div className="flex justify-between font-mono">
                          <span className="text-stone-warm">
                            {th.previous_score} → {th.new_score}
                          </span>
                          <span className="text-stone-dim">
                            {new Date(th.created_at).toLocaleDateString()}
                          </span>
                        </div>
                        <div className="text-stone-muted mt-1">{th.reason}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="tm-panel p-5 space-y-3">
                  <div className="tm-kicker">Recent Agent Actions</div>
                  {activity.length === 0 ? (
                    <div className="text-xs font-mono text-stone-muted">
                      No actions evaluated for this agent yet.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {activity.map((act) => (
                        <div
                          key={act.id}
                          className="p-2.5 bg-[#141612] border border-obsidian-border text-xs font-mono"
                        >
                          <div className="flex justify-between">
                            <span className="text-stone-warm">{act.action_type}</span>
                            <span
                              className={
                                act.decision === "allow"
                                  ? "text-acid"
                                  : act.decision === "require_approval"
                                  ? "text-risk-warning"
                                  : "text-risk-critical"
                              }
                            >
                              {act.decision.toUpperCase()}
                            </span>
                          </div>
                          <div className="text-stone-muted truncate mt-0.5">{act.resource}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Register Agent Modal */}
      {showRegister && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="tm-panel-elevated w-full max-w-lg p-6 space-y-4">
            <div className="tm-kicker text-acid">Issue Verifiable Agent Identity</div>
            <h3 className="tm-headline text-xl font-semibold">Register AI Agent</h3>
            <form onSubmit={handleRegister} className="space-y-3">
              <div>
                <label className="block tm-kicker mb-1">Agent Name</label>
                <input
                  type="text"
                  required
                  className="tm-input"
                  placeholder="e.g. DeployBot-EU"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block tm-kicker mb-1">Agent Role / Type</label>
                  <input
                    type="text"
                    required
                    className="tm-input"
                    value={newType}
                    onChange={(e) => setNewType(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block tm-kicker mb-1">Environment</label>
                  <select
                    className="tm-input"
                    value={newEnv}
                    onChange={(e) =>
                      setNewEnv(e.target.value as "development" | "staging" | "production")
                    }
                  >
                    <option value="development">Development</option>
                    <option value="staging">Staging</option>
                    <option value="production">Production</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block tm-kicker mb-1">Owner Team</label>
                <input
                  type="text"
                  className="tm-input"
                  placeholder="Platform Security"
                  value={newTeam}
                  onChange={(e) => setNewTeam(e.target.value)}
                />
              </div>
              <div>
                <label className="block tm-kicker mb-1">Description</label>
                <textarea
                  className="tm-input"
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRegister(false)}
                  className="tm-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="tm-btn-primary">
                  {submitting ? "Generating Keypair..." : "Register & Issue Key"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
