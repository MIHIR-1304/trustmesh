from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class PolicyConditions(BaseModel):
    min_trust_score: float | None = Field(default=None, ge=0, le=100)
    max_risk_score: float | None = Field(default=None, ge=0, le=100)
    blocked_keywords: list[str] = Field(default_factory=list)
    allowed_hours_utc: list[int] | None = None
    require_parameter_keys: list[str] = Field(default_factory=list)


class PolicyCreate(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str | None = Field(default=None, max_length=1000)
    effect: str = Field(pattern="^(allow|deny|require_approval)$")
    priority: int = Field(default=100, ge=1, le=10000)
    enabled: bool = True
    agent_roles: list[str] = Field(default_factory=list)
    environments: list[str] = Field(default_factory=list)
    actions: list[str] = Field(min_length=1)
    resource_patterns: list[str] = Field(min_length=1)
    conditions: PolicyConditions = Field(default_factory=PolicyConditions)
    change_summary: str = Field(default="Initial policy version", max_length=255)


class PolicyUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=140)
    description: str | None = Field(default=None, max_length=1000)
    effect: str | None = Field(default=None, pattern="^(allow|deny|require_approval)$")
    priority: int | None = Field(default=None, ge=1, le=10000)
    enabled: bool | None = None
    agent_roles: list[str] | None = None
    environments: list[str] | None = None
    actions: list[str] | None = None
    resource_patterns: list[str] | None = None
    conditions: PolicyConditions | None = None
    change_summary: str = Field(default="Policy configuration updated", max_length=255)


class PolicyVersionOut(BaseModel):
    id: str
    policy_id: str
    version_number: int
    snapshot_json: dict[str, Any]
    change_summary: str
    changed_by: str
    created_at: datetime

    model_config = {"from_attributes": True}


class PolicyOut(BaseModel):
    id: str
    organization_id: str
    name: str
    description: str | None
    effect: str
    priority: int
    enabled: bool
    version: int
    agent_roles: list[str]
    environments: list[str]
    actions: list[str]
    resource_patterns: list[str]
    conditions: dict[str, Any]
    created_by: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class PolicyConflictOut(BaseModel):
    policy_a_id: str
    policy_a_name: str
    policy_b_id: str
    policy_b_name: str
    overlap_actions: list[str]
    overlap_resources: list[str]
    conflict_type: str
    explanation: str


class PolicyValidateRequest(BaseModel):
    agent_id: str | None = None
    agent_type: str = "autonomous_worker"
    environment: str = "production"
    trust_score: float = Field(default=75.0, ge=0, le=100)
    action_type: str
    resource: str
    intent_summary: str = ""
    parameters_json: dict[str, Any] = Field(default_factory=dict)
