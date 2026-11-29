"""Slim FastAPI application factory wiring middleware, state, lifespan, and routers."""

from __future__ import annotations

import sys
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware

from onepam import __version__
from onepam.core.config import AirlockSettings, get_settings
from onepam.core.state import AirlockState
from onepam.graph.engine import build_demo_critical_infra_graph
from onepam.routes import (
    board_router,
    graph_router,
    search_router,
    sentinel_router,
    sessions_router,
    system_router,
)
from onepam.search.embedder import Qwen3Embedder
from onepam.search.store import SessionSearchStore


def create_app(
    settings: AirlockSettings | None = None,
    *,
    search_store: SessionSearchStore | None = None,
) -> FastAPI:
    """Create and configure the Eigenia Airlock FastAPI application.

    Args:
        settings: Optional settings override (primarily for isolated unit tests).
        search_store: Optional injected search store (for isolated unit tests).

    Returns:
        FastAPI: Configured ASGI application with modular domain routers.
    """
    cfg = settings or get_settings()
    embedder = Qwen3Embedder(
        base_url=cfg.embed_base_url,
        model=cfg.embed_model,
        api_key=cfg.embed_api_key,
        dimensions=cfg.embed_dimensions,
        timeout_seconds=cfg.embed_timeout_seconds,
        query_instruct=cfg.embed_query_instruct,
        verify_ssl=cfg.verify_ssl,
    )
    store = search_store or SessionSearchStore(database_url=cfg.database_url, embedder=embedder)
    graph_engine = build_demo_critical_infra_graph()

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        try:
            await store.start()
            await store.ensure_schema()
            await store.seed_if_empty(organization=cfg.organization_name)
        except Exception as exc:  # noqa: BLE001
            print(
                f"[onepam-api] Startup search schema/seed skipped: {exc}",
                file=sys.stderr,
            )
        try:
            yield
        finally:
            try:
                await store.close()
            except Exception as exc:  # noqa: BLE001
                print(
                    f"[onepam-api] Shutdown cleanup skipped: {exc}",
                    file=sys.stderr,
                )

    app = FastAPI(
        title=cfg.brand_name,
        description=cfg.tagline,
        version=__version__,
        lifespan=lifespan,
    )
    app.state.airlock = AirlockState(
        settings=cfg,
        search_store=store,
        graph_engine=graph_engine,
    )

    app.add_middleware(TrustedHostMiddleware, allowed_hosts=cfg.allowed_hosts)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
    )

    app.include_router(system_router)
    app.include_router(graph_router)
    app.include_router(sentinel_router)
    app.include_router(board_router)
    app.include_router(sessions_router)
    app.include_router(search_router)

    return app
