import time
import datetime
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from app.config import settings
from app.database import engine, Base, SessionLocal
from app.security import seed_default_key
from app.models import UsageLog
from app.routers import (
    health,
    maps,
    geocode,
    route,
    distance,
    places,
    traffic,
    account
)

if settings.is_production and not (settings.ATLAS_SECRET_KEY or "").strip():
    raise RuntimeError("ATLAS_SECRET_KEY must be configured via environment variables in production.")

# Ensure tables exist immediately
Base.metadata.create_all(bind=engine)
db_init = SessionLocal()
try:
    seed_default_key(db_init)
finally:
    db_init.close()

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize SQLite schema
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_default_key(db)
    finally:
        db.close()
    yield

app = FastAPI(
    title="ATLAS MAPS API",
    description="Geospatial Engine for PARKIT Smart Parking Marketplace",
    version="1.0.0",
    lifespan=lifespan,
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None if settings.is_production else "/redoc",
    openapi_url=None if settings.is_production else "/openapi.json"
)

# Strict CORS allowlist (never combine wildcard '*' with credentials)
allowed_origins = ["https://coderboss1287.github.io"]
if not settings.is_production:
    allowed_origins.extend([
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000"
    ])

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-API-Key", "X-Admin-Secret"],
)

# Usage logging & latency tracking middleware
@app.middleware("http")
async def log_requests_middleware(request: Request, call_next):
    start_time = time.time()
    response = await call_next(request)
    duration_ms = round((time.time() - start_time) * 1000.0, 2)

    # Don't log /health and /docs checks to keep logs focused
    path = request.url.path
    if not (path.startswith("/docs") or path.startswith("/openapi.json") or path == "/health"):
        key_id = getattr(request.state, "api_key_id", None)
        client_ip = request.client.host if request.client else "unknown"

        db = SessionLocal()
        try:
            log_entry = UsageLog(
                key_id=key_id,
                endpoint=path,
                method=request.method,
                status_code=response.status_code,
                latency_ms=duration_ms,
                ip_address=client_ip,
                cached=False,
                timestamp=datetime.datetime.now(datetime.timezone.utc)
            )
            db.add(log_entry)
            db.commit()
        except Exception:
            db.rollback()
        finally:
            db.close()

    # Security & latency response headers
    response.headers["X-Response-Time-Ms"] = str(duration_ms)
    response.headers["X-Atlas-Engine"] = "ATLAS-MAPS-v1"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if path.startswith("/v1/account"):
        response.headers["Cache-Control"] = "no-store"
    if settings.is_production:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response

# Register routers (Legacy /v1/parkit/* router decommissioned; Supabase is the single source of truth)
app.include_router(health.router)
app.include_router(maps.router)
app.include_router(geocode.router)
app.include_router(route.router)
app.include_router(distance.router)
app.include_router(places.router)
app.include_router(traffic.router)
app.include_router(account.router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=(not settings.is_production))
