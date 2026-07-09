"""Shared pytest fixtures.

Strategy:
    * Production talks to Postgres via psycopg2.
    * Tests use an in-memory SQLite database. SQLModel's
      ``metadata.create_all`` builds the schema from the model classes
      directly — we don't run the ``migrations/*.sql`` files because
      they're Postgres-flavoured.
    * Subprocess calls (sign.py / revoke.py) are mocked.
    * Settings are injected via FastAPI's ``dependency_overrides`` so
      no environment variables need to be set when running pytest.
"""
from __future__ import annotations

import os
from collections.abc import Generator, Iterator
from typing import Any
from unittest.mock import patch

# Force a sentinel API key BEFORE Settings is imported so any module that
# instantiates Settings at import time still picks it up.
os.environ.setdefault("API_KEY", "test-api-key-1234567890")
os.environ.setdefault("DB_PASSWORD", "test-db-password")

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.engine import Engine
from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from src import db as db_module
from src.config import Settings, get_settings
from src.db import get_session
from src.main import create_app

TEST_API_KEY = "test-api-key-1234567890"


# --------------------------------------------------------------------------- #
#  Settings                                                                   #
# --------------------------------------------------------------------------- #

@pytest.fixture
def test_settings(tmp_path: Any) -> Settings:
    """Return a Settings instance scoped to the test environment.

    CA dir is a temp dir with a synthetic CA.cnf so the health-check passes
    when the test wants it to.
    """
    ca_dir = tmp_path / "ca"
    ca_dir.mkdir()
    (ca_dir / "CA.cnf").write_text("# fake CA.cnf for tests")
    for sub in ("certs", "private", "newcerts", "crl", "csr"):
        (ca_dir / sub).mkdir(exist_ok=True)

    return Settings(
        api_key=TEST_API_KEY,
        db_password="ignored-in-tests",
        ca_dir=str(ca_dir),
        sign_script="/nonexistent/sign.py",
        revoke_script="/nonexistent/revoke.py",
        environment="test",
        log_level="WARNING",
    )


# --------------------------------------------------------------------------- #
#  Database                                                                   #
# --------------------------------------------------------------------------- #

@pytest.fixture
def engine() -> Iterator[Engine]:
    """In-memory SQLite engine. Schema built from SQLModel metadata."""
    eng = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(eng)
    db_module.reset_engine_for_tests(eng)
    try:
        yield eng
    finally:
        db_module.reset_engine_for_tests(None)


@pytest.fixture
def session(engine: Engine) -> Iterator[Session]:
    """One session per test, rolled back at the end of the test."""
    with Session(engine) as s:
        yield s


# --------------------------------------------------------------------------- #
#  HTTP client                                                                #
# --------------------------------------------------------------------------- #

@pytest.fixture
def app(engine: Engine, test_settings: Settings) -> FastAPI:
    """Build the app with overridden settings + DB session."""
    application = create_app(test_settings)

    def override_settings() -> Settings:
        return test_settings

    def override_session() -> Generator[Session, None, None]:
        with Session(engine) as s:
            yield s

    application.dependency_overrides[get_settings] = override_settings
    application.dependency_overrides[get_session] = override_session
    return application


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    """TestClient with the API key already set on the headers."""
    with TestClient(app) as c:
        c.headers.update({"X-API-Key": TEST_API_KEY})
        yield c


@pytest.fixture
def unauthed_client(app: FastAPI) -> Iterator[TestClient]:
    """TestClient without the X-API-Key header set."""
    with TestClient(app) as c:
        yield c


# --------------------------------------------------------------------------- #
#  Cryptography helpers                                                       #
# --------------------------------------------------------------------------- #

def _build_csr(
    *, country: str | None = "BR",
    organization: str | None = "Test Org",
    common_name: str | None = "test.xroad.local",
    key_size: int = 2048,
    invalidate_signature: bool = False,
) -> bytes:
    """Construct a CSR with controllable defects for validator tests."""
    key = rsa.generate_private_key(public_exponent=65537, key_size=key_size)
    parts: list[x509.NameAttribute] = []
    if country:
        parts.append(x509.NameAttribute(NameOID.COUNTRY_NAME, country))
    if organization:
        parts.append(x509.NameAttribute(NameOID.ORGANIZATION_NAME, organization))
    if common_name:
        parts.append(x509.NameAttribute(NameOID.COMMON_NAME, common_name))

    builder = x509.CertificateSigningRequestBuilder().subject_name(x509.Name(parts))
    csr = builder.sign(key, hashes.SHA256())
    pem = csr.public_bytes(serialization.Encoding.PEM)

    if invalidate_signature:
        # Flip a bit deep in the base64 body to break the signature.
        idx = len(pem) // 2
        pem = pem[:idx] + bytes([pem[idx] ^ 0x01]) + pem[idx + 1:]

    return pem


@pytest.fixture
def make_csr() -> Any:
    """Factory fixture for tests that want custom CSR shapes."""
    return _build_csr


@pytest.fixture
def valid_csr_pem() -> bytes:
    """A normal, valid PEM CSR."""
    return _build_csr()


# --------------------------------------------------------------------------- #
#  Subprocess mock                                                            #
# --------------------------------------------------------------------------- #

@pytest.fixture
def mock_sign_subprocess() -> Iterator[Any]:
    """Patch subprocess.run inside ca_operations to return a canned cert."""
    fixture_pem = _make_fixture_certificate()
    with patch("src.ca_operations.subprocess.run") as run, \
         patch("src.ca_operations.Path.is_file", return_value=True):
        run.return_value.returncode = 0
        run.return_value.stdout = fixture_pem.encode("utf-8")
        run.return_value.stderr = b""
        yield run


def _make_fixture_certificate() -> str:
    """Generate a self-signed cert for use as the canned subprocess output."""
    from datetime import datetime, timedelta, timezone

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = issuer = x509.Name([
        x509.NameAttribute(NameOID.COUNTRY_NAME, "BR"),
        x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Test Org"),
        x509.NameAttribute(NameOID.COMMON_NAME, "test.xroad.local"),
    ])
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(key.public_key())
        .serial_number(0x1A2B3C)
        .not_valid_before(datetime.now(timezone.utc))
        .not_valid_after(datetime.now(timezone.utc) + timedelta(days=365))
        .sign(key, hashes.SHA256())
    )
    return cert.public_bytes(serialization.Encoding.PEM).decode("utf-8")
