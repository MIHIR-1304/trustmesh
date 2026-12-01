"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Download, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiRequest, ApiError } from "@/lib/api";
import type { AuditEvent, AuditVerifyResult } from "@/lib/types";

export default function EvidenceVaultPage() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [verify, setVerify] = useState<AuditVerifyResult | null>(null);
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState("");
  const [selected, setSelected] = useState<AuditEvent | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    try {
      setError(null);
      const qs = new URLSearchParams();
      if (search) qs.set("search", search);
      if (severity) qs.set("severity", severity);
      const list = await apiRequest<AuditEvent[]>(`/vault/events?${qs.toString()}`);
      setEvents(list);
      if (list.length > 0 && !selected) {
        setSelected(list[0]);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to load Evidence Vault.");
    }
  }, [search, severity, selected]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const handleVerify = async () => {
    setVerifying(true);
    setError(null);
    try {
      const res = await apiRequest<AuditVerifyResult>("/vault/verify");
      setVerify(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Integrity verification failed.");
    } finally {
      setVerifying(false);
    }
  };

  const handleExport = async (fmt: "json" | "csv") => {
    try {
      if (fmt === "csv") {
        const csv = await apiRequest<string>("/vault/export?format=csv");
        const blob = new Blob([csv], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "trustmesh-evidence-vault.csv";
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const json = await apiRequest<Record<string, unknown>>("/vault/export?format=json");
        const blob = new Blob([JSON.stringify(json, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "trustmesh-evidence-vault.json";
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Export failed.");
    }
  };

  return (
    <AppShell
      title="Evidence Vault"
      kicker="08 // Tamper-Evident Cryptographic Audit Ledger"
      actions={
        <>
          <button type="button" onClick={() => handleExport("csv")} className="tm-btn-secondary">
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button type="button" onClick={() => handleExport("json")} className="tm-btn-secondary">
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={handleVerify}
            disabled={verifying}
            className="tm-btn-primary"
          >
            <ShieldCheck className="w-4 h-4" />
            {verifying ? "Verifying Chain..." : "Verify Chain Integrity"}
          </button>
        </>
      }
    >
      {error && (
        <div className="mb-4 p-3 border border-risk-critical/50 bg-risk-critical/10 text-xs text-[#f8928c] flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Integrity Verification Banner + Architectural Distinction Note */}
      <div className="mb-6 tm-panel p-5 border-l-4 border-l-acid space-y-2">
        {verify ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-xs">
              {verify.valid ? (
                <CheckCircle2 className="w-4 h-4 text-acid" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-risk-critical" />
              )}
              <span className={verify.valid ? "text-acid" : "text-risk-critical"}>
                {verify.valid ? "CHAIN INTEGRITY VERIFIED" : "CHAIN TAMPERING DETECTED"}
              </span>
              <span className="text-stone-warm">— {verify.reason}</span>
            </div>
            <span className="font-mono text-[11px] text-stone-muted">
              {verify.total_events} records checked
            </span>
          </div>
        ) : (
          <div className="font-mono text-xs text-stone-warm">
            Click &ldquo;Verify Chain Integrity&rdquo; to recompute SHA-256 links from genesis to
            the latest record.
          </div>
        )}
        <p className="text-[11px] text-stone-muted leading-relaxed">
          <strong className="text-stone-warm">Tamper-Evident vs. Immutable Storage:</strong>{" "}
          This vault maintains sequential SHA-256 hash chaining across append-only database
          records so any retroactive modification invalidates downstream hashes. For true WORM
          immutability against privileged database administrators, export or replicate chain heads
          to external append-only object storage.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Searchable Audit Stream (7 cols) */}
        <section className="lg:col-span-7 tm-panel p-5 space-y-4">
          <div className="flex flex-wrap gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-stone-dim absolute left-3 top-2.5" />
              <input
                type="text"
                className="tm-input pl-9 text-xs"
                placeholder="Search actor, summary, event type, or SHA-256 hash..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="tm-input text-xs w-36"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
            >
              <option value="">All Severities</option>
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </select>
          </div>

          {events.length === 0 ? (
            <div className="p-8 border border-dashed border-obsidian-border text-center text-xs font-mono text-stone-muted">
              No audit records match the current filter.
            </div>
          ) : (
            <div className="space-y-2 max-h-[600px] overflow-y-auto">
              {events.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setSelected(ev)}
                  className={`w-full text-left p-3 border transition-colors ${
                    selected?.id === ev.id
                      ? "bg-obsidian-elevated border-acid"
                      : "bg-[#141612] border-obsidian-border hover:bg-[#1C1E18]"
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="text-acid">
                      #{ev.sequence_num} · {ev.event_type}
                    </span>
                    <span
                      className={
                        ev.severity === "critical"
                          ? "text-risk-critical uppercase"
                          : ev.severity === "warning"
                          ? "text-risk-warning uppercase"
                          : "text-stone-dim uppercase"
                      }
                    >
                      {ev.severity}
                    </span>
                  </div>
                  <div className="text-xs text-stone-warm mt-1">{ev.summary}</div>
                  <div className="flex justify-between font-mono text-[10px] text-stone-muted mt-1.5">
                    <span>{ev.actor}</span>
                    <span>{ev.event_hash.slice(0, 16)}…</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Right: Cryptographic Record Inspector (5 cols) */}
        <section className="lg:col-span-5 tm-panel p-6 space-y-4">
          <div className="tm-kicker">Cryptographic Record Evidence</div>
          {!selected ? (
            <div className="text-xs font-mono text-stone-muted">
              Select an audit event to inspect its hash chain link and full payload.
            </div>
          ) : (
            <div className="space-y-3 font-mono text-xs">
              <div className="p-3 bg-[#141612] border border-obsidian-border space-y-1">
                <div className="text-[10px] text-stone-muted">SEQUENCE / EVENT ID</div>
                <div className="text-stone-warm">
                  #{selected.sequence_num} · {selected.id}
                </div>
              </div>
              <div className="p-3 bg-[#141612] border border-obsidian-border space-y-1">
                <div className="text-[10px] text-stone-muted">PREVIOUS HASH</div>
                <div className="text-stone-muted break-all">{selected.prev_hash}</div>
              </div>
              <div className="p-3 bg-[#141612] border border-acid/40 space-y-1">
                <div className="text-[10px] text-acid">EVENT SHA-256 HASH</div>
                <div className="text-acid break-all">{selected.event_hash}</div>
              </div>
              <div>
                <div className="text-[10px] text-stone-muted mb-1">CANONICAL PAYLOAD</div>
                <pre className="p-3 bg-[#11120F] border border-obsidian-border text-[11px] text-stone-warm overflow-x-auto max-h-72">
                  {JSON.stringify(selected.payload_json, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
