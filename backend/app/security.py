import hashlib
import hmac
import secrets
import datetime
import time
from fastapi import Header, HTTPException, Depends, Request, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import ApiKey, UsageLog
from app.config import settings
from app.cache import rate_limiter, ip_auth_rate_limiter, admin_failure_limiter

def _get_client_ip(request: Request) -> str:
    if request and request.client and request.client.host:
        return request.client.host
    return "unknown"

def hash_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()

def generate_api_key(prefix: str = "atlas_live_") -> tuple[str, str, str]:
    token = secrets.token_hex(16)
    raw_key = f"{prefix}{token}"
    key_hash = hash_key(raw_key)
    masked_prefix = f"{raw_key[:15]}...{raw_key[-4:]}"
    return raw_key, key_hash, masked_prefix

def seed_default_key(db: Session):
    default_raw = (settings.DEFAULT_DEMO_KEY or "").strip()
    if not default_raw:
        return
    h = hash_key(default_raw)
    existing = db.query(ApiKey).filter(ApiKey.key_hash == h).first()
    if not existing:
        prefix = f"{default_raw[:15]}...{default_raw[-4:]}"
        new_key = ApiKey(
            key_hash=h,
            prefix=prefix,
            name="Default Production Demo Key",
            is_active=True,
            rate_limit_per_min=1000,
            created_at=datetime.datetime.now(datetime.timezone.utc)
        )
        db.add(new_key)
        db.commit()

async def verify_api_key(
    request: Request,
    x_api_key: str = Header(None, alias="X-API-Key", description="ATLAS MAPS API Key"),
    db: Session = Depends(get_db)
) -> ApiKey:
    client_ip = _get_client_ip(request)
    if ip_auth_rate_limiter.count_events(f"api_fail:{client_ip}", window_seconds=60.0) >= 60:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed authentication attempts. Please wait a minute and try again."
        )

    if not x_api_key:
        ip_auth_rate_limiter.record_event(f"api_fail:{client_ip}", window_seconds=60.0)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing 'X-API-Key' header. Please provide a valid ATLAS MAPS API key."
        )

    h = hash_key(x_api_key)
    api_key = db.query(ApiKey).filter(ApiKey.key_hash == h, ApiKey.is_active == True).first()

    if not api_key:
        ip_auth_rate_limiter.record_event(f"api_fail:{client_ip}", window_seconds=60.0)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or revoked 'X-API-Key'. Please verify your ATLAS MAPS credentials."
        )

    # Check rate limit
    if not rate_limiter.is_allowed(api_key.id, api_key.rate_limit_per_min, window_seconds=60.0):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Rate limit exceeded ({api_key.rate_limit_per_min} requests/minute). Please slow down."
        )

    # Update last_used_at
    api_key.last_used_at = datetime.datetime.now(datetime.timezone.utc)
    try:
        db.commit()
    except Exception:
        db.rollback()

    # Store on request state for logging middleware
    request.state.api_key_id = api_key.id
    return api_key

async def verify_admin_secret(
    request: Request,
    x_admin_secret: str = Header(None, alias="X-Admin-Secret", description="Admin Management Secret")
) -> bool:
    configured_secret = (settings.ADMIN_SECRET_KEY or "").strip()
    if not configured_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Admin endpoints are disabled until ADMIN_SECRET_KEY is configured."
        )

    client_ip = _get_client_ip(request)
    fail_key = f"admin_fail:{client_ip}"
    if admin_failure_limiter.count_events(fail_key, window_seconds=900.0) >= 5:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed admin authentication attempts. Please try again later."
        )

    if not x_admin_secret or not hmac.compare_digest(x_admin_secret, configured_secret):
        admin_failure_limiter.record_event(fail_key, window_seconds=900.0)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: A valid 'X-Admin-Secret' header is required."
        )

    admin_failure_limiter.clear_key(fail_key)
    return True

