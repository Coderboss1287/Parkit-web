import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from fastapi.testclient import TestClient
from app.main import app
from app.config import settings
from app.database import SessionLocal
from app.models import ApiKey
from app.security import seed_default_key, verify_api_key, verify_admin_secret
from app.cache import ip_auth_rate_limiter, admin_failure_limiter, _tomtom_quota_tracker

settings.DEFAULT_DEMO_KEY = settings.DEFAULT_DEMO_KEY or "atlas_test_key_local_verification_only_1234"
settings.ADMIN_SECRET_KEY = settings.ADMIN_SECRET_KEY or "admin_test_secret_local_verification_only"

db_init = SessionLocal()
try:
    seed_default_key(db_init)
finally:
    db_init.close()

DEMO_KEY = settings.DEFAULT_DEMO_KEY
ADMIN_SECRET = settings.ADMIN_SECRET_KEY


def run_security_idor_tests():
    ip_auth_rate_limiter._requests.clear()
    admin_failure_limiter._requests.clear()

    with TestClient(app) as client:
        # 1. Missing and invalid X-API-Key rejected with 401
        assert client.get("/v1/maps/config").status_code == 401
        assert client.get("/v1/geocode/search?q=Mumbai").status_code == 401
        assert client.get("/v1/places/nearby?lat=19.07&lon=72.87").status_code == 401
        assert client.get("/v1/maps/config", headers={"X-API-Key": "bogus_key"}).status_code == 401

        # 2. Negative control: bypassing verify_api_key temporarily allows unauthenticated 200;
        # removing override restores strict 401 enforcement.
        app.dependency_overrides[verify_api_key] = lambda: True
        try:
            bypass_res = client.get("/v1/maps/config")
            assert bypass_res.status_code == 200, "Negative control failed: expected 200 when auth dependency bypassed"
        finally:
            app.dependency_overrides.clear()
        assert client.get("/v1/maps/config").status_code == 401

        # 3. Standard user API key cannot access admin /v1/account/* routes (privilege escalation blocked)
        for method, path, body in [
            ("GET", "/v1/account/keys", None),
            ("GET", "/v1/account/usage", None),
            ("POST", "/v1/account/keys", {"name": "Privilege Escalation", "rate_limit_per_min": 300}),
            ("DELETE", "/v1/account/keys/1", None),
        ]:
            resp = client.request(method, path, headers={"X-API-Key": DEMO_KEY}, json=body)
            assert resp.status_code == 403, f"Expected 403 for {method} {path}, got {resp.status_code}"

        # 4. Negative control for admin secret override
        app.dependency_overrides[verify_admin_secret] = lambda: True
        try:
            assert client.get("/v1/account/keys").status_code == 200
        finally:
            app.dependency_overrides.clear()
        assert client.get("/v1/account/keys").status_code == 403

        # 5. Admin key lifecycle + revoked key immediately loses API access
        admin_failure_limiter._requests.clear()
        create_res = client.post(
            "/v1/account/keys",
            headers={"X-Admin-Secret": ADMIN_SECRET},
            json={"name": "IDOR Test Key", "rate_limit_per_min": 60},
        )
        assert create_res.status_code == 201, create_res.text
        created = create_res.json()
        new_raw_key = created["key"]
        new_key_id = created["id"]

        assert client.get("/v1/maps/config", headers={"X-API-Key": new_raw_key}).status_code == 200
        revoke_res = client.delete(f"/v1/account/keys/{new_key_id}", headers={"X-Admin-Secret": ADMIN_SECRET})
        assert revoke_res.status_code == 200
        assert client.get("/v1/maps/config", headers={"X-API-Key": new_raw_key}).status_code == 401
        ip_auth_rate_limiter._requests.clear()
        db_clean = SessionLocal()
        try:
            db_clean.query(ApiKey).filter(ApiKey.id == new_key_id).delete(synchronize_session=False)
            db_clean.commit()
        finally:
            db_clean.close()

        # 6. Admin secret brute-force triggers 429 lockout after 5 wrong attempts
        admin_failure_limiter._requests.clear()
        for _ in range(5):
            r = client.get("/v1/account/keys", headers={"X-Admin-Secret": "wrong-secret"})
            assert r.status_code == 403
        locked = client.get("/v1/account/keys", headers={"X-Admin-Secret": ADMIN_SECRET})
        assert locked.status_code == 429, f"Expected 429 lockout even for next attempt, got {locked.status_code}"
        admin_failure_limiter._requests.clear()

        # 6b. Unauthenticated/invalid-key IP flood triggers 429 lockout
        ip_auth_rate_limiter._requests.clear()
        for _ in range(60):
            r = client.get("/v1/maps/config", headers={"X-API-Key": "invalid_flood"})
            assert r.status_code == 401
        flood_locked = client.get("/v1/maps/config", headers={"X-API-Key": "invalid_flood"})
        assert flood_locked.status_code == 429, f"Expected 429 on IP auth flood, got {flood_locked.status_code}"
        ip_auth_rate_limiter._requests.clear()

        # 7. Input validation, Overpass injection blocking & TomTom quota bounds
        oversized_q = "a" * 200
        assert client.get(f"/v1/geocode/search?q={oversized_q}", headers={"X-API-Key": DEMO_KEY}).status_code == 422
        assert client.get("/v1/geocode/search?q=Mumbai&country_codes=in;drop", headers={"X-API-Key": DEMO_KEY}).status_code == 422
        assert client.get("/v1/traffic/flow/2/99/99", headers={"X-API-Key": DEMO_KEY}).status_code == 400
        assert client.get("/v1/traffic/incidents?bbox=-500,0,500,10", headers={"X-API-Key": DEMO_KEY}).status_code == 400
        assert client.get("/v1/traffic/incidents?bbox=0,0,40,40", headers={"X-API-Key": DEMO_KEY}).status_code == 400
        assert client.get('/v1/places/node_123");out;', headers={"X-API-Key": DEMO_KEY}).status_code in (400, 404)
        assert client.get("/v1/places/search?q=;;;()&lat=19.07&lon=72.87", headers={"X-API-Key": DEMO_KEY}).status_code == 400
        assert client.post(
            "/v1/distance/matrix",
            headers={"X-API-Key": DEMO_KEY},
            json={"origins": [[999.0, 0.0]], "destinations": [[19.0, 72.8]]},
        ).status_code == 422
        assert client.post(
            "/v1/route/traffic-aware",
            headers={"X-API-Key": DEMO_KEY},
            json={"origin": [19.0, 72.8], "destination": [19.1, 72.9], "departure_time": "invalid-date"},
        ).status_code == 422

        # Shared TomTom daily cap blocks /v1/route/traffic-aware once exhausted
        import datetime as _dt
        prev_key = settings.TOMTOM_API_KEY
        prev_tracker = dict(_tomtom_quota_tracker)
        try:
            settings.TOMTOM_API_KEY = "dummy_tomtom_test_only"
            _tomtom_quota_tracker["date"] = _dt.date.today().isoformat()
            _tomtom_quota_tracker["count"] = settings.MAX_TOMTOM_REQUESTS_PER_DAY
            cap_res = client.post(
                "/v1/route/traffic-aware",
                headers={"X-API-Key": DEMO_KEY},
                json={"origin": [19.0, 72.8], "destination": [19.1, 72.9]},
            )
            assert cap_res.status_code == 429, f"Expected shared TomTom daily cap 429, got {cap_res.status_code}"
        finally:
            settings.TOMTOM_API_KEY = prev_key
            _tomtom_quota_tracker.clear()
            _tomtom_quota_tracker.update(prev_tracker)

        # 8. Legacy SQLite /v1/parkit/auth/* routes are decommissioned
        assert client.post("/v1/parkit/auth/login", json={"email": "a@example.com", "password": "test"}).status_code == 404

    print("ALL BACKEND SECURITY & IDOR TESTS PASSED")


if __name__ == "__main__":
    run_security_idor_tests()
