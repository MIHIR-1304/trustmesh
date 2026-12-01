from __future__ import annotations

import logging
from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider

from app.core.config import get_settings

logger = logging.getLogger("trustmesh")


def configure_telemetry() -> trace.Tracer:
    settings = get_settings()
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s - %(message)s",
    )
    if settings.otel_enabled:
        provider = TracerProvider(
            resource=Resource.create({"service.name": settings.otel_service_name})
        )
        trace.set_tracer_provider(provider)
    return trace.get_tracer("trustmesh")


tracer = configure_telemetry()
