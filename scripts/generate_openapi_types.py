#!/usr/bin/env python3
"""Generate deterministic TypeScript OpenAPI path & schema types from FastAPI."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
API_SRC = REPO_ROOT / "api" / "src"
DEFAULT_OUTPUT = REPO_ROOT / "web" / "src" / "lib" / "openapi.generated.ts"


def _load_openapi_schema() -> dict[str, Any]:
    if str(API_SRC) not in sys.path:
        sys.path.insert(0, str(API_SRC))
    os.environ.setdefault("AIRLOCK_DATABASE_URL", "")
    os.environ.setdefault("AIRLOCK_REDIS_URL", "")
    from onepam.core.config import AirlockSettings, generate_master_key
    from onepam.core.factory import create_app

    app = create_app(
        settings=AirlockSettings(
            allowed_hosts=["testserver", "localhost"],
            master_key=generate_master_key(),
            database_url="",
            redis_url="",
        )
    )
    return app.openapi()


def _ts_ident(name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_]", "_", name)
    if not cleaned or cleaned[0].isdigit():
        return f"Schema_{cleaned}"
    return cleaned


def _schema_to_ts(schema: Any, known_names: set[str], depth: int = 0) -> str:
    if not isinstance(schema, dict) or depth > 6:
        return "unknown"
    if "$ref" in schema:
        ref = str(schema["$ref"]).rsplit("/", 1)[-1]
        ident = _ts_ident(ref)
        return ident if ident in known_names else "Record<string, unknown>"
    if "enum" in schema and isinstance(schema["enum"], list) and schema["enum"]:
        return " | ".join(json.dumps(val) for val in schema["enum"])
    if "anyOf" in schema and isinstance(schema["anyOf"], list):
        parts = [_schema_to_ts(item, known_names, depth + 1) for item in schema["anyOf"]]
        return " | ".join(dict.fromkeys(parts))
    if "oneOf" in schema and isinstance(schema["oneOf"], list):
        parts = [_schema_to_ts(item, known_names, depth + 1) for item in schema["oneOf"]]
        return " | ".join(dict.fromkeys(parts))

    typ = schema.get("type")
    if typ == "string":
        return "string"
    if typ in {"integer", "number"}:
        return "number"
    if typ == "boolean":
        return "boolean"
    if typ == "null":
        return "null"
    if typ == "array":
        item_ts = _schema_to_ts(schema.get("items", {}), known_names, depth + 1)
        return f"Array<{item_ts}>"
    if typ == "object" or "properties" in schema:
        props = schema.get("properties") or {}
        if not props:
            addl = schema.get("additionalProperties")
            if isinstance(addl, dict):
                val_ts = _schema_to_ts(addl, known_names, depth + 1)
                return f"Record<string, {val_ts}>"
            return "Record<string, unknown>"
        required = set(schema.get("required") or [])
        fields: list[str] = []
        for prop_name in sorted(props):
            prop_ts = _schema_to_ts(props[prop_name], known_names, depth + 1)
            opt = "" if prop_name in required else "?"
            fields.append(f"{json.dumps(prop_name)}{opt}: {prop_ts}")
        return "{ " + "; ".join(fields) + " }"
    return "unknown"


def render_typescript(openapi: dict[str, Any]) -> str:
    """Render deterministic TypeScript contract declarations for paths & schemas."""
    paths = sorted((openapi.get("paths") or {}).keys())
    raw_schemas: dict[str, Any] = (openapi.get("components") or {}).get("schemas") or {}
    known_names = {_ts_ident(k) for k in raw_schemas}

    body_lines: list[str] = [
        f'export const OPENAPI_VERSION = {json.dumps(str(openapi.get("info", {}).get("version", "")))};',
        "",
        "export type ApiPath =",
    ]
    for idx, p in enumerate(paths):
        suffix = ";" if idx == len(paths) - 1 else ""
        body_lines.append(f"  | {json.dumps(p)}{suffix}")
    if not paths:
        body_lines.append("  never;")

    body_lines.append("")
    body_lines.append("export interface ApiPathOperations {")
    for p in paths:
        methods = sorted(
            m.upper()
            for m in (openapi["paths"][p] or {})
            if m.lower() in {"get", "post", "put", "patch", "delete", "options"}
        )
        method_union = " | ".join(json.dumps(m) for m in methods) or "never"
        body_lines.append(f"  {json.dumps(p)}: {method_union};")
    body_lines.append("}")
    body_lines.append("")

    for name in sorted(raw_schemas):
        ident = _ts_ident(name)
        schema_obj = raw_schemas[name]
        if isinstance(schema_obj, dict) and "properties" in schema_obj:
            props = schema_obj.get("properties") or {}
            required = set(schema_obj.get("required") or [])
            body_lines.append(f"export interface {ident} {{")
            for prop_name in sorted(props):
                prop_ts = _schema_to_ts(props[prop_name], known_names, 1)
                opt = "" if prop_name in required else "?"
                body_lines.append(f"  {json.dumps(prop_name)}{opt}: {prop_ts};")
            body_lines.append("}")
        else:
            alias_ts = _schema_to_ts(schema_obj, known_names, 1)
            body_lines.append(f"export type {ident} = {alias_ts};")

    body_lines.append("")
    body_lines.append("export interface ApiSchemas {")
    for name in sorted(raw_schemas):
        ident = _ts_ident(name)
        body_lines.append(f"  {json.dumps(name)}: {ident};")
    body_lines.append("}")
    body_lines.append("")

    body = "\n".join(body_lines)
    schema_hash = hashlib.sha256(body.encode("utf-8")).hexdigest()[:16]
    header = (
        "// Auto-generated by scripts/generate_openapi_types.py — DO NOT EDIT MANUALLY.\n"
        f'export const OPENAPI_SCHEMA_HASH = "{schema_hash}";\n'
    )
    return header + body


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument(
        "--check",
        action="store_true",
        help="Exit non-zero if generated file differs from --output.",
    )
    args = parser.parse_args()

    rendered = render_typescript(_load_openapi_schema())
    if args.check:
        if not args.output.is_file():
            sys.stderr.write(f"Missing OpenAPI contract file: {args.output}\n")
            return 1
        existing = args.output.read_text(encoding="utf-8")
        if existing != rendered:
            sys.stderr.write(
                "OpenAPI contract drift detected! Run: "
                "cd api && uv run python ../scripts/generate_openapi_types.py\n"
            )
            return 1
        sys.stdout.write(f"OpenAPI contract verified ({len(rendered)} bytes, zero drift).\n")
        return 0

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(rendered, encoding="utf-8")
    sys.stdout.write(f"Wrote {args.output} ({len(rendered)} bytes).\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
