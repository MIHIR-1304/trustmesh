from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class AgentPermissionInput(BaseModel):
    action: str = Field(min_length=1, max_length=64)
    resource_pattern: str = Field(min_length=1, max_length=255)
    effect: str = Field(default="allow", pattern="^(allow|deny)$")
    max_risk_allowed: int = Field(default=60, ge=0, le=100)
    requires_approval: bool = False


class AgentPermissionOut(AgentPermissionInput):
    id: str
    agent_id: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AgentCredentialOut(BaseModel):
    id: str
    label: str
    key_prefix: str
    is_active: bool
    revoked_at: datetime | None
    last_used_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class AgentTrustHistoryOut(BaseModel):
    id: str
    previous_score: float
    new_score: float
    reason: str
    actor: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AgentCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    agent_type: str = Field(default="autonomous_worker", min_length=2, max_length=64)
    description: str | None = Field(default=None, max_length=1000)
    owner_team: str | None = Field(default=None, max_length=100)
    environment: str = Field(default="staging", pattern="^(development|staging|production)$")
    metadata_json: dict[str, Any] = Field(default_factory=dict)
    permissions: list[AgentPermissionInput] = Field(default_factory=list)
    credential_label: str = Field(default="primary-key", min_length=2, max_length=80)


class AgentUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    agent_type: str | None = Field(default=None, min_length=2, max_length=64)
    description: str | None = Field(default=None, max_length=1000)
    owner_team: str | None = Field(default=None, max_length=100)
    environment: str | None = Field(default=None, pattern="^(development|staging|production)$")
    metadata_json: dict[str, Any] | None = None


class AgentStatusUpdate(BaseModel):
    status: str = Field(pattern="^(pending|active|suspended|quarantined|revoked)$")
    reason: str = Field(min_length=3, max_length=255)


class AgentOut(BaseModel):
    id: str
    organization_id: str
    name: str
    slug: str
    agent_type: str
    description: str | None
    owner_team: str | None
    environment: str
    status: str
    trust_score: float
    identity_fingerprint: str
    public_key_pem: str
    metadata_json: dict[str, Any]
    last_seen_at: datetime | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class AgentDetailOut(AgentOut):
    credentials: list[AgentCredentialOut] = Field(default_factory=list)
    permissions: list[AgentPermissionOut] = Field(default_factory=list)
    trust_history: list[AgentTrustHistoryOut] = Field(default_factory=list)


class AgentCreateResponse(BaseModel):
    agent: AgentDetailOut
    issued_api_key: str
    issued_key_prefix: str


class RotateCredentialResponse(BaseModel):
    credential: AgentCredentialOut
    issued_api_key: str


class ConnectorCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    connector_type: str = Field(pattern="^(sandbox_kv|config_flag|webhook)$")
    endpoint_or_scope: str = Field(min_length=1, max_length=255)
    config_json: dict[str, Any] = Field(default_factory=dict)


class ConnectorOut(BaseModel):
    id: str
    organization_id: str
    name: str
    connector_type: str
    endpoint_or_scope: str
    is_enabled: bool
    config_json: dict[str, Any]
    created_at: datetime

    model_config = {"from_attributes": True}
