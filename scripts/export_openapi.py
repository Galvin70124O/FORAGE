"""Write the API's OpenAPI schema to web/src/api/openapi.json (the front end's types come from it).

    python scripts/export_openapi.py && cd web && npm run types

The schema does not depend on the settings, so made-up placeholders stand in for them: nothing here is a secret
and no database or network is touched.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "src")]

from sqlalchemy import create_engine  # noqa: E402

from api.main import create_app  # noqa: E402
from api.settings import Settings  # noqa: E402
from store import Store  # noqa: E402

PLACEHOLDERS = {"DATABASE_URL": "sqlite://", "GOOGLE_CLIENT_ID": "placeholder", "GOOGLE_CLIENT_SECRET": "placeholder",
                "SESSION_SECRET": "p" * 32, "ALLOWED_EMAILS": "nobody@example.invalid",
                "PUBLIC_ORIGIN": "http://localhost:5173"}
OUTPUT = ROOT / "web" / "src" / "api" / "openapi.json"


def main() -> None:
    app = create_app(Settings.from_env(PLACEHOLDERS), Store(create_engine("sqlite://")))
    OUTPUT.write_text(json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"wrote {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
