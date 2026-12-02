from __future__ import annotations

import secrets
from functools import lru_cache
from typing import List

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


_DEV_EPHEMERAL_SECRET = secrets.token_urlsafe(48)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="TRUSTMESH_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "TRUSTMESH"
    env: str = "development"
    api_prefix: str = "/api/v1"

    secret_key: str = Field(default_factory=lambda: _DEV_EPHEMERAL_SECRET)
    database_url: str = "sqlite:///./trustmesh.db"
    redis_url: str | None = None

    @field_validator("database_url", mode="before")
    @classmethod
    def _normalize_postgres_url(cls, value: str) -> str:
        if not isinstance(value, str) or not value.strip():
            return "sqlite:///./trustmesh.db"
        v = value.strip()
        if v.startswith("postgres://"):
            return v.replace("postgres://", "postgresql+psycopg://", 1)
        if v.startswith("postgresql://"):
            return v.replace("postgresql://", "postgresql+psycopg://", 1)
        return v

    cors_origins: List[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
    cookie_secure: bool = False
    cookie_samesite: str = "lax"
    session_ttl_hours: int = 24

    rate_limit_rpm: int = 180
    auth_rate_limit_rpm: int = 30

    otel_enabled: bool = True
    otel_service_name: str = "trustmesh-api"


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if settings.env == "production" and settings.secret_key == _DEV_EPHEMERAL_SECRET:
        raise RuntimeError(
            "TRUSTMESH_SECRET_KEY must be explicitly set in production environment."
        )
    return settings
