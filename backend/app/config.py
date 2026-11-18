"""Application configuration loaded from environment and root .env."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(REPO_ROOT / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    model_mode: Literal["mock", "model"] = "mock"
    model_base_url: str = "http://127.0.0.1:8080/v1"
    model_name: str = "qwen3.5-0.8b"
    model_api_key: str | None = None
    model_timeout_seconds: float = Field(default=85.0, gt=0, lt=90, allow_inf_nan=False)
    database_path: str = "backend/data/ripewise.db"
    expo_public_api_url: str = "http://192.168.1.100:8000"
    cors_origins: list[str] = ["*"]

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
