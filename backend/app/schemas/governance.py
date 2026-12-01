from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class ActionSubmission(BaseModel):
    agent_id: str
    action_type: str = Field(min_length=1, max_length=64)
    resource: str = Field(min_length=1, max_length=255)
    intent_summary: str = Field(min_length=3, max_length=2000)
    parameters_json: dict[str, Any] = Field(default_factory=dict)
    context_json: dict[str, Any] = Field(default_factory=dict)


class AgentGatewayActionSubmission(BaseModel):
    action_type: str = Field(min_length=1, max_length=64)
    resource: str = Field(min_length=1, max_length=255)
    intent_summary: str = Field(min_length=3, max_length=2000)
    parameters_json: dict[str, Any] = Field(default_factory=dict)
    context_json: dict[str, Any] = Field(default_factory=dict)


class RiskAssessmentOut(BaseModel):
    id: str
    organization_id: str
    agent_id: str
    action_request_id: str
    score: float
    severity: str
    factors_json: list[dict[str, Any]]
    correlations_json: list[str]
    explanation: str
    created_at: datetime

    model_config = {"from_attributes": True}


class ActionRequestOut(BaseModel):
    id: str
    organization_id: str
    agent_id: str
    action_type: str
    resource: str
    intent_summary: str
    parameters_json: dict[str, Any]
    context_json: dict[str, Any]
    classified_category: str
    suspicious_signals: list[str]
    decision: str
    decision_reason: str
    matched_policy_ids: list[str]
    evaluation_trace: list[dict[str, Any]]
    submitted_via: str
    created_at: datetime

    model_config = {"from_attributes": True}


class ExecutionRecordOut(BaseModel):
    id: str
    organization_id: str
    action_request_id: str
    agent_id: str
    status: str
    reversible: bool
    before_state_json: dict[str, Any] | None
    after_state_json: dict[str, Any] | None
    result_message: str | None
    reviewed_by: str | None
    review_note: str | None
    reviewed_at: datetime | None
    executed_at: datetime | None
    rolled_back_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class ActionEvaluationResponse(BaseModel):
    action_request: ActionRequestOut
    risk_assessment: RiskAssessmentOut
    execution_record: ExecutionRecordOut


class ExecutionDecisionInput(BaseModel):
    note: str = Field(default="", max_length=500)


class SimulationScenarioCreate(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str | None = Field(default=None, max_length=1000)
    agent_id: str | None = None
    hypothetical_agent_json: dict[str, Any] = Field(default_factory=dict)
    action_type: str = Field(min_length=1, max_length=64)
    resource: str = Field(min_length=1, max_length=255)
    intent_summary: str = Field(min_length=3, max_length=2000)
    parameters_json: dict[str, Any] = Field(default_factory=dict)
    policy_overrides_json: list[dict[str, Any]] = Field(default_factory=list)


class SimulationScenarioOut(SimulationScenarioCreate):
    id: str
    organization_id: str
    created_by: str
    created_at: datetime

    model_config = {"from_attributes": True}


class SimulationRunRequest(BaseModel):
    scenario_id: str | None = None
    agent_id: str | None = None
    hypothetical_agent_json: dict[str, Any] = Field(default_factory=dict)
    action_type: str = Field(min_length=1, max_length=64)
    resource: str = Field(min_length=1, max_length=255)
    intent_summary: str = Field(min_length=3, max_length=2000)
    parameters_json: dict[str, Any] = Field(default_factory=dict)
    policy_overrides_json: list[dict[str, Any]] = Field(default_factory=list)


class SimulationRunOut(BaseModel):
    id: str
    organization_id: str
    scenario_id: str | None
    baseline_decision: str
    simulated_decision: str
    baseline_risk_score: float
    simulated_risk_score: float
    conflicts_detected: list[dict[str, Any]]
    impact_summary: str
    execution_trace: list[dict[str, Any]]
    isolated_environment: bool
    created_by: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AuditEventOut(BaseModel):
    id: str
    organization_id: str
    sequence_num: int
    agent_id: str | None
    actor: str
    event_type: str
    severity: str
    summary: str
    payload_json: dict[str, Any]
    prev_hash: str
    event_hash: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AuditVerifyResponse(BaseModel):
    total_events: int
    valid: bool
    broken_at_sequence: int | None = None
    reason: str
    storage_guarantee_note: str
