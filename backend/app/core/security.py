from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from collections import defaultdict, deque
from threading import Lock
from typing import Any

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ed25519

from app.core.config import get_settings


# ---------------------------------------------------------------------------
# Password hashing (scrypt with 16-byte salt)
# ---------------------------------------------------------------------------

def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
    return f"scrypt$16384$8$1${base64.b64encode(salt).decode()}${base64.b64encode(derived).decode()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, n_s, r_s, p_s, salt_b64, hash_b64 = stored_hash.split("$")
        if scheme != "scrypt":
            return False
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(hash_b64)
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=int(n_s),
            r=int(r_s),
            p=int(p_s),
            dklen=len(expected),
        )
        return hmac.compare_digest(derived, expected)
    except Exception:
        return False


# ---------------------------------------------------------------------------
# Signed Session Tokens (HMAC-SHA256)
# ---------------------------------------------------------------------------

def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_signed_token(payload: dict[str, Any]) -> str:
    settings = get_settings()
    body = _b64url_encode(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    sig = hmac.new(settings.secret_key.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest()
    return f"{body}.{_b64url_encode(sig)}"


def verify_signed_token(token: str) -> dict[str, Any] | None:
    try:
        settings = get_settings()
        body, sig_b64 = token.split(".", 1)
        expected_sig = hmac.new(
            settings.secret_key.encode("utf-8"), body.encode("ascii"), hashlib.sha256
        ).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            return None
        payload = json.loads(_b64url_decode(body).decode("utf-8"))
        if payload.get("exp") and time.time() > float(payload["exp"]):
            return None
        return payload
    except Exception:
        return None


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


# ---------------------------------------------------------------------------
# Agent Cryptographic Identity & API Credentials
# ---------------------------------------------------------------------------

def generate_agent_identity() -> tuple[str, str]:
    """Generate an Ed25519 keypair for verifiable agent identity.
    Returns (public_key_pem, fingerprint_hex).
    """
    private_key = ed25519.Ed25519PrivateKey.generate()
    public_key = private_key.public_key()
    pub_bytes = public_key.public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    fingerprint = hashlib.sha256(pub_bytes).hexdigest()[:24]
    return pub_bytes.decode("utf-8"), f"ed25519:{fingerprint}"


def generate_agent_credential() -> tuple[str, str, str]:
    """Generate a high-entropy agent API key.
    Returns (raw_secret, prefix, sha256_hash).
    Raw secret is never stored; returned once to the creator.
    """
    prefix = f"tm_agt_{secrets.token_hex(4)}"
    secret_part = secrets.token_urlsafe(32)
    raw_secret = f"{prefix}.{secret_part}"
    return raw_secret, prefix, hash_token(raw_secret)


def verify_agent_signature(
    public_key_pem: str, payload_bytes: bytes, signature_b64: str
) -> bool:
    """Verify an Ed25519 detached signature against an agent's stored public key."""
    try:
        pub = serialization.load_pem_public_key(public_key_pem.encode("utf-8"))
        if not isinstance(pub, ed25519.Ed25519PublicKey):
            return False
        sig = base64.b64decode(signature_b64)
        pub.verify(sig, payload_bytes)
        return True
    except Exception:
        return False


# ---------------------------------------------------------------------------
# Sliding-window Rate Limiter (Redis when configured, thread-safe memory fallback)
# ---------------------------------------------------------------------------

class SlidingWindowRateLimiter:
    def __init__(self) -> None:
        self._lock = Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._redis_client = None
        self._redis_checked = False

    def _get_redis(self):
        if self._redis_checked:
            return self._redis_client
        self._redis_checked = True
        settings = get_settings()
        if not settings.redis_url:
            return None
        try:
            import redis

            client = redis.from_url(settings.redis_url, socket_connect_timeout=1, socket_timeout=1)
            client.ping()
            self._redis_client = client
        except Exception:
            self._redis_client = None
        return self._redis_client

    def check(self, key: str, limit: int, window_seconds: int = 60) -> tuple[bool, int]:
        r = self._get_redis()
        if r is not None:
            try:
                bucket_id = int(time.time() // window_seconds)
                redis_key = f"tm:rl:{key}:{bucket_id}"
                pipe = r.pipeline()
                pipe.incr(redis_key)
                pipe.expire(redis_key, window_seconds + 2)
                count, _ = pipe.execute()
                if int(count) > limit:
                    ttl = max(1, int(r.ttl(redis_key)))
                    return False, ttl
                return True, 0
            except Exception:
                pass

        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            q = self._buckets[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= limit:
                retry_after = max(1, int(q[0] + window_seconds - now))
                return False, retry_after
            q.append(now)
            return True, 0


rate_limiter = SlidingWindowRateLimiter()
