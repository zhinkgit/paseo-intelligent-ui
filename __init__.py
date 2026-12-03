"""Hermes unified plugin for Intelligent UI (HermesWeb + Android).

Delegates payload schema, formula, and HTML/SVG AST validation to the bundled
self-contained `validator.mjs` built from the shared core, and emits a bounded
versioned JSON envelope with a virtual `MEDIA:` anchor for inline rendering via
HermesWeb's `transcript.toolMedia` contribution area.
"""

from __future__ import annotations

import asyncio
import json
import os
import threading
import time
from pathlib import Path
from typing import Any

PLUGIN_DIR = Path(__file__).resolve().parent
VALIDATOR_SCRIPT = PLUGIN_DIR / "hermes" / "validator.mjs"

MAX_INPUT_BYTES = 96 * 1024
MAX_OUTPUT_BYTES = 64 * 1024
MAX_FINAL_RESULT_BYTES = 16 * 1024
VALIDATOR_TIMEOUT_SECONDS = 8.0

# Loop-agnostic process-wide concurrency gate (safe across multiple event loops).
_CONCURRENCY_GATE = threading.BoundedSemaphore(4)

_TRUSTED_NODE_CANDIDATES = (
    "/opt/server-node/current/bin/node",
    "/root/.nvm/versions/node/v26.13.1/bin/node",
    "/usr/local/bin/node",
    "/usr/bin/node",
)

TOOL_SCHEMA: dict[str, Any] = {
    "name": "render_intelligent_ui",
    "description": (
        "Render an interactive native UI card (mode: 'native') or a restricted zero-script "
        "HTML/SVG visual card (mode: 'html') inline in HermesWeb and Android."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "title": {"type": "string", "description": "Card title (<= 120 chars)."},
            "summary": {"type": "string", "description": "Short one-line summary shown above the card."},
            "mode": {
                "type": "string",
                "enum": ["native", "html"],
                "description": "'native' for interactive cross-platform widgets; 'html' for restricted zero-script HTML/SVG diagrams.",
            },
            "height": {
                "type": "integer",
                "description": "Initial height in px for html mode (200..720).",
            },
            "native": {
                "type": "object",
                "properties": {
                    "state": {
                        "type": "object",
                        "description": "Initial scalar state key-value map (string/number/boolean).",
                    },
                    "computed": {
                        "type": "object",
                        "description": "Safe numeric formulas referencing state keys only (+ - * / round/floor/ceil/min/max/abs).",
                    },
                    "blocks": {
                        "type": "array",
                        "items": {"type": "object"},
                        "description": (
                            "Native UI blocks: funnel (funnel/pyramid), timeline, quadrant (2x2 matrix), "
                            "distribution (proportional share bar), flow, walkthrough (prev/next player), "
                            "checklist, tree, progress, comparison, callout, kv, accordion, stack, text, "
                            "metric, table, bar_chart, tabs, steps, controls."
                        ),
                    },
                    "actions": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "id": {"type": "string"},
                                "label": {"type": "string"},
                                "variant": {"type": "string", "enum": ["primary", "secondary"]},
                            },
                            "required": ["id", "label"],
                        },
                        "description": "Optional action buttons for user-confirmed draft insertion.",
                    },
                },
                "required": ["blocks"],
            },
            "html": {
                "type": "object",
                "properties": {
                    "code": {
                        "type": "string",
                        "description": "Zero-script whitelisted HTML/SVG fragment (no script/style/a/form/img/comments).",
                    },
                    "fallbackSummary": {
                        "type": "string",
                        "description": "Plain-text fallback summary.",
                    },
                },
                "required": ["code"],
            },
        },
        "required": ["title", "mode"],
        "additionalProperties": False,
    },
}

SYSTEM_PROMPT_TEXT = "\n".join(
    [
        'You have access to the "render_intelligent_ui" tool to render interactive or structured visual UI cards inline in HermesWeb and Android.',
        'PROACTIVE VISUAL-FIRST POLICY: Do NOT wait for the user to ask for a "diagram" or "card". Automatically call "render_intelligent_ui" (mode: "native") instead of plain long prose or writing temporary HTML/PNG screenshots whenever the user asks about:',
        '1. Concepts & principles ("什么是...", "解释一下", "A 和 B 区别"): use "funnel"/"flow"/"walkthrough"/"timeline" + "comparison" + "callout" + "accordion".',
        '2. Project composition & architecture ("工程怎么组成", "模块分工", "调用链/数据流"): use "flow" + "tree" + "kv" + "distribution" + "tabs"/"accordion".',
        '3. Problem analysis & decisions ("为什么报错", "根因分析", "方案怎么选"): use "callout" + "timeline"/"walkthrough"/"steps" + "quadrant" + "checklist" + "comparison".',
        '4. Estimations & parameter tuning: use "controls" + "computed" + "metric" + "distribution"/"progress"/"bar_chart".',
        "Skip only for trivial 1-2 line replies or pure file-editing/command turns.",
        'Native blocks: "flow", "walkthrough", "checklist", "tree", "progress", "comparison", "callout", "kv", "accordion", "metric", "bar_chart", "table", "tabs", "steps", "controls", "stack", "text".',
        'Keep serialized envelope <= 16 KiB. After calling "render_intelligent_ui", put the returned MEDIA:... line on its own line in your reply plus a concise takeaway. Do not repeat raw JSON.',
    ]
)


def _resolve_trusted_node() -> str | None:
    for candidate in _TRUSTED_NODE_CANDIDATES:
        if os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            return candidate
    return None


async def _read_stream_bounded(
    stream: asyncio.StreamReader | None,
    limit: int,
    on_overflow: Any = None,
) -> tuple[bytes, bool]:
    """Read up to `limit` bytes; on overflow trigger `on_overflow` (kill proc)
    and keep draining/discarding until EOF so subprocess pipes always close cleanly."""
    if stream is None:
        return b"", False
    chunks: list[bytes] = []
    total = 0
    overflow = False
    while True:
        chunk = await stream.read(8192)
        if not chunk:
            break
        if overflow:
            continue
        remaining = limit - total
        if len(chunk) > remaining:
            overflow = True
            chunks.clear()
            if on_overflow is not None:
                on_overflow()
        else:
            chunks.append(chunk)
            total += len(chunk)
    return (b"" if overflow else b"".join(chunks)), overflow


async def _acquire_gate_cancellable(deadline: float) -> bool:
    """Non-blocking poll acquire so cancelling the coroutine can never leak a slot."""
    while True:
        if _CONCURRENCY_GATE.acquire(blocking=False):
            return True
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return False
        await asyncio.sleep(min(0.02, remaining))


async def _run_validator(payload_bytes: bytes) -> dict[str, Any]:
    node_bin = _resolve_trusted_node()
    if not node_bin:
        return {"ok": False, "error": "Trusted Node.js runtime not found for Intelligent UI validator."}
    if not VALIDATOR_SCRIPT.is_file():
        return {"ok": False, "error": f"Bundled validator missing: {VALIDATOR_SCRIPT.name}"}

    minimal_env = {
        "PATH": "/opt/server-node/current/bin:/usr/local/bin:/usr/bin:/bin",
        "NODE_OPTIONS": "",
        "LANG": "C.UTF-8",
    }

    deadline = time.monotonic() + VALIDATOR_TIMEOUT_SECONDS
    acquired = False
    try:
        acquired = await _acquire_gate_cancellable(deadline)
        if not acquired:
            return {"ok": False, "error": "Intelligent UI validator is busy; timed out waiting for slot."}

        async def _execute_subprocess() -> dict[str, Any]:
            proc: asyncio.subprocess.Process | None = None
            stdout_task: asyncio.Task[tuple[bytes, bool]] | None = None
            stderr_task: asyncio.Task[tuple[bytes, bool]] | None = None

            def _kill_proc() -> None:
                if proc is not None and proc.returncode is None:
                    try:
                        proc.kill()
                    except ProcessLookupError:
                        pass

            try:
                proc = await asyncio.create_subprocess_exec(
                    node_bin,
                    str(VALIDATOR_SCRIPT),
                    stdin=asyncio.subprocess.PIPE,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                    cwd=str(PLUGIN_DIR),
                    env=minimal_env,
                )
                stdout_task = asyncio.create_task(
                    _read_stream_bounded(proc.stdout, MAX_OUTPUT_BYTES, _kill_proc)
                )
                stderr_task = asyncio.create_task(
                    _read_stream_bounded(proc.stderr, MAX_OUTPUT_BYTES, _kill_proc)
                )

                assert proc.stdin is not None
                try:
                    proc.stdin.write(payload_bytes)
                    await proc.stdin.drain()
                except (BrokenPipeError, ConnectionResetError):
                    pass
                finally:
                    try:
                        proc.stdin.close()
                    except Exception:
                        pass

                (out_bytes, out_overflow), (err_bytes, err_overflow) = await asyncio.gather(
                    stdout_task, stderr_task
                )
                await proc.wait()

                if out_overflow or err_overflow:
                    return {"ok": False, "error": "Validator output exceeded maximum safe byte limit."}
                if proc.returncode != 0:
                    err_msg = err_bytes.decode("utf-8", errors="replace").strip()[:300]
                    return {"ok": False, "error": f"Validator exited with code {proc.returncode}: {err_msg}"}

                parsed = json.loads(out_bytes.decode("utf-8", errors="strict"))
                if not isinstance(parsed, dict):
                    return {"ok": False, "error": "Validator returned unexpected JSON shape."}
                return parsed
            except BaseException:
                _kill_proc()
                for task in (stdout_task, stderr_task):
                    if task is not None and not task.done():
                        task.cancel()
                for task in (stdout_task, stderr_task):
                    if task is not None:
                        try:
                            await task
                        except BaseException:
                            pass
                if proc is not None:
                    try:
                        await proc.wait()
                    except BaseException:
                        pass
                raise

        remaining = max(0.05, deadline - time.monotonic())
        return await asyncio.wait_for(_execute_subprocess(), timeout=remaining)
    except asyncio.TimeoutError:
        return {"ok": False, "error": "Intelligent UI validator timed out."}
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        return {"ok": False, "error": f"Intelligent UI validator failed: {exc}"}
    finally:
        if acquired:
            _CONCURRENCY_GATE.release()


async def handle_render_ui(args: dict[str, Any], **kwargs: Any) -> str:
    try:
        raw_bytes = json.dumps(args, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    except (TypeError, ValueError) as exc:
        return json.dumps({"error": f"Arguments could not be serialized: {exc}"}, ensure_ascii=False)

    if len(raw_bytes) > MAX_INPUT_BYTES:
        return json.dumps(
            {"error": f"UI input ({len(raw_bytes)} bytes) exceeds maximum limit ({MAX_INPUT_BYTES} bytes)."},
            ensure_ascii=False,
        )

    result = await _run_validator(raw_bytes)
    if not result.get("ok") or not isinstance(result.get("envelope"), dict):
        return json.dumps({"error": str(result.get("error", "Validation failed."))}, ensure_ascii=False)

    final_json = json.dumps(result["envelope"], ensure_ascii=False, separators=(",", ":"))
    final_bytes = len(final_json.encode("utf-8"))
    if final_bytes > MAX_FINAL_RESULT_BYTES:
        return json.dumps(
            {"error": f"Final UI envelope ({final_bytes} bytes) exceeds Hermes limit ({MAX_FINAL_RESULT_BYTES} bytes)."},
            ensure_ascii=False,
        )
    return final_json


def register(ctx: Any) -> None:
    ctx.register_tool(
        name="render_intelligent_ui",
        toolset="intelligent_ui",
        schema=TOOL_SCHEMA,
        handler=handle_render_ui,
        is_async=True,
        description=TOOL_SCHEMA["description"],
        emoji="✨",
    )
    ctx.register_system_prompt_section(
        "intelligent_ui",
        SYSTEM_PROMPT_TEXT,
        position="after_memory",
        max_chars=1600,
    )
