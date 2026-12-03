"""Application configuration loaded from environment and root .env."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(REPO_ROOT / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    model_mode: Literal["mock", "model"] = "mock"
    model_base_url: str = "http://127.0.0.1:8090/v1"
    model_name: str = "qwen3.5-0.8b"
    model_api_key: str | None = None
    model_timeout_seconds: float = Field(default=85.0, gt=0, lt=90, allow_inf_nan=False)
    model_max_tokens: int = Field(default=2048, ge=1)
    model_thinking_budget: int | None = Field(default=512, ge=0)
    model_thinking: bool = True
    model_scan_guide_tool: bool = True
    # pipeline: the two-pass scan as one function; graph: the same calls run as
    # LangGraph agents (app.services.scan_graph).
    model_scan_flow: Literal["pipeline", "graph"] = "pipeline"
    # Recipe RAG: an OpenAI-compatible embedding endpoint, e.g. a second
    # llama-server started with --embeddings. Unset: keyword search only.
    rag_embedding_base_url: str | None = None
    rag_embedding_model: str = "nomic-embed-text-v1.5"
    database_path: str = "backend/data/ripewise.db"
    expo_public_api_url: str = "http://192.168.1.100:8000"
    cors_origins: list[str] = ["*"]

    @model_validator(mode="after")
    def thinking_budget_fits_output(self) -> "Settings":
        """The thinking budget is spent inside the output token cap."""
        budget = self.model_thinking_budget
        if budget is not None and budget >= self.model_max_tokens:
            raise ValueError("model_thinking_budget must be below model_max_tokens")
        return self

    def resolved_database_path(self) -> str | Path:
        """Resolve the configured path consistently for API and MCP access."""
        if self.database_path == ":memory:":
            return self.database_path
        path = Path(self.database_path)
        return path if path.is_absolute() else REPO_ROOT / path


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
