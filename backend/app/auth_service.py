import logging
import os
import re
import secrets
import time
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, Request
from sqlalchemy.orm import Session

from .db import get_db
from .errors import AppError
from .models import User

log = logging.getLogger("uvicorn.error")

ALGORITHM = "HS256"
COOKIE_NAME = "access_token"
EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "60"))
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").lower() == "true"
ALLOWED_DOMAIN = os.getenv("ALLOWED_EMAIL_DOMAIN", "").strip().lower()
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MAX_FAILED, WINDOW_SECONDS = 5, 15 * 60

SECRET = os.getenv("JWT_SECRET")
if not SECRET:
    SECRET = secrets.token_urlsafe(48)
    log.warning("JWT_SECRET belum diisi: memakai secret acak sementara (semua sesi hilang tiap server restart). "
                "Isi JWT_SECRET di .env.")

_hasher = PasswordHasher()
_DUMMY_HASH = _hasher.hash("password-palsu-untuk-menyamakan-waktu")
_failed: dict = {}  # (email, ip) -> daftar waktu gagal login. Di memori, hilang saat server restart.


def normalize_email(email: str) -> str:
    return email.strip().lower()


def check_email(email: str) -> None:
    if not EMAIL_RE.match(email):
        raise AppError(422, "INVALID_EMAIL", "Format email tidak valid.", field="email")
    allowed = os.getenv("ALLOWED_EMAIL_DOMAIN", ALLOWED_DOMAIN).strip().lower()
    if allowed and not email.endswith(allowed):
        raise AppError(422, "EMAIL_DOMAIN_NOT_ALLOWED",
                       f"Gunakan email instansi berakhiran {allowed}.", field="email")


def hash_password(plain: str) -> str:
    return _hasher.hash(plain)


def verify_password(plain: str, hashed: str | None) -> bool:
    """Kalau user tidak ada, tetap verifikasi ke hash palsu supaya waktu responsnya mirip."""
    try:
        return _hasher.verify(hashed or _DUMMY_HASH, plain) and hashed is not None
    except (VerificationError, InvalidHashError):
        return False


def ensure_not_blocked(email: str, ip: str) -> None:
    now = time.time()
    hits = [t for t in _failed.get((email, ip), []) if now - t < WINDOW_SECONDS]
    _failed[(email, ip)] = hits
    if len(hits) >= MAX_FAILED:
        raise AppError(429, "TOO_MANY_ATTEMPTS", "Terlalu banyak percobaan login.",
                       detail="Coba lagi dalam 15 menit.")


def record_failure(email: str, ip: str) -> None:
    _failed.setdefault((email, ip), []).append(time.time())


def clear_failures(email: str, ip: str) -> None:
    _failed.pop((email, ip), None)


def create_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode({"sub": str(user.id), "iat": now, "exp": now + timedelta(minutes=EXPIRE_MINUTES)},
                      SECRET, algorithm=ALGORITHM)


def public_user(u: User) -> dict:
    return {"id": u.id, "email": u.email, "nama": u.nama, "instansi": u.instansi, "role": u.role}


def get_optional_user(request: Request, db: Session = Depends(get_db)) -> User | None:
    """Ambil user dari cookie (browser) atau header Authorization: Bearer. Return None jika tidak ada token."""
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.lower().startswith("bearer "):
            token = auth[7:].strip()
    if not token:
        return None
    try:
        user_id = int(jwt.decode(token, SECRET, algorithms=[ALGORITHM])["sub"])
    except jwt.ExpiredSignatureError:
        raise AppError(401, "SESSION_EXPIRED", "Sesi Anda sudah berakhir.", detail="Silakan login kembali.")
    except Exception:
        raise AppError(401, "INVALID_TOKEN", "Sesi tidak valid.", detail="Silakan login kembali.")
    user = db.get(User, user_id)
    if user is None:
        raise AppError(401, "INVALID_TOKEN", "Sesi tidak valid.", detail="Silakan login kembali.")
    return user


def get_current_user(user: User | None = Depends(get_optional_user)) -> User:
    """Identitas dari cookie (browser) atau header Authorization: Bearer (alat uji)."""
    if user is None:
        raise AppError(401, "NOT_LOGGED_IN", "Anda belum login.", detail="Silakan login terlebih dahulu.")
    return user