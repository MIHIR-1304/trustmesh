from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_session_and_user, require_roles
from app.core.database import get_db
from app.models.agent import Agent
from app.models.auth import Organization, User, UserSession
from app.models.governance import SimulationRun, SimulationScenario
from app.schemas.governance import (
    SimulationRunOut,
    SimulationRunRequest,
    SimulationScenarioCreate,
    SimulationScenarioOut,
)
from app.services.simulation_service import run_isolated_simulation

router = APIRouter(prefix="/simulations", tags=["Simulation Lab"])


@router.get("/scenarios", response_model=list[SimulationScenarioOut])
def list_scenarios(
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    rows = db.execute(
        select(SimulationScenario)
        .where(SimulationScenario.organization_id == org.id)
        .order_by(SimulationScenario.created_at.desc())
    ).scalars().all()
    return [SimulationScenarioOut.model_validate(r) for r in rows]


@router.post("/scenarios", response_model=SimulationScenarioOut, status_code=status.HTTP_201_CREATED)
def create_scenario(
    payload: SimulationScenarioCreate,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    if payload.agent_id:
        ag = db.execute(
            select(Agent).where(Agent.id == payload.agent_id, Agent.organization_id == org.id)
        ).scalar_one_or_none()
        if ag is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")

    scenario = SimulationScenario(
        organization_id=org.id,
        name=payload.name.strip(),
        description=payload.description,
        agent_id=payload.agent_id,
        hypothetical_agent_json=payload.hypothetical_agent_json,
        action_type=payload.action_type.strip(),
        resource=payload.resource.strip(),
        intent_summary=payload.intent_summary.strip(),
        parameters_json=payload.parameters_json,
        policy_overrides_json=payload.policy_overrides_json,
        created_by=user.email,
    )
    db.add(scenario)
    db.commit()
    db.refresh(scenario)
    return SimulationScenarioOut.model_validate(scenario)


@router.delete("/scenarios/{scenario_id}")
def delete_scenario(
    scenario_id: str,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    sc = db.execute(
        select(SimulationScenario).where(
            SimulationScenario.id == scenario_id, SimulationScenario.organization_id == org.id
        )
    ).scalar_one_or_none()
    if sc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scenario not found.")
    db.delete(sc)
    db.commit()
    return {"status": "deleted"}


@router.post("/run", response_model=SimulationRunOut, status_code=status.HTTP_201_CREATED)
def run_simulation(
    payload: SimulationRunRequest,
    ctx: tuple[User, Organization, UserSession] = Depends(require_roles("admin", "security_operator")),
    db: Session = Depends(get_db),
):
    user, org, _ = ctx
    agent: Agent | None = None
    if payload.agent_id:
        agent = db.execute(
            select(Agent).where(Agent.id == payload.agent_id, Agent.organization_id == org.id)
        ).scalar_one_or_none()
        if agent is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")

    run = run_isolated_simulation(
        db,
        organization_id=org.id,
        scenario_id=payload.scenario_id,
        agent=agent,
        hypothetical_agent=payload.hypothetical_agent_json,
        action_type=payload.action_type.strip(),
        resource=payload.resource.strip(),
        intent_summary=payload.intent_summary.strip(),
        parameters_json=payload.parameters_json,
        policy_overrides_json=payload.policy_overrides_json,
        actor=user.email,
    )
    db.commit()
    db.refresh(run)
    return SimulationRunOut.model_validate(run)


@router.get("/runs", response_model=list[SimulationRunOut])
def list_simulation_runs(
    ctx: tuple[User, Organization, UserSession] = Depends(get_current_session_and_user),
    db: Session = Depends(get_db),
):
    _, org, _ = ctx
    rows = db.execute(
        select(SimulationRun)
        .where(SimulationRun.organization_id == org.id)
        .order_by(SimulationRun.created_at.desc())
        .limit(50)
    ).scalars().all()
    return [SimulationRunOut.model_validate(r) for r in rows]
