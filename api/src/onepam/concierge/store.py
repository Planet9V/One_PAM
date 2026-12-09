"""Persistent PG18 and in-memory store for multi-session Airlock Concierge threads."""

from __future__ import annotations

import json
import sys
import uuid
from datetime import UTC, datetime
from typing import Any

import asyncpg

from onepam.concierge.models import (
    ActionStatus,
    ConciergeActionOut,
    ConciergeMessageOut,
    ConciergeThreadOut,
    SpecialistId,
)


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


class ConciergeStore:
    """Persists Concierge threads, messages, and confirmation action cards in PG18."""

    def __init__(self, database_url: str = "") -> None:
        """Initialize the store with optional PostgreSQL DSN.

        Args:
            database_url: Async-compatible PostgreSQL connection string or empty for in-memory.
        """
        self._database_url = database_url.strip()
        self._pool: asyncpg.Pool | None = None
        self._threads: dict[str, ConciergeThreadOut] = {}
        self._messages: dict[str, list[ConciergeMessageOut]] = {}
        self._actions: dict[str, ConciergeActionOut] = {}

    def attach_pool(self, pool: asyncpg.Pool) -> None:
        """Attach an existing asyncpg pool managed by the application lifespan."""
        self._pool = pool

    async def ensure_schema_and_load(self) -> None:
        """Attach PG18 pool when configured and ensure tables/cached records exist."""
        if self._pool is None and not self._database_url:
            return
        try:
            if self._pool is None:
                dsn = self._database_url.replace("postgresql+asyncpg://", "postgresql://")
                dsn = dsn.replace("postgres+asyncpg://", "postgresql://")
                self._pool = await asyncpg.create_pool(dsn, min_size=1, max_size=4)
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS pam_concierge_threads (
                        thread_id TEXT PRIMARY KEY,
                        username TEXT NOT NULL,
                        role TEXT NOT NULL,
                        specialist TEXT NOT NULL DEFAULT 'field_concierge',
                        title TEXT NOT NULL DEFAULT 'New Operational Thread',
                        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
                    );
                    CREATE TABLE IF NOT EXISTS pam_concierge_messages (
                        message_id TEXT PRIMARY KEY,
                        thread_id TEXT NOT NULL REFERENCES
                            pam_concierge_threads(thread_id) ON DELETE CASCADE,
                        sender TEXT NOT NULL,
                        content TEXT NOT NULL,
                        tool_calls_json JSONB NOT NULL DEFAULT '[]'::jsonb,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
                    );
                    CREATE TABLE IF NOT EXISTS pam_concierge_actions (
                        action_id TEXT PRIMARY KEY,
                        thread_id TEXT NOT NULL REFERENCES
                            pam_concierge_threads(thread_id) ON DELETE CASCADE,
                        username TEXT NOT NULL,
                        specialist TEXT NOT NULL,
                        tool_name TEXT NOT NULL,
                        title TEXT NOT NULL,
                        summary TEXT NOT NULL DEFAULT '',
                        args_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                        status TEXT NOT NULL DEFAULT 'pending_confirmation',
                        result_json JSONB NOT NULL DEFAULT '{}'::jsonb,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                        resolved_at TIMESTAMPTZ
                    );
                    """
                )
        except Exception as exc:  # noqa: BLE001
            sys.stderr.write(f"[onepam-concierge] PG18 attach skipped, using memory: {exc}\n")
            self._pool = None

    async def create_thread(
        self,
        *,
        username: str,
        role: str,
        specialist: SpecialistId,
        title: str,
    ) -> ConciergeThreadOut:
        """Create and persist a new Concierge conversation thread."""
        now = _now_iso()
        thread = ConciergeThreadOut(
            thread_id=f"thr-{uuid.uuid4().hex[:12]}",
            username=username,
            role=role,
            specialist=specialist,
            title=title.strip() or "New Operational Thread",
            created_at=now,
            updated_at=now,
        )
        self._threads[thread.thread_id] = thread
        self._messages.setdefault(thread.thread_id, [])

        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_concierge_threads (thread_id, username, role, specialist, title)
                    VALUES ($1, $2, $3, $4, $5)
                    """,
                    thread.thread_id,
                    thread.username,
                    thread.role,
                    thread.specialist,
                    thread.title,
                )
        return thread

    async def list_threads(
        self, *, username: str, include_all: bool = False
    ) -> list[ConciergeThreadOut]:
        """Return threads visible to the user sorted most recent first."""
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                if include_all:
                    rows = await conn.fetch(
                        """
                        SELECT thread_id, username, role, specialist, title, created_at, updated_at
                        FROM pam_concierge_threads
                        ORDER BY updated_at DESC
                        LIMIT 100
                        """
                    )
                else:
                    rows = await conn.fetch(
                        """
                        SELECT thread_id, username, role, specialist, title, created_at, updated_at
                        FROM pam_concierge_threads
                        WHERE username = $1
                        ORDER BY updated_at DESC
                        LIMIT 100
                        """,
                        username,
                    )
                return [
                    ConciergeThreadOut(
                        thread_id=row["thread_id"],
                        username=row["username"],
                        role=row["role"],
                        specialist=row["specialist"],
                        title=row["title"],
                        created_at=row["created_at"].isoformat(),
                        updated_at=row["updated_at"].isoformat(),
                    )
                    for row in rows
                ]

        items = [t for t in self._threads.values() if include_all or t.username == username]
        items.sort(key=lambda t: t.updated_at, reverse=True)
        return items

    async def get_thread(self, thread_id: str) -> ConciergeThreadOut | None:
        """Fetch a single thread by identifier."""
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                row = await conn.fetchrow(
                    """
                    SELECT thread_id, username, role, specialist, title, created_at, updated_at
                    FROM pam_concierge_threads
                    WHERE thread_id = $1
                    """,
                    thread_id,
                )
                if row is None:
                    return None
                return ConciergeThreadOut(
                    thread_id=row["thread_id"],
                    username=row["username"],
                    role=row["role"],
                    specialist=row["specialist"],
                    title=row["title"],
                    created_at=row["created_at"].isoformat(),
                    updated_at=row["updated_at"].isoformat(),
                )
        return self._threads.get(thread_id)

    async def delete_thread(self, thread_id: str) -> bool:
        """Delete a thread and cascade its messages/actions."""
        existed = thread_id in self._threads
        self._threads.pop(thread_id, None)
        self._messages.pop(thread_id, None)
        for act_id in [k for k, v in self._actions.items() if v.thread_id == thread_id]:
            self._actions.pop(act_id, None)

        if self._pool is not None:
            async with self._pool.acquire() as conn:
                res = await conn.execute(
                    "DELETE FROM pam_concierge_threads WHERE thread_id = $1",
                    thread_id,
                )
                return not res.endswith("0")
        return existed

    async def append_message(
        self,
        *,
        thread_id: str,
        sender: str,
        content: str,
        tool_calls: list[dict[str, Any]] | None = None,
    ) -> ConciergeMessageOut:
        """Persist a new message onto a thread and bump thread updated_at."""
        now = _now_iso()
        calls = tool_calls or []
        msg = ConciergeMessageOut(
            message_id=f"msg-{uuid.uuid4().hex[:12]}",
            thread_id=thread_id,
            sender=sender,  # type: ignore[arg-type]
            content=content,
            tool_calls=calls,
            created_at=now,
        )
        self._messages.setdefault(thread_id, []).append(msg)
        if thread_id in self._threads:
            self._threads[thread_id] = self._threads[thread_id].model_copy(
                update={"updated_at": now}
            )

        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_concierge_messages (
                        message_id, thread_id, sender, content, tool_calls_json
                    )
                    VALUES ($1, $2, $3, $4, $5::jsonb)
                    """,
                    msg.message_id,
                    thread_id,
                    sender,
                    content,
                    json.dumps(calls),
                )
                await conn.execute(
                    "UPDATE pam_concierge_threads SET updated_at = now() WHERE thread_id = $1",
                    thread_id,
                )
        return msg

    async def list_messages(self, thread_id: str) -> list[ConciergeMessageOut]:
        """Return chronological messages for a thread."""
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT message_id, thread_id, sender, content, tool_calls_json, created_at
                    FROM pam_concierge_messages
                    WHERE thread_id = $1
                    ORDER BY created_at ASC
                    """,
                    thread_id,
                )
                result: list[ConciergeMessageOut] = []
                for row in rows:
                    raw_calls = row["tool_calls_json"]
                    parsed_calls = (
                        json.loads(raw_calls)
                        if isinstance(raw_calls, str)
                        else list(raw_calls or [])
                    )
                    result.append(
                        ConciergeMessageOut(
                            message_id=row["message_id"],
                            thread_id=row["thread_id"],
                            sender=row["sender"],
                            content=row["content"],
                            tool_calls=parsed_calls,
                            created_at=row["created_at"].isoformat(),
                        )
                    )
                return result
        return list(self._messages.get(thread_id, []))

    async def create_action(
        self,
        *,
        thread_id: str,
        username: str,
        specialist: SpecialistId,
        tool_name: str,
        title: str,
        summary: str,
        args: dict[str, Any],
    ) -> ConciergeActionOut:
        """Persist a mutation action card awaiting explicit user confirmation."""
        action = ConciergeActionOut(
            action_id=f"act-{uuid.uuid4().hex[:12]}",
            thread_id=thread_id,
            username=username,
            specialist=specialist,
            tool_name=tool_name,
            title=title,
            summary=summary,
            args=args,
            status="pending_confirmation",
            result={},
            created_at=_now_iso(),
            resolved_at=None,
        )
        self._actions[action.action_id] = action
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_concierge_actions (
                        action_id, thread_id, username, specialist,
                        tool_name, title, summary, args_json, status
                    )
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'pending_confirmation')
                    """,
                    action.action_id,
                    thread_id,
                    username,
                    specialist,
                    tool_name,
                    title,
                    summary,
                    json.dumps(args),
                )
        return action

    async def get_action(self, action_id: str) -> ConciergeActionOut | None:
        """Fetch an action card by identifier."""
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                row = await conn.fetchrow(
                    """
                    SELECT action_id, thread_id, username, specialist, tool_name, title,
                           summary, args_json, status, result_json, created_at, resolved_at
                    FROM pam_concierge_actions
                    WHERE action_id = $1
                    """,
                    action_id,
                )
                if row is None:
                    return None
                args = (
                    json.loads(row["args_json"])
                    if isinstance(row["args_json"], str)
                    else dict(row["args_json"] or {})
                )
                result = (
                    json.loads(row["result_json"])
                    if isinstance(row["result_json"], str)
                    else dict(row["result_json"] or {})
                )
                return ConciergeActionOut(
                    action_id=row["action_id"],
                    thread_id=row["thread_id"],
                    username=row["username"],
                    specialist=row["specialist"],
                    tool_name=row["tool_name"],
                    title=row["title"],
                    summary=row["summary"],
                    args=args,
                    status=row["status"],
                    result=result,
                    created_at=row["created_at"].isoformat(),
                    resolved_at=row["resolved_at"].isoformat() if row["resolved_at"] else None,
                )
        return self._actions.get(action_id)

    async def list_actions(self, thread_id: str) -> list[ConciergeActionOut]:
        """List all action cards belonging to a thread."""
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT action_id, thread_id, username, specialist, tool_name, title,
                           summary, args_json, status, result_json, created_at, resolved_at
                    FROM pam_concierge_actions
                    WHERE thread_id = $1
                    ORDER BY created_at ASC
                    """,
                    thread_id,
                )
                items: list[ConciergeActionOut] = []
                for row in rows:
                    args = (
                        json.loads(row["args_json"])
                        if isinstance(row["args_json"], str)
                        else dict(row["args_json"] or {})
                    )
                    result = (
                        json.loads(row["result_json"])
                        if isinstance(row["result_json"], str)
                        else dict(row["result_json"] or {})
                    )
                    items.append(
                        ConciergeActionOut(
                            action_id=row["action_id"],
                            thread_id=row["thread_id"],
                            username=row["username"],
                            specialist=row["specialist"],
                            tool_name=row["tool_name"],
                            title=row["title"],
                            summary=row["summary"],
                            args=args,
                            status=row["status"],
                            result=result,
                            created_at=row["created_at"].isoformat(),
                            resolved_at=row["resolved_at"].isoformat()
                            if row["resolved_at"]
                            else None,
                        )
                    )
                return items
        return [a for a in self._actions.values() if a.thread_id == thread_id]

    async def resolve_action(
        self,
        action_id: str,
        *,
        status: ActionStatus,
        result: dict[str, Any] | None = None,
    ) -> ConciergeActionOut | None:
        """Update an action card status and outcome payload once confirmed or rejected."""
        resolved_at = _now_iso()
        existing = await self.get_action(action_id)
        if existing is None:
            return None
        updated = existing.model_copy(
            update={
                "status": status,
                "result": result or {},
                "resolved_at": resolved_at,
            }
        )
        self._actions[action_id] = updated
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    UPDATE pam_concierge_actions
                    SET status = $2,
                        result_json = $3::jsonb,
                        resolved_at = now()
                    WHERE action_id = $1
                    """,
                    action_id,
                    status,
                    json.dumps(result or {}),
                )
        return updated
