"""Thin ASGI entrypoint for Eigenia Airlock (`uvicorn app:app`)."""

from onepam.core.factory import create_app

app = create_app()
