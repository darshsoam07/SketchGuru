from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


# Convenience value for local development only. It is public (it lives in source control), so production must never use it.
DEV_JWT_SECRET = "local-development-secret-change-before-production"
ALLOWED_APP_ENVS = {"development", "test", "production"}
_PLACEHOLDER_MARKERS = (
    "replace-with", "replace_with", "change-before", "change_before", "changeme", "change-me", "change_me",
    "placeholder", "your-secret", "your_secret", "yoursecret", "example", "local-development", "default",
    "insert-", "todo", "secret-key", "password",
)
MIN_PRODUCTION_DISTINCT_CHARS = 12


def production_secret_problem(secret: str) -> str | None:
    """Return why `secret` is unacceptable in production, or None. Never includes the secret in the message."""
    lowered = secret.lower()
    if secret == DEV_JWT_SECRET:
        return "it is the public development default"
    if any(marker in lowered for marker in _PLACEHOLDER_MARKERS):
        return "it looks like a placeholder/example value"
    if len(set(secret)) < MIN_PRODUCTION_DISTINCT_CHARS:
        return "it has too little variety to be random"
    return None


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(Path(__file__).resolve().parents[1] / ".env", ".env"),
        extra="ignore",
    )

    app_env: str = "development"
    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db: str = "sketchguru"
    web_origin: str = "http://localhost:3000"
    jwt_secret: str = DEV_JWT_SECRET
    jwt_algorithm: str = "HS256"
    cookie_secure: bool = False
    demo_mode: bool = True
    llm_mode: str = "mock"
    llm_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"
    access_token_minutes: int = 15
    refresh_token_days: int = 14
    max_upload_bytes: int = 10 * 1024 * 1024
    max_pdf_pages: int = 40
    max_pdf_excerpt_chars: int = 12_000

    @field_validator("app_env")
    @classmethod
    def known_environment(cls, value: str) -> str:
        normalised = value.strip().lower()
        if normalised not in ALLOWED_APP_ENVS:
            raise ValueError(f"APP_ENV must be one of {sorted(ALLOWED_APP_ENVS)}")
        return normalised

    @field_validator("jwt_secret")
    @classmethod
    def strong_secret(cls, value: str) -> str:
        if len(value) < 32:
            raise ValueError("JWT_SECRET must contain at least 32 characters")
        return value

    @model_validator(mode="after")
    def production_requires_real_secret(self) -> "Settings":
        # A missing JWT_SECRET falls back to DEV_JWT_SECRET, so "missing", "default" and "placeholder" are one check.
        if self.app_env == "production":
            problem = production_secret_problem(self.jwt_secret)
            if problem:
                raise ValueError(
                    f"JWT_SECRET is not acceptable when APP_ENV=production: {problem}. Generate one with: "
                    "python -c \"import secrets; print(secrets.token_urlsafe(48))\""
                )
        return self

    @field_validator("llm_mode")
    @classmethod
    def supported_llm_mode(cls, value: str) -> str:
        if value not in {"mock", "live"}:
            raise ValueError("LLM_MODE must be 'mock' or 'live'")
        return value

    @property
    def production(self) -> bool:
        return self.app_env == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
