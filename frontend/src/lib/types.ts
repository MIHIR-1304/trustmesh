export interface Organization {
  id: string;
  name: string;
  slug: string;
  industry: string | null;
  security_tier: "strict" | "balanced" | "permissive";
  onboarding_completed: boolean;
  created_at: string;
}

export interface User {
  id: string;
  organization_id: string;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
  created_at: string;
  last_login_at: string | null;
}

export interface AuthSession {
  user: User;
  organization: Organization;
  csrf_token: string;
}

export interface AgentCredential {
  id: string;
  label: string;
  key_prefix: string;
  is_active: boolean;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
}

export interface AgentPermission {
  id: string;
  agent_id: string;
  action: string;
  resource_pattern: string;
  effect: "allow" | "deny";
  max_risk_allowed: number;
  requires_approval: boolean;
  created_at: string;
}

export interface AgentTrustHistory {
  id: string;
  previous_score: number;
  new_score: number;
  reason: string;
  actor: string;
  created_at: string;
}

export interface Agent {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  agent_type: string;
  description: string | null;
  owner_team: string | null;
  environment: "development" | "staging" | "production";
  status: "pending" | "active" | "suspended" | "quarantined" | "revoked";
  trust_score: number;
  identity_fingerprint: string;
  public_key_pem: string;
  metadata_json: Record<string, unknown>;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AgentDetail extends Agent {
  credentials: AgentCredential[];
  permissions: AgentPermission[];
  trust_history: AgentTrustHistory[];
}

export interface Connector {
  id: string;
  organization_id: string;
  name: string;
  connector_type: "sandbox_kv" | "config_flag" | "webhook";
  endpoint_or_scope: string;
  is_enabled: boolean;
  config_json: Record<string, unknown>;
  created_at: string;
}

export interface Policy {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  effect: "allow" | "deny" | "require_approval";
  priority: number;
  enabled: boolean;
  version: number;
  agent_roles: string[];
  environments: string[];
  actions: string[];
  resource_patterns: string[];
  conditions: {
    min_trust_score?: number;
    max_risk_score?: number;
    blocked_keywords?: string[];
    allowed_hours_utc?: number[];
    require_parameter_keys?: string[];
  };
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface PolicyVersion {
  id: string;
  policy_id: string;
  version_number: number;
  snapshot_json: Record<string, unknown>;
  change_summary: string;
  changed_by: string;
  created_at: string;
}

export interface PolicyConflict {
  policy_a_id: string;
  policy_a_name: string;
  policy_b_id: string;
  policy_b_name: string;
  overlap_actions: string[];
  overlap_resources: string[];
  conflict_type: string;
  explanation: string;
}

export interface ActionRequest {
  id: string;
  organization_id: string;
  agent_id: string;
  action_type: string;
  resource: string;
  intent_summary: string;
  parameters_json: Record<string, unknown>;
  context_json: Record<string, unknown>;
  classified_category: string;
  suspicious_signals: string[];
  decision: "allow" | "require_approval" | "deny";
  decision_reason: string;
  matched_policy_ids: string[];
  evaluation_trace: Array<Record<string, unknown>>;
  submitted_via: string;
  created_at: string;
}

export interface RiskFactor {
  factor: string;
  rule_id: string;
  weight: number;
  evidence: string;
}

export interface RiskAssessment {
  id: string;
  organization_id: string;
  agent_id: string;
  action_request_id: string;
  score: number;
  severity: "low" | "medium" | "high" | "critical";
  factors_json: RiskFactor[];
  correlations_json: string[];
  explanation: string;
  created_at: string;
}

export interface ExecutionRecord {
  id: string;
  organization_id: string;
  action_request_id: string;
  agent_id: string;
  status: "awaiting_approval" | "approved" | "denied" | "executed" | "failed" | "rolled_back";
  reversible: boolean;
  before_state_json: Record<string, unknown> | null;
  after_state_json: Record<string, unknown> | null;
  result_message: string | null;
  reviewed_by: string | null;
  review_note: string | null;
  reviewed_at: string | null;
  executed_at: string | null;
  rolled_back_at: string | null;
  created_at: string;
}

export interface ExecutionBundle {
  execution: ExecutionRecord;
  action_type: string | null;
  resource: string | null;
  intent_summary: string | null;
  agent_name: string | null;
  agent_status: string | null;
}

export interface SimulationScenario {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  agent_id: string | null;
  hypothetical_agent_json: Record<string, unknown>;
  action_type: string;
  resource: string;
  intent_summary: string;
  parameters_json: Record<string, unknown>;
  policy_overrides_json: Array<Record<string, unknown>>;
  created_by: string;
  created_at: string;
}

export interface SimulationRun {
  id: string;
  organization_id: string;
  scenario_id: string | null;
  baseline_decision: string;
  simulated_decision: string;
  baseline_risk_score: number;
  simulated_risk_score: number;
  conflicts_detected: PolicyConflict[];
  impact_summary: string;
  execution_trace: Array<Record<string, unknown>>;
  isolated_environment: boolean;
  created_by: string;
  created_at: string;
}

export interface AuditEvent {
  id: string;
  organization_id: string;
  sequence_num: number;
  agent_id: string | null;
  actor: string;
  event_type: string;
  severity: "info" | "warning" | "critical";
  summary: string;
  payload_json: Record<string, unknown>;
  prev_hash: string;
  event_hash: string;
  created_at: string;
}

export interface AuditVerifyResult {
  total_events: number;
  valid: boolean;
  broken_at_sequence: number | null;
  reason: string;
  storage_guarantee_note: string;
}

export interface DashboardOverview {
  has_data: boolean;
  posture_score: number | null;
  counts: {
    registered_agents: number;
    active_agents: number;
    quarantined_agents: number;
    active_operator_sessions: number;
    configured_policies: number;
    enabled_policies: number;
    configured_connectors: number;
    pending_approvals: number;
    critical_events: number;
    total_actions_evaluated: number;
    total_audit_events: number;
  };
  risk_distribution: {
    low: number;
    medium: number;
    high: number;
    critical: number;
  };
  decision_breakdown: {
    allow: number;
    require_approval: number;
    deny: number;
  };
  policy_violation_trends: Array<{
    date: string;
    allow: number;
    require_approval: number;
    deny: number;
  }>;
  recent_decisions: Array<{
    id: string;
    agent_id: string;
    agent_name: string;
    action_type: string;
    resource: string;
    decision: string;
    decision_reason: string;
    risk_score: number | null;
    severity: string | null;
    created_at: string;
  }>;
  activity_timeline: Array<{
    id: string;
    agent_name: string;
    action_type: string;
    category: string;
    decision: string;
    submitted_via: string;
    created_at: string;
  }>;
  onboarding: {
    organization_configured: boolean;
    agent_registered: boolean;
    policy_created: boolean;
    connector_connected: boolean;
    action_evaluated: boolean;
    onboarding_completed: boolean;
  };
}
