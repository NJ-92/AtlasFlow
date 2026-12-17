"""
AtlasFlow Business-edition license keys.

This file and everything else in `app/ee/` is under the AtlasFlow Commercial License
(see ee/LICENSE), not Apache-2.0.

A license key is `<base64url(JSON payload)>.<base64url(Ed25519 signature)>`, signed offline
with the vendor's private key (ee/tools/issue_license.py). The backend only holds the
public key, so keys can't be forged, and verification needs no network access (works in
air-gapped installs).

Payload fields:
  customer   - licensee name, shown in the UI
  tier       - "business" | "managed"
  features   - list of feature flags (see FEATURES); "*" = all
  seats      - max active users (0 = unlimited). Over the limit we warn, never lock out.
  expires    - ISO date. After expiry there is a GRACE_DAYS grace period, then Business
               features switch off and the platform keeps running as Community.
  issued     - ISO date
  license_id - unique id, for support/revocation lists

Honest limit: in open-core software the enforcement is contractual, not cryptographic -
the Community code is Apache-2.0 and anyone can edit it. The key proves entitlement and
makes accidental unlicensed use visible; the commercial license is what prohibits bypass.
"""
import base64
import json
import os
import threading
from datetime import date, datetime, timedelta

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from fastapi import HTTPException

# Feature flags gated behind the Business tier (per the Monetization & GTM plan).
FEATURES = {
    "sso": "SSO: OIDC and SAML 2.0 sign-in",
    "scim": "SCIM 2.0 user provisioning",
    "autoscaler": "Spark worker autoscaler",
    "ai_gateway": "AI Gateway: governed LLM routes, rate limits and logs",
    "pat_scopes": "Scoped personal access tokens (Community tokens are full-access only)",
}
GRACE_DAYS = 14

# Vendor public key (raw 32 bytes, base64). Its private half was generated on 2026-12-03 and
# handed to the owner separately. To rotate: run
# `python -m app.ee.tools.issue_license keygen` once and keep the private key offline.
PUBLIC_KEY_B64 = "j/efe+qx2xehE0Pqw0CAi+Pw2+kLjFybVmbkNe9c3WM="

_lock = threading.Lock()
_cached = {"key": None, "status": None}


def _b64d(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _public_key() -> Ed25519PublicKey:
    return Ed25519PublicKey.from_public_bytes(base64.b64decode(PUBLIC_KEY_B64))


def verify(key: str) -> dict:
    """Returns the payload of a correctly signed key; raises ValueError otherwise."""
    try:
        body, sig = key.strip().split(".")
        payload_bytes, sig_bytes = _b64d(body), _b64d(sig)
    except Exception:
        raise ValueError("Malformed license key")
    try:
        _public_key().verify(sig_bytes, payload_bytes)
    except (InvalidSignature, ValueError):
        raise ValueError("License key signature is not valid")
    payload = json.loads(payload_bytes)
    for field in ("customer", "tier", "features", "expires"):
        if field not in payload:
            raise ValueError(f"License key is missing '{field}'")
    return payload


def evaluate(payload: dict | None, today: date | None = None, active_users: int = 0) -> dict:
    """Turns a verified payload (or None) into the effective edition/status."""
    today = today or date.today()
    community = {"edition": "community", "status": "none", "features": [], "customer": None,
                 "expires": None, "seats": None, "active_users": active_users, "warnings": []}
    if not payload:
        return community
    expires = date.fromisoformat(payload["expires"][:10])
    feats = list(FEATURES) if "*" in payload["features"] else [f for f in payload["features"] if f in FEATURES]
    out = {"edition": payload["tier"], "status": "active", "features": feats, "customer": payload["customer"],
           "expires": expires.isoformat(), "seats": payload.get("seats", 0), "active_users": active_users,
           "license_id": payload.get("license_id"), "warnings": []}
    if today > expires + timedelta(days=GRACE_DAYS):
        return {**community, "status": "expired", "customer": payload["customer"], "expires": expires.isoformat(),
                "warnings": [f"License expired on {expires.isoformat()}; Business features are disabled."]}
    if today > expires:
        out["status"] = "grace"
        days_left = (expires + timedelta(days=GRACE_DAYS) - today).days
        out["warnings"].append(f"License expired on {expires.isoformat()}; Business features stop in {days_left} day(s).")
    elif (expires - today).days <= 30:
        out["warnings"].append(f"License expires on {expires.isoformat()}.")
    if out["seats"] and active_users > out["seats"]:
        out["warnings"].append(f"{active_users} active users exceeds the licensed {out['seats']} seats.")
    return out


def _load_key(db) -> str | None:
    from .. import models
    row = db.query(models.LicenseKey).order_by(models.LicenseKey.created_at.desc()).first()
    if row:
        return row.key
    return os.getenv("ATLASFLOW_LICENSE_KEY") or None


def status(db) -> dict:
    from .. import models
    key = _load_key(db)
    active = db.query(models.User).filter_by(is_active=True).count()
    payload = None
    invalid = None
    if key:
        try:
            payload = verify(key)
        except ValueError as e:
            invalid = str(e)
    st = evaluate(payload, active_users=active)
    if invalid:
        st["status"] = "invalid"
        st["warnings"].append(invalid)
    st["available_features"] = FEATURES
    return st


def has_feature(db, feature: str) -> bool:
    return feature in status(db)["features"]


def require_feature(db, feature: str):
    """Raises HTTP 402 when the feature isn't licensed. Use inside endpoint bodies."""
    if not has_feature(db, feature):
        raise HTTPException(
            402,
            f"'{FEATURES.get(feature, feature)}' is an AtlasFlow Business feature. "
            "Add a license key under Admin > License to enable it.",
        )


def install(db, key: str) -> dict:
    from .. import models
    verify(key)  # raises ValueError if bad
    db.add(models.LicenseKey(key=key.strip()))
    db.commit()
    return status(db)


def remove(db):
    from .. import models
    db.query(models.LicenseKey).delete()
    db.commit()
