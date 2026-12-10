"""Modular FastAPI API routers for Eigenia Airlock."""

from onepam.koko_bridge.handshake import router as koko_handshake_router
from onepam.koko_bridge.router import router as koko_router
from onepam.routes.admin import router as admin_router
from onepam.routes.assets import router as assets_router
from onepam.routes.audits import router as audits_router
from onepam.routes.auth import router as auth_router
from onepam.routes.blueprint import router as blueprint_router
from onepam.routes.board import router as board_router
from onepam.routes.concierge import router as concierge_router
from onepam.routes.edge import router as edge_router
from onepam.routes.fips import router as fips_router
from onepam.routes.fleet import router as fleet_router
from onepam.routes.gateways import router as gateways_router
from onepam.routes.graph import router as graph_router
from onepam.routes.importers import router as importers_router
from onepam.routes.labs import router as labs_router
from onepam.routes.mcp import router as mcp_router
from onepam.routes.packs import router as packs_router
from onepam.routes.policies import router as policies_router
from onepam.routes.rdp_ws import router as rdp_ws_router
from onepam.routes.scim import router as scim_router
from onepam.routes.search import router as search_router
from onepam.routes.sentinel import router as sentinel_router
from onepam.routes.sessions import router as sessions_router
from onepam.routes.setup import router as setup_router
from onepam.routes.solutions import router as solutions_router
from onepam.routes.system import router as system_router
from onepam.routes.terminal_ws import router as terminal_ws_router
from onepam.routes.workflows import router as workflows_router

__all__ = [
    "admin_router",
    "assets_router",
    "audits_router",
    "auth_router",
    "blueprint_router",
    "board_router",
    "concierge_router",
    "edge_router",
    "fips_router",
    "fleet_router",
    "gateways_router",
    "graph_router",
    "importers_router",
    "koko_handshake_router",
    "koko_router",
    "labs_router",
    "mcp_router",
    "packs_router",
    "policies_router",
    "rdp_ws_router",
    "scim_router",
    "search_router",
    "sentinel_router",
    "sessions_router",
    "setup_router",
    "solutions_router",
    "system_router",
    "terminal_ws_router",
    "workflows_router",
]
