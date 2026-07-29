"""Unit tests for the standalone CA revocation script.

Like ``sign.py``, ``revoke.py`` is not part of the ``src`` package — it is
a standalone script baked into two container images:

    api/scripts/revoke.py  -> api/Dockerfile:71  -> ca-api image (the one
                                                    the API executes)
    ca/scripts/revoke.py   -> ca/Dockerfile      -> ca image

These tests load it by path and cover reason handling, the index.txt
parsing behind hold detection, the argv actually handed to ``openssl
ca``, and a guard against the two copies drifting apart.
"""
from __future__ import annotations

import hashlib
import importlib.util
from pathlib import Path
from types import ModuleType
from typing import Any
from unittest.mock import MagicMock, patch

import pytest

API_REVOKE = Path(__file__).parents[2] / "scripts" / "revoke.py"
CA_REVOKE = Path(__file__).parents[3] / "ca" / "scripts" / "revoke.py"


def _load(path: Path, name: str) -> ModuleType:
    """Import a standalone script by file path."""
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def revoke_module() -> ModuleType:
    """The copy that the ca-api container actually executes."""
    return _load(API_REVOKE, "ca_revoke_script")


@pytest.fixture
def ca_dir(revoke_module: ModuleType, tmp_path: Path, monkeypatch: Any) -> Path:
    """Point the script at a throwaway CA tree holding one certificate."""
    (tmp_path / "newcerts").mkdir()
    (tmp_path / "newcerts" / "0E.pem").write_text("-----BEGIN CERTIFICATE-----\n")
    (tmp_path / "crl").mkdir()

    monkeypatch.setattr(revoke_module, "CA_DIR", str(tmp_path))
    monkeypatch.setattr(revoke_module, "CA_CNF", str(tmp_path / "CA.cnf"))
    monkeypatch.setattr(revoke_module, "LOCK_DIR", str(tmp_path / "lock"))
    monkeypatch.setattr(revoke_module, "INDEX_PATH", str(tmp_path / "index.txt"))
    monkeypatch.setattr(revoke_module, "CRL_PATH", str(tmp_path / "crl" / "ca.crl.pem"))
    return tmp_path


def _openssl_calls(run: MagicMock) -> list[list[str]]:
    """The argv of every openssl invocation, in order."""
    return [call.args[0] for call in run.call_args_list]


# --------------------------------------------------------------------------- #
#  normalize_reason                                                           #
# --------------------------------------------------------------------------- #

def test_reason_passes_through_openssl_spelling(revoke_module: ModuleType) -> None:
    assert revoke_module.normalize_reason("keyCompromise") == "keyCompromise"
    assert revoke_module.normalize_reason("certificateHold") == "certificateHold"


def test_rfc_spelling_maps_to_openssl_spelling(revoke_module: ModuleType) -> None:
    """RFC 5280 writes cACompromise; openssl ca only answers to CACompromise."""
    assert revoke_module.normalize_reason("cACompromise") == "CACompromise"
    assert revoke_module.normalize_reason("CACOMPROMISE") == "CACompromise"


def test_invalid_reason_exits(revoke_module: ModuleType) -> None:
    with pytest.raises(SystemExit) as exc:
        revoke_module.normalize_reason("becauseIFeltLikeIt")

    assert exc.value.code == 1


def test_remove_from_crl_is_not_offered(revoke_module: ModuleType) -> None:
    """Only meaningful in a delta CRL; unhold is the supported route back."""
    assert "removeFromCRL" not in revoke_module.REASONS

    with pytest.raises(SystemExit):
        revoke_module.normalize_reason("removeFromCRL")


# --------------------------------------------------------------------------- #
#  index.txt parsing                                                          #
# --------------------------------------------------------------------------- #

def _index_row(status: str, revocation: str, serial: str) -> str:
    return f"{status}\t401231235959Z\t{revocation}\t{serial}\tunknown\t/CN=test\n"


def test_hold_is_detected_from_the_index(
    revoke_module: ModuleType, ca_dir: Path,
) -> None:
    (ca_dir / "index.txt").write_text(
        _index_row("R", "250101000000Z,certificateHold", "0E")
    )

    assert revoke_module.is_on_hold("0E") is True


def test_permanent_revocation_is_not_a_hold(
    revoke_module: ModuleType, ca_dir: Path,
) -> None:
    (ca_dir / "index.txt").write_text(
        _index_row("R", "250101000000Z,keyCompromise", "0E")
    )

    assert revoke_module.is_on_hold("0E") is False


def test_valid_certificate_is_not_a_hold(
    revoke_module: ModuleType, ca_dir: Path,
) -> None:
    (ca_dir / "index.txt").write_text(_index_row("V", "", "0E"))

    assert revoke_module.is_on_hold("0E") is False


def test_unpadded_serial_matches_the_padded_index_row(
    revoke_module: ModuleType, ca_dir: Path,
) -> None:
    """Serials stored before migration 002 arrive here without padding."""
    (ca_dir / "index.txt").write_text(
        _index_row("R", "250101000000Z,certificateHold", "0E")
    )

    assert revoke_module.is_on_hold("E") is True


def test_missing_index_is_not_a_hold(
    revoke_module: ModuleType, ca_dir: Path,
) -> None:
    assert revoke_module.is_on_hold("0E") is False


# --------------------------------------------------------------------------- #
#  revoke — the argv handed to openssl                                        #
# --------------------------------------------------------------------------- #

def test_default_reason_omits_the_crl_reason_flag(
    revoke_module: ModuleType, ca_dir: Path,
) -> None:
    """RFC 5280 5.3.1: prefer an absent reasonCode over unspecified(0).

    It also keeps the default path byte-identical to the behaviour that
    issued the certificates already in production.
    """
    ok = MagicMock(returncode=0, stdout="", stderr="")
    with patch.object(revoke_module.subprocess, "run", return_value=ok) as run:
        revoke_module.revoke("0E")

    revoke_argv = _openssl_calls(run)[0]
    assert "-revoke" in revoke_argv
    assert "-crl_reason" not in revoke_argv


def test_explicit_reason_reaches_openssl(
    revoke_module: ModuleType, ca_dir: Path,
) -> None:
    ok = MagicMock(returncode=0, stdout="", stderr="")
    with patch.object(revoke_module.subprocess, "run", return_value=ok) as run:
        revoke_module.revoke("0E", "keyCompromise")

    revoke_argv = _openssl_calls(run)[0]
    assert "-crl_reason" in revoke_argv
    assert revoke_argv[revoke_argv.index("-crl_reason") + 1] == "keyCompromise"


def test_revocation_refreshes_the_crl(
    revoke_module: ModuleType, ca_dir: Path,
) -> None:
    """OCSP reads index.txt, but CRL consumers must not wait for the hourly job."""
    ok = MagicMock(returncode=0, stdout="", stderr="")
    with patch.object(revoke_module.subprocess, "run", return_value=ok) as run:
        revoke_module.revoke("0E", "superseded")

    assert any("-gencrl" in argv for argv in _openssl_calls(run))


def test_hold_escalation_lifts_the_hold_first(
    revoke_module: ModuleType, ca_dir: Path,
) -> None:
    """openssl refuses to revoke an entry that is already 'R'.

    A suspended certificate later confirmed compromised has to go
    -valid then -revoke, inside one lock, so it is never readable as
    valid in between.
    """
    (ca_dir / "index.txt").write_text(
        _index_row("R", "250101000000Z,certificateHold", "0E")
    )
    ok = MagicMock(returncode=0, stdout="", stderr="")
    with patch.object(revoke_module.subprocess, "run", return_value=ok) as run:
        revoke_module.revoke("0E", "keyCompromise")

    calls = _openssl_calls(run)
    assert "-valid" in calls[0]
    assert "-revoke" in calls[1]
    assert calls[1][calls[1].index("-crl_reason") + 1] == "keyCompromise"


def test_holding_a_held_certificate_does_not_lift_it(
    revoke_module: ModuleType, ca_dir: Path,
) -> None:
    (ca_dir / "index.txt").write_text(
        _index_row("R", "250101000000Z,certificateHold", "0E")
    )
    ok = MagicMock(returncode=0, stdout="", stderr="")
    with patch.object(revoke_module.subprocess, "run", return_value=ok) as run:
        revoke_module.revoke("0E", "certificateHold")

    assert not any("-valid" in argv for argv in _openssl_calls(run))


def test_valid_certificate_is_revoked_without_a_preceding_valid(
    revoke_module: ModuleType, ca_dir: Path,
) -> None:
    (ca_dir / "index.txt").write_text(_index_row("V", "", "0E"))
    ok = MagicMock(returncode=0, stdout="", stderr="")
    with patch.object(revoke_module.subprocess, "run", return_value=ok) as run:
        revoke_module.revoke("0E", "superseded")

    assert "-valid" not in _openssl_calls(run)[0]


def test_failed_revocation_exits_nonzero(
    revoke_module: ModuleType, ca_dir: Path,
) -> None:
    failure = MagicMock(returncode=1, stdout="", stderr="ERROR:Already revoked")
    with patch.object(revoke_module.subprocess, "run", return_value=failure):
        with pytest.raises(SystemExit) as exc:
            revoke_module.revoke("0E")

    assert exc.value.code == 1


def test_lock_is_released_after_failure(
    revoke_module: ModuleType, ca_dir: Path,
) -> None:
    """A stuck lock directory blocks every later signature and revocation."""
    failure = MagicMock(returncode=1, stdout="", stderr="boom")
    with patch.object(revoke_module.subprocess, "run", return_value=failure):
        with pytest.raises(SystemExit):
            revoke_module.revoke("0E")

    assert not (ca_dir / "lock").exists()


# --------------------------------------------------------------------------- #
#  unhold                                                                     #
# --------------------------------------------------------------------------- #

def test_unhold_marks_the_entry_valid_and_refreshes_the_crl(
    revoke_module: ModuleType, ca_dir: Path,
) -> None:
    ok = MagicMock(returncode=0, stdout="", stderr="")
    with patch.object(revoke_module.subprocess, "run", return_value=ok) as run:
        revoke_module.unhold("0E")

    calls = _openssl_calls(run)
    assert "-valid" in calls[0]
    assert any("-gencrl" in argv for argv in calls)


# --------------------------------------------------------------------------- #
#  CLI parsing                                                                #
# --------------------------------------------------------------------------- #

def test_bare_serial_keeps_the_pre_reason_behaviour(
    revoke_module: ModuleType,
) -> None:
    assert revoke_module.parse_args(["0E"]) == ("revoke", "0E", "unspecified")


def test_reason_flag_is_parsed_and_normalized(revoke_module: ModuleType) -> None:
    assert revoke_module.parse_args(["0E", "--reason", "cACompromise"]) == (
        "revoke", "0E", "CACompromise",
    )


def test_unhold_flag_is_parsed(revoke_module: ModuleType) -> None:
    assert revoke_module.parse_args(["--unhold", "0E"]) == ("unhold", "0E", None)


@pytest.mark.parametrize(
    "argv",
    [
        [],
        ["0E", "extra"],
        ["0E", "--reason"],
        ["--unhold"],
        ["--unhold", "0E", "extra"],
    ],
)
def test_malformed_invocations_exit(
    revoke_module: ModuleType, argv: list[str],
) -> None:
    with pytest.raises(SystemExit) as exc:
        revoke_module.parse_args(argv)

    assert exc.value.code == 1


# --------------------------------------------------------------------------- #
#  Duplicate-source guard                                                     #
# --------------------------------------------------------------------------- #

def test_both_revoke_script_copies_are_identical() -> None:
    """api/scripts and ca/scripts feed different images and must not drift.

    Same failure mode the sign.py guard exists for: patching one copy
    ships an unfixed script in the other image.
    """
    api_digest = hashlib.sha256(API_REVOKE.read_bytes()).hexdigest()
    ca_digest = hashlib.sha256(CA_REVOKE.read_bytes()).hexdigest()

    assert api_digest == ca_digest, (
        "ca/scripts/revoke.py and api/scripts/revoke.py have diverged. "
        "Both are baked into container images at /usr/local/bin/revoke.py; "
        "apply every change to both copies."
    )
