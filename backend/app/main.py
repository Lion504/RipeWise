"""RipeWise FastAPI application entrypoint."""

from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.errors import register_exception_handlers
from app.routers import facts, guides, health, recipes, scans


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Application lifespan context for startup and shutdown events."""
    if get_settings().model_scan_flow == "graph":
        # Load LangGraph and build the scan graph now, not on the first scan.
        import app.services.scan_graph  # noqa: F401
    yield


def create_app() -> FastAPI:
    """Application factory configuring middleware, routes and error handlers."""
    settings = get_settings()

    app = FastAPI(
        title="RipeWise API",
        version="0.1.0",
        description="RipeWise API, stored guidance and model integration",
        lifespan=lifespan,
    )

    # CORS configuration to support Android device access over local Wi-Fi
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # HTTP security headers
    @app.middleware("http")
    async def security_headers_middleware(request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        return response

    # Error handling envelope compliance with docs/API.md
    register_exception_handlers(app)

    # Include routers
    app.include_router(health.router)
    app.include_router(guides.router)
    app.include_router(scans.router)
    app.include_router(facts.router)
    app.include_router(recipes.router)

    return app


app = create_app()
