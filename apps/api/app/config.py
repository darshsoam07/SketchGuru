from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(Path(__file__).resolve().parents[1] / ".env", ".env"),
        extra="ignore",
    )

    app_env: str = "development"
    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db: str = "sketchguru"
    web_origin: str = "http://localhost:3000"
    jwt_secret: str = "local-development-secret-change-before-production"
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

    @field_validator("jwt_secret")
    @classmethod
    def strong_secret(cls, value: str) -> str:
        if len(value) < 32:
            raise ValueError("JWT_SECRET must contain at least 32 characters")
        return value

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
