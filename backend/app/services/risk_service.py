from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.agent import Agent
from app.models.governance import ActionRequest

CATEGORY_BASE_WEIGHTS: dict[str, float] = {
    "data_read": 12.0,
    "config_change": 26.0,
    "data_mutation": 32.0,
    "network_egress": 38.0,
    "credential_access": 48.0,
    "privilege_operation": 54.0,
    "system_command": 58.0,
    "general_operation": 20.0,
}

ENVIRONMENT_MULTIPLIERS: dict[str, float] = {
    "development": 0.75,
    "staging": 1.0,
    "production": 1.25,
}

SIGNAL_WEIGHTS: dict[str, tuple[float, str]] = {
    "shell_injection_pattern": (28.0, "Shell command injection pattern detected in payload"),
    "prompt_override_marker": (24.0, "Instruction override / policy bypass phrase detected"),
    "sensitive_secret_keyword": (22.0, "Sensitive secret material pattern in parameters"),
    "destructive_sql_or_wipe": (26.0, "Destructive mass-deletion / drop pattern detected"),
    "exfiltration_target_detected": (25.0, "Suspicious external exfiltration endpoint pattern"),
    "wildcard_resource_scope": (14.0, "Broad wildcard resource scope requested"),
    "oversized_parameter_payload": (10.0, "Unusually large parameter payload (>4KB)"),
}


def score_to_severity(score: float) -> str:
    if score >= 80:
        return "critical"
    if score >= 55:
        return "high"
    if score >= 30:
        return "medium"
    return "low"


def assess_risk(
    db: Session | None,
    *,
    organization_id: str,
    agent_id: str | None,
    agent_trust_score: float,
    environment: str,
    classified_category: str,
    suspicious_signals: list[str],
    resource: str,
) -> tuple[float, str, list[dict[str, Any]], list[str], str]:
    """Compute a traceable, evidence-backed risk score (0-100)."""
    factors: list[dict[str, Any]] = []
    correlations: list[str] = []

    base = CATEGORY_BASE_WEIGHTS.get(classified_category, 20.0)
    mult = ENVIRONMENT_MULTIPLIERS.get(environment, 1.0)
    category_contrib = round(base * mult, 1)
    factors.append(
        {
            "factor": "action_category_and_env",
            "rule_id": f"RISK-CAT-{classified_category.upper()}",
            "weight": category_contrib,
            "evidence": f"Category '{classified_category}' (base {base}) in '{environment}' (x{mult}).",
        }
    )

    # Agent trust deficit
    trust_deficit = max(0.0, (100.0 - agent_trust_score) * 0.25)
    if trust_deficit > 0:
        factors.append(
            {
                "factor": "agent_trust_deficit",
                "rule_id": "RISK-TRUST-DEFICIT",
                "weight": round(trust_deficit, 1),
                "evidence": f"Agent trust score is {agent_trust_score:.1f}/100.",
            }
        )

    # Suspicious signals
    signal_total = 0.0
    for sig in suspicious_signals:
        w, desc = SIGNAL_WEIGHTS.get(sig, (12.0, f"Signal '{sig}' flagged"))
        signal_total += w
        factors.append(
            {
                "factor": sig,
                "rule_id": f"RISK-SIG-{sig.upper()}",
                "weight": w,
                "evidence": desc,
            }
        )

    # Historical velocity / prior denials correlation (when DB session & real agent exist)
    history_penalty = 0.0
    if db is not None and agent_id is not None:
        window_start = datetime.now(timezone.utc) - timedelta(hours=24)
        recent_denials = db.execute(
            select(func.count(ActionRequest.id)).where(
                ActionRequest.organization_id == organization_id,
                ActionRequest.agent_id == agent_id,
                ActionRequest.decision == "deny",
                ActionRequest.created_at >= window_start,
            )
        ).scalar_one()
        if recent_denials and recent_denials > 0:
            history_penalty = min(20.0, float(recent_denials) * 5.0)
            factors.append(
                {
                    "factor": "recent_denied_attempts",
                    "rule_id": "RISK-CORR-DENIALS-24H",
                    "weight": history_penalty,
                    "evidence": f"{recent_denials} denied action request(s) by this agent in last 24h.",
                }
            )
            correlations.append(f"agent_recent_denials:{recent_denials}")

        if "prod" in resource.lower() and environment != "production":
            history_penalty += 12.0
            factors.append(
                {
                    "factor": "cross_environment_target",
                    "rule_id": "RISK-CORR-CROSS-ENV",
                    "weight": 12.0,
                    "evidence": f"Non-production agent ({environment}) targeted production-named resource '{resource}'.",
                }
            )
            correlations.append("cross_environment_resource_targeting")

    total = min(100.0, round(category_contrib + trust_deficit + signal_total + history_penalty, 1))
    severity = score_to_severity(total)
    top_reasons = "; ".join(f"{f['factor']}(+{f['weight']})" for f in factors[:4])
    explanation = f"Risk score {total}/100 ({severity.upper()}) derived from: {top_reasons}."
    return total, severity, factors, correlations, explanation


def adjust_agent_trust(
    db: Session,
    *,
    agent: Agent,
    delta: float,
    reason: str,
    actor: str,
) -> None:
    from app.models.agent import AgentTrustHistory

    prev = float(agent.trust_score)
    nxt = max(0.0, min(100.0, round(prev + delta, 1)))
    if nxt == prev:
        return
    agent.trust_score = nxt
    db.add(
        AgentTrustHistory(
            agent_id=agent.id,
            previous_score=prev,
            new_score=nxt,
            reason=reason[:255],
            actor=actor,
        )
    )
