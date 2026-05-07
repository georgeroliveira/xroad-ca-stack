"""Application settings loaded from environment variables.

Settings are validated at startup; missing required variables fail fast
before the HTTP server binds.
"""
from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

Environment = Literal["development", "production", "test"]


class Settings(BaseSettings):
    """Runtime configuration."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # --- Auth -----------------------------------------------------------
    api_key: SecretStr = Field(..., min_length=16, description="Shared secret for X-API-Key header.")

    # --- Database -------------------------------------------------------
    db_host: str = "ca-db"
    db_port: int = 5432
    db_name: str = "ca_db"
    db_user: str = "ca_user"
    db_password: SecretStr = Field(..., description="Postgres password for db_user.")

    # --- CA filesystem & helpers ---------------------------------------
    ca_dir: str = "/home/ca/CA"
    sign_script: str = "/usr/local/bin/sign.py"
    revoke_script: str = "/usr/local/bin/revoke.py"

    # --- HTTP guards ----------------------------------------------------
    max_csr_size: int = 50_000  # bytes
    subprocess_timeout_seconds: int = 30

    # --- Observability --------------------------------------------------
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    environment: Environment = "production"

    @property
    def database_url(self) -> str:
        """Synchronous SQLAlchemy URL (psycopg2 driver)."""
        return (
            f"postgresql+psycopg2://{self.db_user}:"
            f"{self.db_password.get_secret_value()}@"
            f"{self.db_host}:{self.db_port}/{self.db_name}"
        )

    @property
    def is_production(self) -> bool:
        """True when running in the production environment."""
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    """Return the singleton Settings instance.

    Cached so we don't re-parse the environment for every request.
    Tests override via FastAPI dependency injection rather than monkey-
    patching this function.
    """
    return Settings()  # type: ignore[call-arg]
