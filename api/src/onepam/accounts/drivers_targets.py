"""Live target credential rotation drivers for Linux SSH, AD LDAPS, OT switches & MSSQL."""

from __future__ import annotations

import asyncio
import re
import ssl
import sys
from typing import Any

import asyncssh
from ldap3 import ALL, MODIFY_REPLACE, Connection, Server, Tls

from onepam.accounts.vault import AccountRecordOut, VaultAccountStore
from onepam.koko_bridge.ssh_proxy import (
    PinnedHostKeySSHClient,
    parse_host_port,
    verify_host_key_fingerprint,
)

_POSIX_USER_RE = re.compile(r"^[a-z_][a-z0-9_.\-]{0,63}$")
_MSSQL_LOGIN_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_.\-]{0,63}$")
_SWITCH_USER_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_.\-]{0,31}$")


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
        production_mode: bool = False,
    ) -> None:
        self.vault_store = vault_store
        self.address = address
        self.vendor = vendor.lower()
        self.ssh_host_key_fingerprint = ssh_host_key_fingerprint
        self.production_mode = production_mode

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
    ) -> None:
        self.vault_store = vault_store
        self.address = address
        self.database = database

    async def rotate(self, account: AccountRecordOut, new_secret: str) -> dict[str, object]:
        """Execute parameterized ``sp_password`` / login update on MSSQL then verify reconnect."""
        if not _MSSQL_LOGIN_RE.fullmatch(account.username):
            raise ValueError(f"Invalid MSSQL login identifier: {account.username!r}")
        try:
            import pytds  # type: ignore[import-not-found]
        except ImportError as exc:
            print("[onepam-rotator] python-tds missing for MSSQL rotation", file=sys.stderr)
            raise RuntimeError(
                "Optional MIT driver 'python-tds' is required for MSSQL credential rotation."
            ) from exc

        host, port = parse_host_port(self.address, default_port=1433)
        current_secret = await self.vault_store.reveal_secret(account.id)

        def _sync_rotate() -> None:
            with pytds.connect(
                dsn=host,
                port=port,
                database=self.database,
                user=account.username,
                password=current_secret,
                timeout=5,
            ) as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "EXEC sp_password @old = %s, @new = %s, @loginame = %s",
                        (current_secret, new_secret, account.username),
                    )
                conn.commit()
            with pytds.connect(
                dsn=host,
                port=port,
                database=self.database,
                user=account.username,
                password=new_secret,
                timeout=5,
            ):
                pass

        await asyncio.to_thread(_sync_rotate)
        await self.vault_store.mark_rotated(account.id, new_secret)
        return {
            "driver": self.driver_name,
            "host": host,
            "port": port,
            "verified": True,
        }
