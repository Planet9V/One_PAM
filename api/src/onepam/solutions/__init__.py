"""Backend-supported business variation catalog, artifact resolver, and pilot lead store."""

from onepam.solutions.catalog import (
    SOLUTION_DEFINITIONS,
    get_solution_detail,
    list_solution_summaries,
    resolve_solution_artifact,
)
from onepam.solutions.models import (
    SolutionArtifactOut,
    SolutionDetailOut,
    SolutionLeadCreateIn,
    SolutionLeadOut,
    SolutionPricingTier,
    SolutionSummaryOut,
    SolutionTamSamSom,
)
from onepam.solutions.store import SOLUTION_LEAD_SCHEMA_STATEMENTS, SolutionLeadStore

__all__ = [
    "SOLUTION_DEFINITIONS",
    "SOLUTION_LEAD_SCHEMA_STATEMENTS",
    "SolutionArtifactOut",
    "SolutionDetailOut",
    "SolutionLeadCreateIn",
    "SolutionLeadOut",
    "SolutionLeadStore",
    "SolutionPricingTier",
    "SolutionSummaryOut",
    "SolutionTamSamSom",
    "get_solution_detail",
    "list_solution_summaries",
    "resolve_solution_artifact",
]
