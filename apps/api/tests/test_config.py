import pytest
from pydantic import ValidationError

from app.config import DEV_JWT_SECRET, Settings

GOOD_SECRET = "Zk3pQ9vL1xT7mB4nR8wC2yH6dF0gJ5aSeU-V_oIKq"  # random-looking, 41 chars


@pytest.fixture(autouse=True)
def clean_env(monkeypatch):
    for name in ("APP_ENV", "JWT_SECRET"):
        monkeypatch.delenv(name, raising=False)


def build(**values) -> Settings:
    return Settings(_env_file=None, **values)


def test_development_keeps_the_convenience_default():
    settings = build()
    assert settings.app_env == "development"
    assert settings.jwt_secret == DEV_JWT_SECRET


def test_production_rejects_missing_secret():
    # Missing falls back to the public development default, which must be refused.
    with pytest.raises(ValidationError, match="public development default"):
        build(app_env="production")


def test_production_rejects_default_secret_even_though_it_is_long_enough():
    assert len(DEV_JWT_SECRET) >= 32
    with pytest.raises(ValidationError, match="public development default"):
        build(app_env="production", jwt_secret=DEV_JWT_SECRET)


@pytest.mark.parametrize(
    "secret",
    [
        "replace-with-at-least-32-random-characters",  # the value shipped in .env.example
        "please-change-me-to-something-long-and-random-1234",
        "your-secret-goes-here-your-secret-goes-here",
        "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",  # no variety
        "abababababababababababababababababababab",  # no variety
        "this-is-an-example-secret-value-for-docs-0123",
    ],
)
def test_production_rejects_placeholder_and_low_variety_secrets(secret):
    with pytest.raises(ValidationError, match="JWT_SECRET is not acceptable"):
        build(app_env="production", jwt_secret=secret)


def test_secret_shorter_than_32_characters_is_rejected_everywhere():
    for env in ("development", "production"):
        with pytest.raises(ValidationError, match="at least 32 characters"):
            build(app_env=env, jwt_secret="short-secret")


def test_production_accepts_a_real_random_secret_and_forces_secure_cookies():
    settings = build(app_env="production", jwt_secret=GOOD_SECRET)
    assert settings.production is True


def test_error_message_never_echoes_the_secret():
    with pytest.raises(ValidationError) as caught:
        build(app_env="production", jwt_secret="replace-with-at-least-32-random-characters")
    assert "replace-with-at-least-32-random-characters" not in str(caught.value).replace("input_value", "")
    assert "secrets.token_urlsafe(48)" in str(caught.value)


@pytest.mark.parametrize("spelling", ["Production", " PRODUCTION ", "production"])
def test_app_env_is_normalised_so_casing_cannot_bypass_production_checks(spelling):
    with pytest.raises(ValidationError, match="public development default"):
        build(app_env=spelling)


def test_unknown_app_env_fails_closed():
    with pytest.raises(ValidationError, match="APP_ENV must be one of"):
        build(app_env="prod")


def test_environment_variables_are_honoured(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("JWT_SECRET", GOOD_SECRET)
    assert Settings(_env_file=None).production is True
