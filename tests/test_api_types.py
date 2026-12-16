"""The front end's API types are generated from the API itself (BUILD_PLAN 2.1)."""

import json

from api_support import ROOT, memory_store, settings

from api.main import create_app

SCHEMA = ROOT / "web" / "src" / "api" / "openapi.json"


def test_committed_openapi_schema_matches_the_api():
    # a new route or field changes the schema: regenerate with `python scripts/export_openapi.py` then `npm run types`
    live = create_app(settings(), memory_store()).openapi()
    assert SCHEMA.exists(), "web/src/api/openapi.json is missing: run scripts/export_openapi.py"
    assert json.loads(SCHEMA.read_text(encoding="utf-8")) == json.loads(json.dumps(live))
