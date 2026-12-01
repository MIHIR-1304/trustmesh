from __future__ import annotations

from datetime import datetime
from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    organization_name: str = Field(min_length=2, max_length=120)
    industry: str | None = Field(default=None, max_length=80)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class OrganizationUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    industry: str | None = Field(default=None, max_length=80)
    security_tier: str | None = Field(default=None, pattern="^(strict|balanced|permissive)$")
    onboarding_completed: bool | None = None


class OrganizationOut(BaseModel):
    id: str
    name: str
    slug: str
    industry: str | None
    security_tier: str
    onboarding_completed: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class UserOut(BaseModel):
    id: str
    organization_id: str
    email: str
    full_name: str
    role: str
    is_active: bool
    created_at: datetime
    last_login_at: datetime | None

    model_config = {"from_attributes": True}


class AuthSessionResponse(BaseModel):
    user: UserOut
    organization: OrganizationOut
    csrf_token: str


class TeamMemberCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=10, max_length=128)
    role: str = Field(pattern="^(admin|security_operator|auditor|viewer)$")


class TeamMemberUpdate(BaseModel):
    role: str | None = Field(default=None, pattern="^(admin|security_operator|auditor|viewer)$")
    is_active: bool | None = None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=10, max_length=128)
