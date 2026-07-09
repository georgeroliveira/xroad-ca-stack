"""CA bootstrap — detect initialization state and run init.sh."""
from __future__ import annotations

import json
import os
import subprocess
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from .config import Settings, get_settings
from .exceptions import CAOperationError
from .logging_config import get_logger

logger = get_logger(__name__)

IDENTITY_FILE = "ca-identity.json"
INIT_MARKER = ".init"
INITIALIZED_MARKER = ".initialized"
CA_CERT = Path("certs") / "ca.cert.pem"
DEFAULT_INIT_SCRIPT = "/usr/local/bin/ca-init.sh"


@dataclass(frozen=True, slots=True)
class CaIdentity:
    """Public CA identity shown in the setup wizard and admin UI."""

    organization: str
    ca_common_name: str
    ocsp_common_name: str
    tsa_common_name: str
    initialized_at: datetime | None = None

    def to_dn_env(self) -> dict[str, str]:
        """Map identity fields to init.sh environment variables."""
        return {
            "DN_CA_O": self.organization,
            "DN_CA_CN": self.ca_common_name,
            "DN_OCSP_O": self.organization,
            "DN_OCSP_CN": self.ocsp_common_name,
            "DN_TSA_O": self.organization,
            "DN_TSA_CN": self.tsa_common_name,
        }

    def to_json_dict(self) -> dict[str, str]:
        """Serialize for ca-identity.json on the shared volume."""
        payload = {
            "organization": self.organization,
            "ca_common_name": self.ca_common_name,
            "ocsp_common_name": self.ocsp_common_name,
            "tsa_common_name": self.tsa_common_name,
        }
        if self.initialized_at is not None:
            payload["initialized_at"] = self.initialized_at.isoformat()
        return payload


def ca_root(settings: Settings | None = None) -> Path:
    """Return the CA filesystem root."""
    cfg = settings or get_settings()
    return Path(cfg.ca_dir)


def is_ca_initialized(settings: Settings | None = None) -> bool:
    """True when the root CA certificate exists on the shared volume."""
    root = ca_root(settings)
    return (root / CA_CERT).is_file()


def read_identity(settings: Settings | None = None) -> CaIdentity | None:
    """Load persisted identity metadata, if present."""
    path = ca_root(settings) / IDENTITY_FILE
    if not path.is_file():
        return None
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        logger.warning("ca_identity_read_failed", error=str(exc))
        return None

    initialized_at: datetime | None = None
    if raw.get("initialized_at"):
        try:
            initialized_at = datetime.fromisoformat(str(raw["initialized_at"]))
        except ValueError:
            initialized_at = None

    return CaIdentity(
        organization=str(raw.get("organization", "")),
        ca_common_name=str(raw.get("ca_common_name", "")),
        ocsp_common_name=str(raw.get("ocsp_common_name", "")),
        tsa_common_name=str(raw.get("tsa_common_name", "")),
        initialized_at=initialized_at,
    )


def _resolve_init_script(settings: Settings) -> Path:
    """Pick the init script on disk — volume copy first, image fallback."""
    volume_script = Path(settings.ca_dir) / "init.sh"
    if volume_script.is_file():
        return volume_script
    return Path(DEFAULT_INIT_SCRIPT)


def _write_identity(identity: CaIdentity, settings: Settings) -> None:
    path = ca_root(settings) / IDENTITY_FILE
    path.write_text(
        json.dumps(identity.to_json_dict(), indent=2),
        encoding="utf-8",
    )


def _touch_markers(settings: Settings) -> None:
    root = ca_root(settings)
    for name in (INIT_MARKER, INITIALIZED_MARKER):
        marker = root / name
        marker.touch(exist_ok=True)


def initialize_ca(
    identity: CaIdentity,
    *,
    settings: Settings | None = None,
) -> CaIdentity:
    """Run init.sh with the supplied identity. Raises CAOperationError on failure."""
    cfg = settings or get_settings()
    if is_ca_initialized(cfg):
        raise CAOperationError(
            "CA is already initialized",
            status_code=409,
            detail="ca.cert.pem already exists",
        )

    script = _resolve_init_script(cfg)
    if not script.is_file():
        logger.error("ca_init_script_missing", path=str(script))
        raise CAOperationError(
            "CA initialization service is not configured correctly",
            status_code=503,
            detail=f"init script missing: {script}",
        )

    env = {**os.environ, **identity.to_dn_env()}
    try:
        result = subprocess.run(
            ["bash", str(script)],
            cwd=cfg.ca_dir,
            env=env,
            capture_output=True,
            timeout=cfg.subprocess_timeout_seconds * 2,
            check=False,
        )
    except subprocess.TimeoutExpired:
        logger.error("ca_init_timeout")
        raise CAOperationError(
            "CA initialization timed out",
            status_code=504,
            detail="init.sh exceeded the configured timeout",
        ) from None

    if result.returncode != 0:
        stderr = result.stderr.decode("utf-8", errors="replace").strip()
        logger.error(
            "ca_init_failed",
            returncode=result.returncode,
            stderr=stderr[:1000],
        )
        raise CAOperationError(
            "CA initialization failed",
            status_code=500,
            detail=stderr,
        )

    stamped = CaIdentity(
        organization=identity.organization,
        ca_common_name=identity.ca_common_name,
        ocsp_common_name=identity.ocsp_common_name,
        tsa_common_name=identity.tsa_common_name,
        initialized_at=datetime.now(timezone.utc).replace(tzinfo=None),
    )
    _write_identity(stamped, cfg)
    _touch_markers(cfg)
    logger.info(
        "ca_initialized",
        organization=stamped.organization,
        ca_common_name=stamped.ca_common_name,
    )
    return stamped
