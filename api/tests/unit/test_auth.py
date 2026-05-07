"""Unit tests for ``src.auth.require_api_key``.

Timing-safety is enforced by ``secrets.compare_digest`` — verifying the
*timing* itself from Python is unreliable, so we assert the function
*uses* compare_digest (by patching it) and behaves correctly across the
key/no-key/wrong-key cases.
"""
from __future__ import annotations

from secrets import compare_digest
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from src.auth import require_api_key
from src.config import Settings

GOOD_KEY = "right-key-1234567890"


def _make_settings(api_key: str = GOOD_KEY) -> Settings:
    return Settings(api_key=api_key, db_password="x" * 16)


def test_valid_key_passes() -> None:
    require_api_key(_make_settings(), GOOD_KEY)  # no raise


def test_missing_header_raises_401() -> None:
    with pytest.raises(HTTPException) as exc:
        require_api_key(_make_settings(), None)
    assert exc.value.status_code == 401
    assert "API key required" in str(exc.value.detail)


def test_wrong_key_raises_401() -> None:
    with pytest.raises(HTTPException) as exc:
        require_api_key(_make_settings(), "wrong-key-1234567890")
    assert exc.value.status_code == 401
    assert "Invalid API key" in str(exc.value.detail)


def test_uses_constant_time_compare() -> None:
    """Ensure secrets.compare_digest is the comparison primitive."""
    with patch("src.auth.compare_digest", wraps=compare_digest) as cd:
        require_api_key(_make_settings(), GOOD_KEY)
    cd.assert_called_once()
    args = cd.call_args.args
    assert args[0] == GOOD_KEY
    assert args[1] == GOOD_KEY


def test_empty_string_key_raises_401() -> None:
    """The header is present but empty — should still 401."""
    with pytest.raises(HTTPException) as exc:
        require_api_key(_make_settings(), "")
    assert exc.value.status_code == 401
