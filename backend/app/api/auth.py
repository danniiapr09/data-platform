from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth_service import (COOKIE_NAME, COOKIE_SECURE, EXPIRE_MINUTES, check_email, clear_failures,
                            create_token, ensure_not_blocked, get_current_user, hash_password,
                            normalize_email, public_user, record_failure, verify_password)
from ..db import get_db
from ..errors import AppError
from ..models import AuditLog, User

router = APIRouter(prefix="/auth", tags=["auth"])


class RegisterBody(BaseModel):
    nama: str = Field(min_length=2, max_length=100)
    email: str = Field(max_length=150)
    password: str = Field(min_length=8, max_length=128)
    instansi: str | None = Field(None, max_length=200)


class LoginBody(BaseModel):
    email: str = Field(max_length=150)
    password: str = Field(max_length=128)


@router.post("/register", status_code=201)
def register(body: RegisterBody, db: Session = Depends(get_db)):
    email = normalize_email(body.email)
    check_email(email)
    if db.scalar(select(User).where(User.email == email)):
        raise AppError(409, "EMAIL_ALREADY_REGISTERED", "Email ini sudah terdaftar.", field="email")
    user = User(nama=body.nama.strip(), email=email, role="pegawai",
                password_hash=hash_password(body.password),
                instansi=(body.instansi or "").strip() or None)
    db.add(user)
    db.flush()
    db.add(AuditLog(user_id=user.id, aksi=f"register akun {user.id}"))
    db.commit()
    return {"user": public_user(user)}


@router.post("/login")
def login(body: LoginBody, request: Request, response: Response, db: Session = Depends(get_db)):
    email = normalize_email(body.email)
    ip = request.client.host if request.client else "unknown"
    ensure_not_blocked(email, ip)
    user = db.scalar(select(User).where(User.email == email))
    if not verify_password(body.password, user.password_hash if user else None):
        record_failure(email, ip)
        raise AppError(401, "INVALID_CREDENTIALS", "Email atau password salah.")  # sama untuk email tak dikenal
    clear_failures(email, ip)
    db.add(AuditLog(user_id=user.id, aksi="login"))
    db.commit()
    response.set_cookie(COOKIE_NAME, create_token(user), max_age=EXPIRE_MINUTES * 60,
                        httponly=True, samesite="lax", secure=COOKIE_SECURE, path="/")
    return {"user": public_user(user)}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return {"user": public_user(user)}


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"status": "ok"}