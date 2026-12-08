"""Live target credential rotation drivers for Linux SSH, AD LDAPS, OT switches & MSSQL."""

from __future__ import annotations

import asyncio
import inspect
import os
import re
import ssl
from typing import Any

import asyncssh
from ldap3 import ALL, MODIFY_REPLACE, Connection, Server, Tls

from onepam.accounts.vault import AccountRecordOut, VaultAccountStore
from onepam.core.logging import get_logger
from onepam.koko_bridge.ssh_proxy import (
    PinnedHostKeySSHClient,
    parse_host_port,
    verify_host_key_fingerprint,
)

_logger = get_logger(__name__)

_POSIX_USER_RE = re.compile(r"^[a-z_][a-z0-9_.\-]{0,63}$")
_MSSQL_LOGIN_RE = re.compile(r"^[A-Za-z0-9_.\-@\\]{1,128}$")
_SWITCH_USER_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_.\-]{0,31}$")
_SWITCH_ERROR_RE = re.compile(
    r"(% invalid input|% incomplete command|authorization failed"
    r"|% bad secrets|% ambiguous command)",
    re.IGNORECASE,
)
_SWITCH_PROMPT_RE = re.compile(
    r"(?:[>#]\s*|\[confirm\]\s*|\[y/n\]\s*|password:\s*)$",
    re.IGNORECASE,
)


class LinuxSSHRotationDriver:
    """Rotates Linux/RTAC passwords via ``chpasswd`` stdin + post-rotation verify-before-commit."""

    driver_name = "linux_ssh"

    def __init__(
        self,
        *,
        vault_store: VaultAccountStore,
        address: str,
        ssh_host_key_fingerprint: str = "",
        rotation_meta: dict[str, Any] | None = None,
        production_mode: bool = False,
    ) -> None:
        self.vault_store = vault_store
        self.address = address
        self.ssh_host_key_fingerprint = ssh_host_key_fingerprint
        self.rotation_meta = rotation_meta or {}
        self.production_mode = production_mode

    async def rotate(self, account: AccountRecordOut, new_secret: str) -> dict[str, object]:
        """Rotate POSIX password over SSH stdin and verify login before committing to vault."""
        if not _POSIX_USER_RE.fullmatch(account.username):
            raise ValueError(f"Invalid POSIX username: {account.username!r}")
        if "\n" in new_secret or "\r" in new_secret or ":" in new_secret:
            raise ValueError("Rotated Linux secret contains forbidden control or ':' characters")
        if self.production_mode and not self.ssh_host_key_fingerprint.strip():
            raise ValueError(
                "SSH host key fingerprint is required in production_mode for asset "
                f"'{account.asset_id}'"
            )

        host, port = parse_host_port(self.address, default_port=22)
        if not host:
            raise ValueError(f"Asset '{account.asset_id}' missing SSH host for rotation")

        ssh_port = int(self.rotation_meta.get("ssh_port") or port)
        reconciler_id = str(self.rotation_meta.get("reconciler_account_id") or "")
        if reconciler_id:
            auth_secret = await self.vault_store.reveal_secret(reconciler_id)
            auth_user = str(self.rotation_meta.get("reconciler_username") or account.username)
        else:
            auth_secret = await self.vault_store.reveal_secret(account.id)
            auth_user = account.username

        use_sudo = bool(self.rotation_meta.get("sudo", False))
        chpasswd_cmd = "sudo -n chpasswd" if use_sudo else "chpasswd"
        fp = self.ssh_host_key_fingerprint.strip()
        ssh_opts: dict[str, Any] = (
            {
                "known_hosts": (),
                "client_factory": lambda fp_val=fp: PinnedHostKeySSHClient(fp_val),
            }
            if fp
            else {"known_hosts": None}
        )

        conn = await asyncssh.connect(
            host,
            port=ssh_port,
            username=auth_user,
            password=auth_secret,
            connect_timeout=5.0,
            **ssh_opts,
        )
        try:
            if self.ssh_host_key_fingerprint or self.production_mode:
                verify_host_key_fingerprint(
                    conn,
                    self.ssh_host_key_fingerprint,
                    production_mode=self.production_mode,
                )
            res = await conn.run(
                chpasswd_cmd,
                input=f"{account.username}:{new_secret}\n",
                check=False,
            )
            if res.exit_status != 0:
                stderr_txt = str(res.stderr or res.stdout or "").strip()
                raise RuntimeError(f"chpasswd exited {res.exit_status}: {stderr_txt}")
        finally:
            conn.close()
            await conn.wait_closed()

        # Verify login with the new secret before overwriting the vault
        verify_conn = await asyncssh.connect(
            host,
            port=ssh_port,
            username=account.username,
            password=new_secret,
            connect_timeout=5.0,
            **ssh_opts,
        )
        try:
            if self.ssh_host_key_fingerprint or self.production_mode:
                verify_host_key_fingerprint(
                    verify_conn,
                    self.ssh_host_key_fingerprint,
                    production_mode=self.production_mode,
                )
        finally:
            verify_conn.close()
            await verify_conn.wait_closed()

        await self.vault_store.mark_rotated(account.id, new_secret)
        return {
            "driver": self.driver_name,
            "host": host,
            "port": ssh_port,
            "verified": True,
        }


class ActiveDirectoryLDAPSRotationDriver:
    """Rotates Active Directory ``unicodePwd`` strictly over TLS-verified ``ldaps://``."""

    driver_name = "ad_ldaps"

    def __init__(
        self,
        *,
        vault_store: VaultAccountStore,
        ldaps_url: str,
        target_dn: str,
        bind_dn: str = "",
        verify_ssl: bool = True,
    ) -> None:
        self.vault_store = vault_store
        self.ldaps_url = ldaps_url.strip()
        self.target_dn = target_dn.strip()
        self.bind_dn = bind_dn.strip()
        self.verify_ssl = verify_ssl

    async def rotate(self, account: AccountRecordOut, new_secret: str) -> dict[str, object]:
        """Update Active Directory ``unicodePwd`` over LDAPS and verify re-bind."""
        if not self.ldaps_url.lower().startswith("ldaps://"):
            raise ValueError(
                f"ActiveDirectoryLDAPSRotationDriver requires ldaps:// URL (got {self.ldaps_url!r})"
            )
        if not self.target_dn:
            raise ValueError("Active Directory rotation requires 'target_dn' in rotation_meta")

        current_secret = await self.vault_store.reveal_secret(account.id)
        bind_identity = self.bind_dn or self.target_dn
        encoded_new = f'"{new_secret}"'.encode("utf-16-le")

        def _sync_rotate() -> None:
            tls_cfg = Tls(validate=ssl.CERT_REQUIRED if self.verify_ssl else ssl.CERT_NONE)
            server = Server(self.ldaps_url, use_ssl=True, tls=tls_cfg, get_info=ALL)
            with Connection(
                server,
                user=bind_identity,
                password=current_secret,
                auto_bind=True,
            ) as c:
                ok = c.modify(self.target_dn, {"unicodePwd": [(MODIFY_REPLACE, [encoded_new])]})
                if not ok:
                    raise RuntimeError(f"LDAPS unicodePwd modify failed: {c.result}")

            with Connection(server, user=self.target_dn, password=new_secret, auto_bind=True) as v:
                if not v.bound:
                    raise RuntimeError("Post-rotation LDAPS verification bind failed")

        await asyncio.to_thread(_sync_rotate)
        await self.vault_store.mark_rotated(account.id, new_secret)
        return {
            "driver": self.driver_name,
            "ldaps_url": self.ldaps_url,
            "target_dn": self.target_dn,
            "verified": True,
        }


class NetworkSwitchSSHRotationDriver:
    """Rotates privileged passwords on Cisco IE (IOS-XE) & Siemens RuggedCom ROS switches."""

    driver_name = "network_ssh"

    def __init__(
        self,
        *,
        vault_store: VaultAccountStore,
        address: str,
        vendor: str = "cisco_ie",
        ssh_host_key_fingerprint: str = "",
        rotation_meta: dict[str, Any] | None = None,
        production_mode: bool = False,
    ) -> None:
        self.vault_store = vault_store
        self.address = address
        self.vendor = vendor.lower()
        self.ssh_host_key_fingerprint = ssh_host_key_fingerprint
        self.rotation_meta = rotation_meta or {}
        self.production_mode = production_mode

    @staticmethod
    def _assert_no_cli_error(output: str, *, context: str) -> None:
        """Raise RuntimeError without leaking secrets when switch CLI reports an error."""
        match = _SWITCH_ERROR_RE.search(output)
        if match:
            raise RuntimeError(
                f"Switch rotation rejected during {context}: {match.group(0)}"
            )

    @staticmethod
    async def _probe_interactive_stdout(proc: Any) -> tuple[bool, str]:
        """Detect whether ``proc.stdout.read`` is an awaitable interactive stream."""
        stdout = getattr(proc, "stdout", None)
        read_fn = getattr(stdout, "read", None)
        if not callable(read_fn):
            return False, ""
        maybe_coro = read_fn(4096)
        if not inspect.isawaitable(maybe_coro):
            return False, ""
        try:
            first = await asyncio.wait_for(maybe_coro, timeout=1.0)
            return True, str(first or "")
        except TimeoutError:
            return True, ""

    @staticmethod
    async def _read_until_prompt(
        proc: Any,
        *,
        initial: str = "",
        timeout: float = 2.5,
        max_bytes: int = 65536,
    ) -> str:
        """Read bounded switch CLI output until a prompt, confirm token, or timeout."""
        buf = initial
        deadline = asyncio.get_running_loop().time() + timeout
        while len(buf) < max_bytes:
            if _SWITCH_ERROR_RE.search(buf) or _SWITCH_PROMPT_RE.search(buf.rstrip()):
                break
            remaining = deadline - asyncio.get_running_loop().time()
            if remaining <= 0:
                break
            try:
                chunk = await asyncio.wait_for(
                    proc.stdout.read(4096),
                    timeout=min(remaining, 0.25),
                )
            except TimeoutError:
                continue
            if not chunk:
                break
            buf += str(chunk)
        return buf

    async def _run_interactive_switch_session(
        self,
        proc: Any,
        cmds: list[str],
        *,
        initial_banner: str,
    ) -> None:
        """Drive user EXEC -> enable -> privileged EXEC -> config -> confirm save safely."""
        banner = await self._read_until_prompt(proc, initial=initial_banner, timeout=1.5)
        self._assert_no_cli_error(banner, context="banner")

        if self.vendor != "ruggedcom" and banner.rstrip().endswith(">"):
            proc.stdin.write("enable\n")
            await proc.stdin.drain()
            en_reply = await self._read_until_prompt(proc, timeout=2.5)
            self._assert_no_cli_error(en_reply, context="enable")
            if "password:" in en_reply.lower():
                enable_secret = str(self.rotation_meta.get("enable_secret") or "")
                if not enable_secret:
                    raise RuntimeError(
                        "Switch requested enable password but "
                        "rotation_meta.enable_secret is missing"
                    )
                proc.stdin.write(f"{enable_secret}\n")
                await proc.stdin.drain()
                en_pw_reply = await self._read_until_prompt(proc, timeout=2.5)
                self._assert_no_cli_error(en_pw_reply, context="enable-password")
                if not en_pw_reply.rstrip().endswith("#"):
                    raise RuntimeError("Switch failed to enter privileged EXEC (#) after enable")

        for idx, line in enumerate(cmds):
            proc.stdin.write(line + "\n")
            await proc.stdin.drain()
            reply = await self._read_until_prompt(proc, timeout=3.0)
            self._assert_no_cli_error(reply, context=f"step-{idx + 1}")
            lower_reply = reply.lower()
            if "[confirm]" in lower_reply or "destination filename" in lower_reply:
                proc.stdin.write("\n")
                await proc.stdin.drain()
                confirm_reply = await self._read_until_prompt(proc, timeout=3.0)
                self._assert_no_cli_error(confirm_reply, context="nvram-confirm")
            elif "[y/n]" in lower_reply or "[yes/no]" in lower_reply:
                proc.stdin.write("y\n")
                await proc.stdin.drain()
                confirm_reply = await self._read_until_prompt(proc, timeout=3.0)
                self._assert_no_cli_error(confirm_reply, context="nvram-confirm")

        proc.stdin.write("exit\n")
        await proc.stdin.drain()
        proc.stdin.write_eof()
        await asyncio.wait_for(proc.wait(), timeout=5.0)

    async def rotate(self, account: AccountRecordOut, new_secret: str) -> dict[str, object]:
        """Rotate switch local user secret via SSH and verify login (zero secret logging)."""
        if not _SWITCH_USER_RE.fullmatch(account.username):
            raise ValueError(f"Invalid switch username: {account.username!r}")
        if any(ch in new_secret for ch in ("\n", "\r", "\x00")):
            raise ValueError("Switch secret contains forbidden control characters")
        if self.production_mode and not self.ssh_host_key_fingerprint.strip():
            raise ValueError(
                "SSH host key fingerprint is required in production_mode for asset "
                f"'{account.asset_id}'"
            )

        host, port = parse_host_port(self.address, default_port=22)
        if not host:
            raise ValueError(f"Asset '{account.asset_id}' missing switch host")

        current_secret = await self.vault_store.reveal_secret(account.id)
        if self.vendor == "ruggedcom":
            cmds = [
                "admin",
                "users",
                f"passwd {account.username} {new_secret} {new_secret}",
                "exit",
            ]
        else:
            cmds = [
                "configure terminal",
                f"username {account.username} privilege 15 secret {new_secret}",
                "end",
                "write memory",
            ]

        fp = self.ssh_host_key_fingerprint.strip()
        ssh_opts: dict[str, Any] = (
            {
                "known_hosts": (),
                "client_factory": lambda fp_val=fp: PinnedHostKeySSHClient(fp_val),
            }
            if fp
            else {"known_hosts": None}
        )

        conn = await asyncssh.connect(
            host,
            port=port,
            username=account.username,
            password=current_secret,
            connect_timeout=5.0,
            **ssh_opts,
        )
        try:
            if self.ssh_host_key_fingerprint or self.production_mode:
                verify_host_key_fingerprint(
                    conn,
                    self.ssh_host_key_fingerprint,
                    production_mode=self.production_mode,
                )
            proc = await conn.create_process(term_type="vt100", encoding="utf-8", errors="replace")
            interactive, initial = await self._probe_interactive_stdout(proc)
            if interactive:
                await self._run_interactive_switch_session(proc, cmds, initial_banner=initial)
            else:
                for line in cmds:
                    proc.stdin.write(line + "\n")
                await proc.stdin.drain()
                proc.stdin.write_eof()
                await asyncio.wait_for(proc.wait(), timeout=5.0)
        finally:
            conn.close()
            await conn.wait_closed()

        verify_conn = await asyncssh.connect(
            host,
            port=port,
            username=account.username,
            password=new_secret,
            connect_timeout=5.0,
            **ssh_opts,
        )
        try:
            if self.ssh_host_key_fingerprint or self.production_mode:
                verify_host_key_fingerprint(
                    verify_conn,
                    self.ssh_host_key_fingerprint,
                    production_mode=self.production_mode,
                )
        finally:
            verify_conn.close()
            await verify_conn.wait_closed()

        await self.vault_store.mark_rotated(account.id, new_secret)
        return {
            "driver": self.driver_name,
            "vendor": self.vendor,
            "host": host,
            "verified": True,
        }


class MSSQLRotationDriver:
    """Rotates Microsoft SQL Server login passwords over TLS via optional MIT ``python-tds``."""

    driver_name = "mssql"

    def __init__(
        self,
        *,
        vault_store: VaultAccountStore,
        address: str,
        database: str = "master",
        verify_ssl: bool = True,
        production_mode: bool = False,
        cafile: str | None = None,
        encryption_mode: str | None = None,
    ) -> None:
        self.vault_store = vault_store
        self.address = address
        self.database = database
        self.verify_ssl = verify_ssl
        self.production_mode = production_mode
        self.cafile = cafile
        self.encryption_mode = encryption_mode or (
            "strict" if (verify_ssl or production_mode) else "login_only"
        )

    @staticmethod
    def _validate_login_identifier(username: str) -> str:
        """Strictly validate an MSSQL login identifier before bracket-quoting."""
        if (
            not username
            or not _MSSQL_LOGIN_RE.fullmatch(username)
            or any(ch in username for ch in ("]", "[", "'", '"', ";", "\x00", "\n", "\r"))
        ):
            raise ValueError(f"Invalid MSSQL login identifier: {username!r}")
        return username

    def _tls_connect_kwargs(self) -> dict[str, Any]:
        """Build TLS connection parameters supported by ``pytds.connect``."""
        strict_tls = self.encryption_mode == "strict" or self.verify_ssl or self.production_mode
        kwargs: dict[str, Any] = {
            "validate_host": strict_tls,
            "enc_login_only": False,
        }
        resolved_ca = self.cafile
        if not resolved_ca and strict_tls:
            default_ca = ssl.get_default_verify_paths().cafile
            if default_ca and os.path.isfile(default_ca):
                resolved_ca = default_ca
        if resolved_ca:
            kwargs["cafile"] = resolved_ca
        return kwargs

    async def rotate(self, account: AccountRecordOut, new_secret: str) -> dict[str, object]:
        """Execute ``ALTER LOGIN [name] WITH PASSWORD`` over TLS then verify reconnect."""
        login_name = self._validate_login_identifier(account.username)
        if "\x00" in new_secret or "\n" in new_secret or "\r" in new_secret:
            raise ValueError("MSSQL secret contains forbidden control characters")
        try:
            import pytds  # type: ignore[import-not-found]
        except ImportError as exc:
            _logger.warning("[onepam-rotator] python-tds missing for MSSQL rotation")
            raise RuntimeError(
                "Optional MIT driver 'python-tds' is required for MSSQL credential rotation."
            ) from exc

        host, port = parse_host_port(self.address, default_port=1433)
        current_secret = await self.vault_store.reveal_secret(account.id)
        escaped_new = new_secret.replace("'", "''")
        alter_sql = f"ALTER LOGIN [{login_name}] WITH PASSWORD = '{escaped_new}'"
        tls_kwargs = self._tls_connect_kwargs()

        def _sync_rotate() -> None:
            with pytds.connect(
                dsn=host,
                port=port,
                database=self.database,
                user=login_name,
                password=current_secret,
                timeout=5,
                **tls_kwargs,
            ) as conn:
                with conn.cursor() as cur:
                    cur.execute(alter_sql)
                conn.commit()
            with pytds.connect(
                dsn=host,
                port=port,
                database=self.database,
                user=login_name,
                password=new_secret,
                timeout=5,
                **tls_kwargs,
            ):
                pass

        await asyncio.to_thread(_sync_rotate)
        await self.vault_store.mark_rotated(account.id, new_secret)
        return {
            "driver": self.driver_name,
            "host": host,
            "port": port,
            "verified": True,
            "encryption_mode": self.encryption_mode,
            "tls_verified": bool(tls_kwargs.get("validate_host", False)),
        }
