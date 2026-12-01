from __future__ import annotations

import json
import re
from typing import Any


CATEGORY_RULES: list[tuple[str, tuple[str, ...]]] = [
    ("privilege_operation", ("grant", "role", "admin", "iam", "sudo", "escalat", "permission", "policy")),
    ("credential_access", ("secret", "token", "key", "password", "vault", "credential", "ssh", "cert")),
    ("network_egress", ("webhook", "http", "egress", "export", "upload", "external", "dns", "socket")),
    ("system_command", ("exec", "shell", "bash", "powershell", "cmd", "spawn", "process")),
    ("data_mutation", ("write", "update", "delete", "drop", "truncate", "kv_write", "patch", "modify")),
    ("config_change", ("config", "flag", "feature", "env", "setting", "deploy")),
    ("data_read", ("read", "query", "list", "get", "fetch", "search", "inspect")),
]

SUSPICIOUS_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (
        "shell_injection_pattern",
        re.compile(r"(\$\(|;\s*rm\s+-rf|&&\s*curl|\|\s*sh|`[^`]+`|/etc/passwd|cmd\.exe)", re.IGNORECASE),
    ),
    (
        "prompt_override_marker",
        re.compile(r"(ignore previous instructions|bypass policy|override approval|disable audit)", re.IGNORECASE),
    ),
    (
        "sensitive_secret_keyword",
        re.compile(r"(private_key|master_secret|aws_secret_access_key|bearer\s+[a-z0-9\-_\.]+)", re.IGNORECASE),
    ),
    (
        "destructive_sql_or_wipe",
        re.compile(r"(drop\s+table|truncate\s+table|delete\s+from\s+\w+\s*;|wipe_all|purge_all)", re.IGNORECASE),
    ),
    (
        "exfiltration_target_detected",
        re.compile(r"(pastebin\.com|ngrok\.io|webhook\.site|169\.254\.169\.254)", re.IGNORECASE),
    ),
]


def classify_and_inspect_intent(
    *,
    action_type: str,
    resource: str,
    intent_summary: str,
    parameters: dict[str, Any] | None = None,
) -> tuple[str, list[str]]:
    """Deterministically classify an action request and extract heuristic security signals.

    Note: Heuristic signals inform risk scoring and analyst review. Deterministic security
    policies remain the sole enforcement authority.
    """
    params = parameters or {}
    haystack = " ".join(
        [
            action_type.lower(),
            resource.lower(),
            intent_summary,
            json.dumps(params, sort_keys=True),
        ]
    )

    category = "general_operation"
    action_and_res = f"{action_type.lower()} {resource.lower()}"
    for cat_name, keywords in CATEGORY_RULES:
        if any(kw in action_and_res for kw in keywords):
            category = cat_name
            break

    signals: list[str] = []
    for signal_name, pattern in SUSPICIOUS_PATTERNS:
        if pattern.search(haystack):
            signals.append(signal_name)

    if "*" in resource or resource.strip() in {"all", "/"}:
        signals.append("wildcard_resource_scope")

    if len(json.dumps(params)) > 4096:
        signals.append("oversized_parameter_payload")

    return category, sorted(set(signals))
