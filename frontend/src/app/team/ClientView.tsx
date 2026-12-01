"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, ShieldAlert, UserPlus, Users } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiRequest, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { User } from "@/lib/types";

export default function TeamAccessPage() {
  const { user } = useAuth();
  const [members, setMembers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "security_operator" | "auditor" | "viewer">(
    "security_operator"
  );
  const [submitting, setSubmitting] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);

  const canManageTeam = user?.role === "admin";
  const canViewTeam = user && ["admin", "security_operator", "auditor"].includes(user.role);

  const loadTeam = useCallback(async () => {
    if (!canViewTeam) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await apiRequest<User[]>("/auth/team");
      setMembers(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to load team directory.");
    } finally {
      setLoading(false);
    }
  }, [canViewTeam]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await apiRequest<User>("/auth/team", {
        method: "POST",
        body: JSON.stringify({
          email,
          full_name: fullName,
          password,
          role,
        }),
      });
      setEmail("");
      setFullName("");
      setPassword("");
      setNotice("Team operator provisioned and logged to Evidence Vault.");
      await loadTeam();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to provision member.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateMember = async (memberId: string, patch: { role?: string; is_active?: boolean }) => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest<User>(`/auth/team/${memberId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setNotice("Member access updated.");
      await loadTeam();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Failed to update member.");
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setPwSaving(true);
    try {
      await apiRequest("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setNotice("Password updated and all other active sessions revoked.");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Password update failed.");
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <AppShell title="Team & Access Control" kicker="RBAC Operators & Security Credentials">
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
        {/* Left: Team Directory (7 cols) */}
        <section className="lg:col-span-7 tm-panel p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-acid" />
            <div className="tm-kicker">Organization Operators</div>
          </div>

          {!canViewTeam ? (
            <div className="p-6 border border-dashed border-obsidian-border text-xs font-mono text-stone-muted">
              Your current role ({user?.role}) does not include directory visibility.
            </div>
          ) : loading ? (
            <div className="p-6 text-xs font-mono text-stone-muted">Loading team members...</div>
          ) : (
            <div className="space-y-3">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="p-4 bg-[#141612] border border-obsidian-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-stone-warm">
                      {m.full_name}{" "}
                      {m.id === user?.id && (
                        <span className="font-mono text-[10px] text-acid ml-1">(YOU)</span>
                      )}
                    </div>
                    <div className="font-mono text-xs text-stone-muted">{m.email}</div>
                    <div className="font-mono text-[10px] text-stone-dim mt-1">
                      Last login:{" "}
                      {m.last_login_at
                        ? new Date(m.last_login_at).toLocaleString()
                        : "Never signed in"}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {canManageTeam ? (
                      <>
                        <select
                          aria-label={`Role for ${m.email}`}
                          className="tm-input text-xs w-40 py-1.5"
                          value={m.role}
                          onChange={(e) => handleUpdateMember(m.id, { role: e.target.value })}
                        >
                          <option value="admin">admin</option>
                          <option value="security_operator">security_operator</option>
                          <option value="auditor">auditor</option>
                          <option value="viewer">viewer</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateMember(m.id, { is_active: !m.is_active })
                          }
                          className={`font-mono text-[11px] uppercase px-2.5 py-1.5 border ${
                            m.is_active
                              ? "border-acid/40 text-acid"
                              : "border-risk-critical/40 text-risk-critical"
                          }`}
                        >
                          {m.is_active ? "Active" : "Disabled"}
                        </button>
                      </>
                    ) : (
                      <span className="font-mono text-xs uppercase px-2 py-1 border border-obsidian-border text-stone-warm">
                        {m.role}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Provision Member (Admin) + Change Password (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {canManageTeam && (
            <section className="tm-panel p-6 space-y-4">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-acid" />
                <div className="tm-kicker">Provision Organization Operator</div>
              </div>
              <form onSubmit={handleAddMember} className="space-y-3">
                <div>
                  <label className="block tm-kicker mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    className="tm-input"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block tm-kicker mb-1">Work Email</label>
                  <input
                    type="email"
                    required
                    className="tm-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block tm-kicker mb-1">Role</label>
                    <select
                      className="tm-input"
                      value={role}
                      onChange={(e) =>
                        setRole(
                          e.target.value as
                            | "admin"
                            | "security_operator"
                            | "auditor"
                            | "viewer"
                        )
                      }
                    >
                      <option value="security_operator">security_operator</option>
                      <option value="auditor">auditor</option>
                      <option value="viewer">viewer</option>
                      <option value="admin">admin</option>
                    </select>
                  </div>
                  <div>
                    <label className="block tm-kicker mb-1">Initial Password</label>
                    <input
                      type="password"
                      required
                      minLength={10}
                      className="tm-input"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                </div>
                <button type="submit" disabled={submitting} className="tm-btn-primary w-full">
                  {submitting ? "Provisioning..." : "Create Operator Account"}
                </button>
              </form>
            </section>
          )}

          <section className="tm-panel p-6 space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-ember" />
              <div className="tm-kicker">Rotate Your Password</div>
            </div>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label className="block tm-kicker mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  className="tm-input"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>
              <div>
                <label className="block tm-kicker mb-1">New Password (min 10 chars)</label>
                <input
                  type="password"
                  required
                  minLength={10}
                  className="tm-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <button type="submit" disabled={pwSaving} className="tm-btn-secondary w-full">
                {pwSaving ? "Updating..." : "Update Password & Revoke Other Sessions"}
              </button>
            </form>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
