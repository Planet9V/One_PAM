"""Engineering workstation backdrop generator (air-gap procedural SVG + Gemini/OpenAI)."""

from __future__ import annotations

import base64
import hashlib
import html
from typing import Any

import httpx
from fastapi import HTTPException

_SUPPORTED_PROVIDERS = {"procedural", "gemini", "openai_compatible"}


def generate_procedural_engineering_plate(
    prompt: str,
    style: str = "sapphire_hardware",
    theme: str = "dark",
) -> str:
    """Synthesize a deterministic 1600x720 ISA-101 architectural SVG backdrop data URI.

    Works 100% offline in air-gapped OT substations with zero network dependencies.
    Uses prompt + style hash to subtly vary chamfer geometry, vernier ticks, and datum lines.
    """
    digest = hashlib.sha256(f"{style}:{theme}:{prompt.strip()}".encode("utf-8")).digest()
    offset_a = (digest[0] % 90) - 45
    offset_b = (digest[1] % 120) - 60
    datum_y = 350 + (digest[2] % 110) - 55
    step_pitch = 48 + (digest[3] % 24)

    is_light = theme == "light" or style == "alabaster_lab"
    bg0 = "#eef0f4" if is_light else "#050608"
    bg1 = "#dfe3e9" if is_light else "#0d1016"
    stroke_major = "rgba(20,23,28,0.22)" if is_light else "rgba(255,255,255,0.16)"
    stroke_minor = "rgba(20,23,28,0.08)" if is_light else "rgba(255,255,255,0.06)"
    bevel_fill = "rgba(255,255,255,0.42)" if is_light else "rgba(18,22,30,0.46)"
    horizon_orange = "#C84B20"
    horizon_opacity = "0.72" if is_light else "0.85"

    grid_lines: list[str] = []
    for gx in range(0, 1601, step_pitch):
        grid_lines.append(
            f'<line x1="{gx}" y1="0" x2="{gx}" y2="720" stroke="{stroke_minor}" stroke-width="1"/>'
        )
    for gy in range(0, 721, step_pitch):
        grid_lines.append(
            f'<line x1="0" y1="{gy}" x2="1600" y2="{gy}" stroke="{stroke_minor}" stroke-width="1"/>'
        )

    architecture_layers: list[str] = []
    if style == "obsidian_substation":
        # Heavy perspective gallery ribs & brutalist concrete beams
        for i in range(5):
            x_left = 120 + i * 110 + offset_a
            x_right = 1480 - i * 110 + offset_a
            y_top = 40 + i * 28
            y_bot = 680 - i * 28
            architecture_layers.append(
                f'<rect x="{x_left}" y="{y_top}" width="{max(160, x_right - x_left)}" '
                f'height="{max(80, y_bot - y_top)}" fill="none" stroke="{stroke_major}" stroke-width="1.2"/>'
            )
    elif style == "orthographic_blueprint":
        # Concentric substation range rings & orthogonal busbars
        cx = 800 + offset_b
        cy = 360 + offset_a // 2
        for r in (110, 210, 320, 460):
            architecture_layers.append(
                f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="{stroke_major}" '
                f'stroke-width="1.1" stroke-dasharray="6 8"/>'
            )
        architecture_layers.append(
            f'<line x1="80" y1="{cy}" x2="1520" y2="{cy}" stroke="{stroke_major}" stroke-width="1.5"/>'
        )
        architecture_layers.append(
            f'<line x1="{cx}" y1="40" x2="{cx}" y2="680" stroke="{stroke_major}" stroke-width="1.5"/>'
        )
    else:
        # Sapphire milled hardware / Alabaster lab chamfered monolithic plates
        p1x = 180 + offset_a
        p2x = 840 + offset_b
        architecture_layers.append(
            f'<polygon points="{p1x + 28},95 790,95 790,605 {p1x},605 {p1x},123" '
            f'fill="{bevel_fill}" stroke="{stroke_major}" stroke-width="1.5"/>'
        )
        architecture_layers.append(
            f'<polygon points="{p2x + 28},125 {min(1480, p2x + 610)},125 {min(1480, p2x + 610)},615 '
            f'{p2x},615 {p2x},153" fill="{bevel_fill}" stroke="{stroke_major}" stroke-width="1.5"/>'
        )

    safe_tag = html.escape((prompt.strip() or style)[:42].upper())
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 720" width="1600" height="720">'
        "<defs>"
        '<linearGradient id="wsbg" x1="0%" y1="0%" x2="100%" y2="100%">'
        f'<stop offset="0%" stop-color="{bg0}"/>'
        f'<stop offset="100%" stop-color="{bg1}"/>'
        "</linearGradient>"
        "</defs>"
        '<rect width="1600" height="720" fill="url(#wsbg)"/>'
        + "".join(grid_lines)
        + "".join(architecture_layers)
        + f'<line x1="96" y1="{datum_y}" x2="1504" y2="{datum_y}" stroke="{horizon_orange}" '
        f'stroke-opacity="{horizon_opacity}" stroke-width="2"/>'
        + f'<circle cx="{260 + abs(offset_b)}" cy="{datum_y}" r="5" fill="{horizon_orange}"/>'
        + f'<text x="96" y="{datum_y - 12}" fill="{stroke_major}" font-size="12" '
        f'font-family="monospace">EIGENIA // {safe_tag}</text>'
        + "</svg>"
    )
    b64 = base64.b64encode(svg.encode("utf-8")).decode("ascii")
    return f"data:image/svg+xml;base64,{b64}"


def _build_engineering_art_prompt(user_prompt: str, style: str, theme: str) -> str:
    """Wrap an operator's prompt in strict ISA-101 monochrome + signal-orange direction."""
    base_dir = {
        "sapphire_hardware": (
            "Ultra-wide anamorphic studio macro photograph of CNC-milled matte black anodized "
            "aluminum hardware bezels and thick beveled smoked optical sapphire glass slabs"
        ),
        "obsidian_substation": (
            "Ultra-wide anamorphic architectural night photograph of a dark brutalist concrete "
            "and gunmetal steel electrical substation control gallery with smoked laminated glass"
        ),
        "alabaster_lab": (
            "Ultra-wide anamorphic architectural daylight photograph of a Swiss industrial "
            "laboratory with pale concrete walls, brushed silver aluminum benches, and frosted glass"
        ),
        "orthographic_blueprint": (
            "Clean high-craft dark slate architectural drafting composition with razor-sharp "
            "orthographic substation lines and minimal smoked glass geometry"
        ),
    }.get(style, "High-craft industrial engineering architectural studio photograph")
    mode_dir = "light daylight alabaster concrete palette" if theme == "light" else "deep carbon obsidian charcoal palette"
    return (
        f"{base_dir}. Subject detail: {user_prompt.strip() or 'critical infrastructure control room'}. "
        f"Color discipline: {mode_dir}, strict blacks/whites/greys with at most one subtle "
        "muted signal-orange (#C84B20) architectural datum line or machined detent. "
        "Zero neon, zero purple/cyan glow, zero text, clean negative space for transparent UI overlay."
    )


async def generate_workstation_background(
    *,
    prompt: str,
    style: str = "sapphire_hardware",
    theme: str = "dark",
    provider: str = "procedural",
    base_url: str = "",
    model: str = "imagen-3.0-generate-002",
    api_key: str = "",
    verify_ssl: bool = True,
) -> dict[str, Any]:
    """Generate an engineering workstation background data URL via procedural SVG, Gemini, or OpenAI-compatible API."""
    norm_provider = (provider or "procedural").strip().lower()
    if norm_provider not in _SUPPORTED_PROVIDERS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported background generator provider '{norm_provider}'",
        )

    if norm_provider == "procedural":
        data_url = generate_procedural_engineering_plate(prompt, style=style, theme=theme)
        return {
            "provider_used": "procedural",
            "model": "airgap-svg-v1",
            "data_url": data_url,
        }

    art_prompt = _build_engineering_art_prompt(prompt, style, theme)
    resolved_model = (model or "imagen-3.0-generate-002").strip()

    if norm_provider == "gemini":
        if not api_key.strip():
            raise HTTPException(
                status_code=400,
                detail="Gemini image generation requires an API key (or choose 'Air-Gap Procedural CAD').",
            )
        base = (base_url or "https://generativelanguage.googleapis.com").rstrip("/")
        async with httpx.AsyncClient(timeout=60.0, verify=verify_ssl) as client:
            if resolved_model.startswith("imagen"):
                url = f"{base}/v1beta/models/{resolved_model}:predict"
                body = {
                    "instances": [{"prompt": art_prompt}],
                    "parameters": {"sampleCount": 1, "aspectRatio": "16:9"},
                }
            else:
                url = f"{base}/v1beta/models/{resolved_model}:generateContent"
                body = {
                    "contents": [{"parts": [{"text": art_prompt}]}],
                    "generationConfig": {"responseModalities": ["IMAGE"]},
                }
            resp = await client.post(
                url,
                params={"key": api_key.strip()},
                json=body,
            )
            if resp.status_code >= 400:
                raise HTTPException(
                    status_code=502,
                    detail=f"Gemini image endpoint HTTP {resp.status_code}: {resp.text[:240]}",
                )
            data = resp.json()
            b64_img = ""
            mime = "image/png"
            preds = data.get("predictions") or []
            if preds and isinstance(preds[0], dict):
                b64_img = str(preds[0].get("bytesBase64Encoded") or "")
                mime = str(preds[0].get("mimeType") or "image/png")
            if not b64_img:
                candidates = data.get("candidates") or []
                for cand in candidates:
                    for part in (cand.get("content") or {}).get("parts") or []:
                        inline = part.get("inlineData") or part.get("inline_data") or {}
                        if inline.get("data"):
                            b64_img = str(inline["data"])
                            mime = str(inline.get("mimeType") or inline.get("mime_type") or "image/png")
                            break
                    if b64_img:
                        break
            if not b64_img:
                raise HTTPException(status_code=502, detail="Gemini response contained no image bytes")
            return {
                "provider_used": "gemini",
                "model": resolved_model,
                "data_url": f"data:{mime};base64,{b64_img}",
            }

    # openai_compatible (/v1/images/generations)
    if not base_url.strip():
        raise HTTPException(
            status_code=400,
            detail="openai_compatible background generation requires a Base URL (e.g., ComfyUI/OpenAI proxy).",
        )
    endpoint = base_url.rstrip("/")
    if not endpoint.endswith("/images/generations"):
        endpoint = f"{endpoint}/images/generations"
    headers: dict[str, str] = {"Content-Type": "application/json"}
    if api_key.strip():
        headers["Authorization"] = f"Bearer {api_key.strip()}"
    async with httpx.AsyncClient(timeout=60.0, verify=verify_ssl) as client:
        resp = await client.post(
            endpoint,
            headers=headers,
            json={
                "model": resolved_model or "dall-e-3",
                "prompt": art_prompt,
                "n": 1,
                "size": "1792x1024",
                "response_format": "b64_json",
            },
        )
        if resp.status_code >= 400:
            raise HTTPException(
                status_code=502,
                detail=f"Image endpoint HTTP {resp.status_code}: {resp.text[:240]}",
            )
        payload = resp.json()
        item = (payload.get("data") or [{}])[0]
        b64_img = str(item.get("b64_json") or "")
        if not b64_img:
            raise HTTPException(status_code=502, detail="Image endpoint did not return b64_json")
        return {
            "provider_used": "openai_compatible",
            "model": resolved_model,
            "data_url": f"data:image/png;base64,{b64_img}",
        }
