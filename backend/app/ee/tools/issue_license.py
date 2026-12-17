"""
Vendor-side tool: create the signing keypair and issue customer license keys.
Never ship the private key, never commit it, never put it on a customer server.

    # once: create the keypair, then paste the printed public key into
    # app/ee/licensing.py (PUBLIC_KEY_B64) and keep the private key file offline
    python -m app.ee.tools.issue_license keygen --out atlasflow-license-signing.key

    # per customer:
    python -m app.ee.tools.issue_license issue --key atlasflow-license-signing.key \
        --customer "Acme Corp" --tier business --seats 25 --expires 2027-12-31 [--features sso,scim]
"""
import argparse
import base64
import json
import os
import sys
import uuid
from datetime import date

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey


def _b64u(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def keygen(out: str):
    if os.path.exists(out):
        sys.exit(f"{out} already exists; refusing to overwrite a signing key")
    priv = Ed25519PrivateKey.generate()
    pem = priv.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    fd = os.open(out, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(pem)
    pub = priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    print("Private key written to", out, "(keep it offline, back it up)")
    print("PUBLIC_KEY_B64 =", base64.b64encode(pub).decode())


def sign(private_key: Ed25519PrivateKey, payload: dict) -> str:
    body = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode()
    return _b64u(body) + "." + _b64u(private_key.sign(body))


def issue(args):
    with open(args.key, "rb") as f:
        priv = serialization.load_pem_private_key(f.read(), password=None)
    date.fromisoformat(args.expires)
    payload = {
        "customer": args.customer, "tier": args.tier, "seats": args.seats, "expires": args.expires,
        "features": args.features.split(",") if args.features else ["*"],
        "issued": date.today().isoformat(), "license_id": "lic_" + uuid.uuid4().hex[:16],
    }
    print(sign(priv, payload))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    k = sub.add_parser("keygen")
    k.add_argument("--out", required=True)
    i = sub.add_parser("issue")
    i.add_argument("--key", required=True)
    i.add_argument("--customer", required=True)
    i.add_argument("--tier", choices=["business", "managed"], default="business")
    i.add_argument("--seats", type=int, default=0)
    i.add_argument("--expires", required=True, help="YYYY-MM-DD")
    i.add_argument("--features", default="", help="comma-separated; default all")
    a = ap.parse_args()
    keygen(a.out) if a.cmd == "keygen" else issue(a)


if __name__ == "__main__":
    main()
