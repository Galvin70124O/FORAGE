"""The API's Docker image (BUILD_PLAN 1.2), checked as files: Docker is not installed here,
so the image itself is built on Render (see docs/DEPLOY_API.md)."""

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCKERFILE = (ROOT / "Dockerfile").read_text(encoding="utf-8") if (ROOT / "Dockerfile").exists() else ""


def ignore_rules() -> list[str]:
    path = ROOT / ".dockerignore"
    text = path.read_text(encoding="utf-8") if path.exists() else ""
    return [line.strip() for line in text.splitlines() if line.strip() and not line.startswith("#")]


def test_build_context_denies_everything_but_the_api_code():
    rules = ignore_rules()
    assert rules[:1] == ["*"]  # allowlist: a secrets file added anywhere later still stays out of the image
    assert {rule for rule in rules if rule.startswith("!")} == {"!api", "!src", "!requirements-api.txt"}


def test_image_copies_only_the_api_code_and_runs_one_worker_as_a_non_root_user():
    copies = [line.split()[1] for line in DOCKERFILE.splitlines() if line.startswith("COPY ")]
    assert copies == ["requirements-api.txt", "src/", "api/"]
    assert "tesseract-ocr" in DOCKERFILE and "tesseract-ocr-eng" in DOCKERFILE
    assert "\nUSER " in DOCKERFILE
    assert "api.main:create_app --factory" in DOCKERFILE and "--workers 1" in DOCKERFILE
    assert "--no-access-log" in DOCKERFILE  # access logs would record the OAuth code in /api/auth/callback?code=



def test_api_pins_the_pillow_release_that_fixes_the_12_3_advisories():
    # pip-audit flagged Pillow 12.3.0 (42 advisories, all fixed in 13.0.0).
    # shortcut: requirements.txt (Streamlit) stays on 12.3.0, Streamlit 1.65.0 needs pillow<13; move it with a Streamlit upgrade.
    pins = [l.strip() for l in (ROOT / "requirements-api.txt").read_text(encoding="utf-8").splitlines() if l.lower().startswith("pillow")]
    assert pins == ["Pillow==13.0.0"]
