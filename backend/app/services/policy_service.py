from __future__ import annotations

from datetime import datetime, timezone
from fnmatch import fnmatch
import json
from typing import Any

from app.models.agent import AgentPermission
from app.models.policy import Policy
from app.schemas.policy import PolicyConflictOut


def _matches_list(value: str, patterns: list[str]) -> bool:
    if not patterns:
        return True
    v = value.lower()
    return any(fnmatch(v, p.lower()) or p == "*" for p in patterns)


def evaluate_policies(
    *,
    policies: list[Policy],
    agent_permissions: list[AgentPermission],
    agent_status: str,
    agent_type: str,
    environment: str,
    trust_score: float,
    action_type: str,
    resource: str,
    intent_summary: str,
    parameters: dict[str, Any],
    estimated_risk: float,
    now_utc: datetime | None = None,
) -> tuple[str, str, list[str], list[dict[str, Any]]]:
    """Deterministic ABAC + RBAC policy evaluation engine.

    Order of enforcement:
    1. Non-active agent lifecycle states (quarantined / suspended / revoked / pending) are hard-denied.
    2. Explicit agent-level DENY permissions reject immediately.
    3. Organization policies sorted by ascending `priority` (lower number = higher precedence).
       First matching DENY immediately denies; matching REQUIRE_APPROVAL escalates;
       matching ALLOW permits unless overridden by a higher-precedence rule or risk gate.
    4. If no policy matches, fail-closed default depends on explicit agent ALLOW permissions or
       denies by zero-trust default ("NEVER TRUST AN ACTION JUST BECAUSE AN AUTHENTICATED AGENT REQUESTED IT").
    """
    trace: list[dict[str, Any]] = []
    matched_ids: list[str] = []
    current_hour = (now_utc or datetime.now(timezone.utc)).hour

    # 1. Agent lifecycle gate
    if agent_status != "active":
        trace.append(
            {
                "stage": "lifecycle_gate",
                "matched": True,
                "result": "deny",
                "detail": f"Agent status is '{agent_status}'; only 'active' agents may act.",
            }
        )
        return (
            "deny",
            f"Denied by lifecycle boundary: agent status is '{agent_status}'.",
            [],
            trace,
        )

    # 2. Agent-level permission rules
    agent_allow_match: AgentPermission | None = None
    for perm in agent_permissions:
        action_ok = fnmatch(action_type.lower(), perm.action.lower()) or perm.action == "*"
        res_ok = fnmatch(resource.lower(), perm.resource_pattern.lower()) or perm.resource_pattern == "*"
        if action_ok and res_ok:
            if perm.effect == "deny":
                trace.append(
                    {
                        "stage": "agent_permission",
                        "permission_id": perm.id,
                        "matched": True,
                        "result": "deny",
                        "detail": f"Explicit agent deny rule ({perm.action} on {perm.resource_pattern}).",
                    }
                )
                return (
                    "deny",
                    f"Denied by explicit agent permission restriction on '{perm.resource_pattern}'.",
                    [],
                    trace,
                )
            agent_allow_match = perm

    # 3. Evaluate enabled policies sorted by priority ASC, then restrictiveness (deny > require_approval > allow)
    effect_rank = {"deny": 0, "require_approval": 1, "allow": 2}
    ordered = sorted(
        (p for p in policies if p.enabled),
        key=lambda p: (p.priority, effect_rank.get(p.effect, 3), p.created_at),
    )
    winning_policy: Policy | None = None

    haystack = f"{intent_summary} {json.dumps(parameters, sort_keys=True)}".lower()

    for pol in ordered:
        role_ok = _matches_list(agent_type, pol.agent_roles)
        env_ok = _matches_list(environment, pol.environments)
        act_ok = _matches_list(action_type, pol.actions)
        res_ok = _matches_list(resource, pol.resource_patterns)

        if not (role_ok and env_ok and act_ok and res_ok):
            trace.append(
                {
                    "stage": "policy",
                    "policy_id": pol.id,
                    "policy_name": pol.name,
                    "priority": pol.priority,
                    "matched": False,
                    "result": "skip",
                    "detail": (
                        f"Scope mismatch (role={role_ok}, env={env_ok}, action={act_ok}, resource={res_ok})."
                    ),
                }
            )
            continue

        conds = pol.conditions or {}
        condition_failures: list[str] = []

        min_trust = conds.get("min_trust_score")
        if min_trust is not None and trust_score < float(min_trust):
            condition_failures.append(f"trust_score {trust_score:.1f} < min {min_trust}")

        max_risk = conds.get("max_risk_score")
        if max_risk is not None and estimated_risk > float(max_risk):
            condition_failures.append(f"risk_score {estimated_risk:.1f} > max {max_risk}")

        blocked_kws = conds.get("blocked_keywords") or []
        hit_kws = [kw for kw in blocked_kws if str(kw).lower() in haystack]
        if hit_kws:
            condition_failures.append(f"blocked keyword(s) detected: {', '.join(hit_kws)}")

        allowed_hours = conds.get("allowed_hours_utc")
        if allowed_hours and current_hour not in allowed_hours:
            condition_failures.append(f"UTC hour {current_hour} outside allowed window {allowed_hours}")

        req_keys = conds.get("require_parameter_keys") or []
        missing_keys = [k for k in req_keys if k not in parameters]
        if missing_keys:
            condition_failures.append(f"missing required parameter keys: {', '.join(missing_keys)}")

        # For 'allow' policies, failing conditions means the allow rule does NOT grant access.
        # For 'deny' / 'require_approval' policies, matching scope applies directly unless condition-gated.
        if pol.effect == "allow" and condition_failures:
            trace.append(
                {
                    "stage": "policy",
                    "policy_id": pol.id,
                    "policy_name": pol.name,
                    "priority": pol.priority,
                    "matched": False,
                    "result": "condition_failed",
                    "detail": "; ".join(condition_failures),
                }
            )
            continue

        matched_ids.append(pol.id)
        trace.append(
            {
                "stage": "policy",
                "policy_id": pol.id,
                "policy_name": pol.name,
                "priority": pol.priority,
                "matched": True,
                "result": pol.effect,
                "detail": (
                    f"Matched policy '{pol.name}' (effect={pol.effect}, priority={pol.priority})"
                    + (f"; notes: {', '.join(condition_failures)}" if condition_failures else ".")
                ),
            }
        )

        winning_policy = pol
        break

    if winning_policy is not None:
        if winning_policy.effect == "deny":
            return (
                "deny",
                f"Denied by policy '{winning_policy.name}' (priority {winning_policy.priority}).",
                matched_ids,
                trace,
            )
        if winning_policy.effect == "require_approval":
            return (
                "require_approval",
                f"Human approval required by policy '{winning_policy.name}' (priority {winning_policy.priority}).",
                matched_ids,
                trace,
            )
        if agent_allow_match and agent_allow_match.requires_approval:
            return (
                "require_approval",
                f"Policy '{winning_policy.name}' matched, escalated to approval by agent permission constraint.",
                matched_ids,
                trace,
            )
        if agent_allow_match and estimated_risk > agent_allow_match.max_risk_allowed:
            return (
                "require_approval",
                f"Risk score {estimated_risk:.1f} exceeds agent max_risk_allowed ({agent_allow_match.max_risk_allowed}).",
                matched_ids,
                trace,
            )
        return (
            "allow",
            f"Allowed by policy '{winning_policy.name}' (priority {winning_policy.priority}).",
            matched_ids,
            trace,
        )

    # 4. If agent has explicit permission with no blocking policy
    if agent_allow_match is not None:
        if agent_allow_match.requires_approval or estimated_risk > agent_allow_match.max_risk_allowed:
            return (
                "require_approval",
                "Agent permission matched but requires human review due to approval flag or risk ceiling.",
                matched_ids,
                trace,
            )
        trace.append(
            {
                "stage": "agent_permission",
                "permission_id": agent_allow_match.id,
                "matched": True,
                "result": "allow",
                "detail": f"Granted by scoped agent permission ({agent_allow_match.action} on {agent_allow_match.resource_pattern}).",
            }
        )
        return (
            "allow",
            f"Allowed by scoped agent permission '{agent_allow_match.action}' on '{agent_allow_match.resource_pattern}'.",
            matched_ids,
            trace,
        )

    # Zero-trust default deny
    trace.append(
        {
            "stage": "zero_trust_default",
            "matched": True,
            "result": "deny",
            "detail": "No matching allow policy or scoped agent permission exists; zero-trust default denies.",
        }
    )
    return (
        "deny",
        "Zero-trust default deny: no active policy or scoped permission authorizes this action.",
        matched_ids,
        trace,
    )


def _patterns_overlap(list_a: list[str], list_b: list[str]) -> list[str]:
    overlaps: list[str] = []
    for a in list_a:
        for b in list_b:
            if a == "*" or b == "*" or fnmatch(a.lower(), b.lower()) or fnmatch(b.lower(), a.lower()):
                overlaps.append(f"{a} <-> {b}")
    return sorted(set(overlaps))


def detect_policy_conflicts(policies: list[Policy]) -> list[PolicyConflictOut]:
    active = [p for p in policies if p.enabled]
    conflicts: list[PolicyConflictOut] = []
    for i in range(len(active)):
        for j in range(i + 1, len(active)):
            a, b = active[i], active[j]
            if a.effect == b.effect:
                continue
            act_overlap = _patterns_overlap(a.actions, b.actions)
            res_overlap = _patterns_overlap(a.resource_patterns, b.resource_patterns)
            if not (act_overlap and res_overlap):
                continue

            env_overlap = (
                not a.environments
                or not b.environments
                or bool(set(a.environments) & set(b.environments))
            )
            role_overlap = (
                not a.agent_roles
                or not b.agent_roles
                or bool(set(a.agent_roles) & set(b.agent_roles))
            )
            if env_overlap and role_overlap:
                conflict_type = (
                    "equal_priority_ambiguity"
                    if a.priority == b.priority
                    else "overlapping_opposite_effects"
                )
                conflicts.append(
                    PolicyConflictOut(
                        policy_a_id=a.id,
                        policy_a_name=a.name,
                        policy_b_id=b.id,
                        policy_b_name=b.name,
                        overlap_actions=act_overlap,
                        overlap_resources=res_overlap,
                        conflict_type=conflict_type,
                        explanation=(
                            f"'{a.name}' ({a.effect}, prio {a.priority}) overlaps with "
                            f"'{b.name}' ({b.effect}, prio {b.priority}) on actions {act_overlap} "
                            f"and resources {res_overlap}."
                        ),
                    )
                )
    return conflicts


def snapshot_policy(policy: Policy) -> dict[str, Any]:
    return {
        "name": policy.name,
        "description": policy.description,
        "effect": policy.effect,
        "priority": policy.priority,
        "enabled": policy.enabled,
        "agent_roles": policy.agent_roles,
        "environments": policy.environments,
        "actions": policy.actions,
        "resource_patterns": policy.resource_patterns,
        "conditions": policy.conditions,
    }
