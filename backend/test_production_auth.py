"""
Legacy verification notice:
PARKIT migrated authentication to Supabase Auth. The SQLite /v1/parkit/auth/* router
is intentionally unmounted from app.main. This test verifies legacy auth endpoints remain disabled.
See backend/test_security_idor.py for active FastAPI security and authorization tests.
"""

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def run_tests():
    resp = client.post("/v1/parkit/auth/login", json={
        "email": "user@example.com",
        "password": "invalid_placeholder"
    })
    assert resp.status_code == 404, f"Legacy /v1/parkit/auth/login should be 404, got {resp.status_code}"
    resp_signup = client.post("/v1/parkit/auth/signup", json={
        "name": "Test User",
        "email": "user@example.com",
        "password": "invalid_placeholder",
        "confirmPassword": "invalid_placeholder"
    })
    assert resp_signup.status_code == 404, f"Legacy /v1/parkit/auth/signup should be 404, got {resp_signup.status_code}"
    print("PASS: Legacy unmounted /v1/parkit/auth/* endpoints remain disabled (404)")

if __name__ == "__main__":
    run_tests()
