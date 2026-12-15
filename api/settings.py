"""The API's configuration, read once from environment variables. Values are never printed or logged."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass, field

REQUIRED = ("DATABASE_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "SESSION_SECRET", "ALLOWED_EMAILS",
            "PUBLIC_ORIGIN")
MIN_SECRET_LENGTH = 32  # python -c "import secrets; print(secrets.token_hex(32))" gives 64


@dataclass(frozen=True)
class Settings:
    database_url: str = field(repr=False)
    google_client_id: str
    google_client_secret: str = field(repr=False)
    session_secret: str = field(repr=False)
    allowed_emails: str  # comma-separated; identity.allowed_emails reads it
    public_origin: str  # the front end's origin, e.g. https://forage.vercel.app (no trailing slash)

    @classmethod
    def from_env(cls, env: Mapping[str, str] = os.environ) -> Settings:
        """Settings from `env`, or SystemExit naming every missing or invalid variable (names only)."""
        missing = [name for name in REQUIRED if not str(env.get(name, "")).strip()]
        if missing:
            raise SystemExit("FORAGE API cannot start. Missing environment variables: " + ", ".join(missing))
        origin = env["PUBLIC_ORIGIN"].strip().rstrip("/")
        problems = []
        if len(env["SESSION_SECRET"]) < MIN_SECRET_LENGTH:
            problems.append(f"SESSION_SECRET must be at least {MIN_SECRET_LENGTH} characters")
        if not origin.startswith(("https://", "http://localhost")):
            problems.append("PUBLIC_ORIGIN must start with https:// (http://localhost only for local testing)")
        if origin.startswith("https://") and env["DATABASE_URL"].strip().startswith("sqlite"):
            problems.append("DATABASE_URL must be the Neon URL when deployed: a host's disk is wiped on restart")
        if problems:
            raise SystemExit("FORAGE API cannot start. " + "; ".join(problems) + ".")
        return cls(database_url=env["DATABASE_URL"].strip(), google_client_id=env["GOOGLE_CLIENT_ID"].strip(),
                   google_client_secret=env["GOOGLE_CLIENT_SECRET"].strip(), session_secret=env["SESSION_SECRET"],
                   allowed_emails=env["ALLOWED_EMAILS"], public_origin=origin)
