"""Pengamanan API: sesi JWT (cookie/Bearer) untuk browser dan kunci internal (X-API-Key) untuk server-to-server.

Role standar:
- pegawai: role default saat registrasi; dapat mengakses semua alur kerja data (upload, cleaning, review, edit, analisis, forecast, ekspor).
- admin: memiliki seluruh hak pegawai ditambah aksi administratif khusus (mis. hapus dataset).

Identitas pengguna diambil dari JWT jika login; header X-User/X-Role hanya dipakai sebagai fallback
saat panggilan server-to-server (X-API-Key) atau mode development tanpa REQUIRE_AUTH.
"""
import hmac
import os
from dataclasses import dataclass

from fastapi import Depends, Header, HTTPException, Request, Security
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .auth_service import get_optional_user
from .db import get_db
from .errors import AppError
from .models import Anomaly, Dataset, User

VALID_ROLES = ("pegawai", "admin")
DEFAULT_ROLE = "pegawai"

_api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)
_bearer_scheme = HTTPBearer(auto_error=False)


def _truthy(name: str) -> bool:
    return os.getenv(name, "").lower() in ("1", "true", "yes")


def _valid_api_key(key: str | None) -> bool:
    expected = os.getenv("INTERNAL_API_KEY")
    return bool(expected and key and hmac.compare_digest(key.encode(), expected.encode()))


def require_auth(
    request: Request,
    key: str | None = Security(_api_key_header),
    _bearer: HTTPAuthorizationCredentials | None = Security(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    """Wajibkan sesi JWT atau X-API-Key yang valid saat REQUIRE_AUTH=true atau INTERNAL_API_KEY diisi."""
    user = get_optional_user(request, db)
    if user is not None:
        return user
    if _valid_api_key(key):
        return None
    if _truthy("REQUIRE_AUTH"):
        raise AppError(401, "NOT_LOGGED_IN", "Anda belum login.", detail="Silakan login terlebih dahulu.")
    if os.getenv("INTERNAL_API_KEY"):
        raise HTTPException(401, "API key tidak valid.")
    return None  # mode development: REQUIRE_AUTH nonaktif dan INTERNAL_API_KEY belum diisi


# Alias untuk kompatibilitas impor lama
require_api_key = require_auth


@dataclass
class Actor:
    user: str | None
    role: str | None
    user_id: int | None = None

    @property
    def nama(self) -> str:
        return self.user or "tidak diketahui"


def get_actor(
    request: Request,
    x_user: str | None = Header(None),
    x_role: str | None = Header(None),
    db: Session = Depends(get_db),
) -> Actor:
    """Ambil identitas aktor. Jika ada JWT valid, abaikan header X-User/X-Role dari klien."""
    user = get_optional_user(request, db)
    if user is not None:
        return Actor(user=user.email, role=(user.role or DEFAULT_ROLE).lower(), user_id=user.id)
    return Actor(
        user=(x_user or "").strip()[:100] or None,
        role=(x_role or "").strip().lower()[:30] or None,
        user_id=None,
    )


def require_role(*roles: str):
    """Pembatas role per endpoint. Aktif saat ENFORCE_ROLES=true atau REQUIRE_AUTH=true."""
    allowed = {r.lower() for r in roles}

    def dependency(actor: Actor = Depends(get_actor)) -> Actor:
        if (_truthy("ENFORCE_ROLES") or _truthy("REQUIRE_AUTH")) and actor.role not in allowed:
            raise HTTPException(403, f"Aksi ini hanya untuk role: {', '.join(sorted(allowed))}.")
        return actor

    return dependency


def require_dataset_owner(
    request: Request,
    actor: Actor = Depends(get_actor),
    db: Session = Depends(get_db),
) -> None:
    """Isolasi data per akun: user JWT hanya boleh mengakses dataset miliknya sendiri (admin dapat melihat semua)."""
    if actor.user_id is None or actor.role == "admin":
        return

    raw_did = request.path_params.get("dataset_id")
    if raw_did is not None:
        try:
            did = int(raw_did)
        except ValueError:
            return
        ds = db.get(Dataset, did)
        if ds is not None and ds.uploaded_by != actor.user_id:
            raise HTTPException(404, "Dataset tidak ditemukan.")

    raw_aid = request.path_params.get("anomaly_id")
    if raw_aid is not None:
        try:
            aid = int(raw_aid)
        except ValueError:
            return
        anom = db.get(Anomaly, aid)
        if anom is not None:
            ds = db.get(Dataset, anom.dataset_id)
            if ds is not None and ds.uploaded_by != actor.user_id:
                raise HTTPException(404, "Anomali tidak ditemukan.")
