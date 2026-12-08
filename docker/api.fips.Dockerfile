# Dedicated FIPS 140-3 Aligned Runtime Image for Eigenia Airlock Control Plane
FROM python:3.14-slim-trixie AS builder

COPY --from=ghcr.io/astral-sh/uv:0.8.22 /uv /usr/local/bin/uv

WORKDIR /app
COPY api/pyproject.toml api/uv.lock api/alembic.ini ./
COPY api/alembic ./alembic
COPY api/src ./src
COPY api/app.py ./

RUN uv venv /opt/venv \
    && uv export --frozen --no-dev --no-emit-project --no-hashes -o /tmp/requirements.txt \
    && VIRTUAL_ENV=/opt/venv uv pip install --no-cache -r /tmp/requirements.txt \
    && VIRTUAL_ENV=/opt/venv uv pip install --no-cache --no-deps .

FROM python:3.14-slim-trixie AS runtime

ENV PATH="/opt/venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    AIRLOCK_FIPS_MODE=true \
    OPENSSL_CONF=/etc/ssl/openssl.cnf

RUN groupadd --system airlock \
    && useradd --system --gid airlock --create-home airlock \
    && mkdir -p /var/lib/airlock/storage \
    && chown -R airlock:airlock /var/lib/airlock

WORKDIR /app
COPY --from=builder /opt/venv /opt/venv
COPY --from=builder /app/alembic.ini ./
COPY --from=builder /app/alembic ./alembic
COPY --from=builder /app/src ./src
COPY --from=builder /app/app.py ./
COPY docs/product-sheet ./docs/product-sheet
COPY docs/launch-kits ./docs/launch-kits
RUN chown -R airlock:airlock /app/docs \
    && /opt/venv/bin/python -c "from onepam.core.fips import run_fips_kat_self_test; r = run_fips_kat_self_test(fips_mode=True); assert r.passed, r"

USER airlock
EXPOSE 8600

CMD ["sh", "-c", "if [ \"${AIRLOCK_AUTO_MIGRATE:-false}\" = \"true\" ]; then alembic upgrade head; fi && exec uvicorn app:app --host 0.0.0.0 --port ${PORT:-8600}"]
