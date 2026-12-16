import uuid

from fastapi.testclient import TestClient

from app.main import app

PASSWORD = "ujicoba12345"
ERROR_KEYS = {"error_code", "message", "detail", "field", "timestamp"}


def new_email():
    return f"uji_{uuid.uuid4().hex[:8]}@test.go.id"


def register(c, email=None, **extra):
    email = email or new_email()
    body = {"nama": "Akun Uji", "email": email, "password": PASSWORD, **extra}
    return email, c.post("/auth/register", json=body)


def test_register_and_validation(monkeypatch):
    with TestClient(app) as c:
        email, r = register(c, instansi="Dinas Uji")
        assert r.status_code == 201
        assert r.json()["user"]["email"] == email and r.json()["user"]["instansi"] == "Dinas Uji"
        assert "password" not in r.text and "password_hash" not in r.text

        assert register(c, email)[1].status_code == 409                       # email sudah ada
        assert register(c, email.upper())[1].status_code == 409               # huruf besar dianggap sama

        # Default: domain email umum (mis. gmail.com) diperbolehkan
        umum = f"umum_{uuid.uuid4().hex[:8]}@gmail.com"
        assert c.post("/auth/register", json={"nama": "X Y", "email": umum, "password": PASSWORD}).status_code == 201

        # Jika ALLOWED_EMAIL_DOMAIN di-set, domain di luar itu ditolak
        monkeypatch.setenv("ALLOWED_EMAIL_DOMAIN", ".go.id")
        r = c.post("/auth/register", json={"nama": "X Y", "email": "ditolak@gmail.com", "password": PASSWORD})
        assert r.status_code == 422 and r.json()["error_code"] == "EMAIL_DOMAIN_NOT_ALLOWED"
        monkeypatch.delenv("ALLOWED_EMAIL_DOMAIN", raising=False)

        r = c.post("/auth/register", json={"nama": "X Y", "email": new_email(), "password": "pendek"})
        assert r.status_code == 422 and set(r.json()) == ERROR_KEYS


def test_login_me_logout_flow():
    with TestClient(app) as c:
        email, _ = register(c)
        assert c.get("/auth/me").status_code == 401

        r = c.post("/auth/login", json={"email": email, "password": PASSWORD})
        assert r.status_code == 200 and r.json()["user"]["email"] == email
        cookie = r.headers["set-cookie"].lower()
        assert "httponly" in cookie and "samesite=lax" in cookie
        assert "access_token" not in r.text                                   # token tidak ada di body

        assert c.get("/auth/me").json()["user"]["email"] == email
        assert c.post("/auth/logout").status_code == 200
        r = c.get("/auth/me")
        assert r.status_code == 401 and r.json()["error_code"] == "NOT_LOGGED_IN"


def test_wrong_password_and_unknown_email_look_the_same():
    with TestClient(app) as c:
        email, _ = register(c)
        a = c.post("/auth/login", json={"email": email, "password": "salah12345"})
        b = c.post("/auth/login", json={"email": new_email(), "password": "salah12345"})
        assert a.status_code == b.status_code == 401
        assert a.json()["error_code"] == b.json()["error_code"] == "INVALID_CREDENTIALS"
        assert a.json()["message"] == b.json()["message"]


def test_bearer_header_works_without_cookie():
    with TestClient(app) as c1:
        email, _ = register(c1)
        c1.post("/auth/login", json={"email": email, "password": PASSWORD})
        token = c1.cookies.get("access_token")
    with TestClient(app) as c2:
        r = c2.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert r.status_code == 200 and r.json()["user"]["email"] == email
        assert c2.get("/auth/me", headers={"Authorization": "Bearer ngawur"}).status_code == 401


def test_login_is_blocked_after_five_failures():
    with TestClient(app) as c:
        email, _ = register(c)
        for _ in range(5):
            assert c.post("/auth/login", json={"email": email, "password": "salah12345"}).status_code == 401
        r = c.post("/auth/login", json={"email": email, "password": PASSWORD})   # password benar pun ditahan
        assert r.status_code == 429 and r.json()["error_code"] == "TOO_MANY_ATTEMPTS"   