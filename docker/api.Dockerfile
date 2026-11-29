FROM python:3.14-slim-trixie AS builder

COPY --from=ghcr.io/astral-sh/uv:0.8.22 /uv /usr/local/bin/uv

WORKDIR /app
COPY api/pyproject.toml api/alembic.ini ./
COPY api/alembic ./alembic
COPY api/src ./src
COPY api/app.py ./

RUN uv venv /opt/venv \
    && VIRTUAL_ENV=/opt/venv uv pip install --no-cache .

FROM python:3.14-slim-trixie AS runtime

ENV PATH="/opt/venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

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

USER airlock
EXPOSE 8600

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8600"]
