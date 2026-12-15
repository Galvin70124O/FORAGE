# The FORAGE API image for Render (docs/ARCHITECTURE.md, docs/DEPLOY_API.md).
# .dockerignore lets only api/, src/ and requirements-api.txt into the build, so no secrets file can reach the image.
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1

# Tesseract for the bill reader (src/ocr.py); no recommended extras, to keep the image small
RUN apt-get update \
    && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements-api.txt .
# Pillow, scikit-learn and SciPy are installed before the API uses them, so cold start is measured on the real image size
RUN pip install -r requirements-api.txt
COPY src/ src/
COPY api/ api/
# Compiled now because the non-root user cannot write __pycache__ here, and it saves time on every cold start
RUN python -m compileall -q src api

RUN useradd --create-home --uid 10001 forage
USER forage

# Render sets PORT. One worker: 512 MB holds one copy of pandas, not two.
# No access log: it would record the one-time Google code in /api/auth/callback?code=...
CMD ["sh", "-c", "exec uvicorn api.main:create_app --factory --host 0.0.0.0 --port ${PORT:-10000} --workers 1 --no-access-log"]
