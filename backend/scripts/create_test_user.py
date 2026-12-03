import argparse

from sqlalchemy import select

from app.auth_service import hash_password, normalize_email
from app.db import Base, SessionLocal, engine
from app.models import User


def main():
    Base.metadata.create_all(bind=engine)   # bikin tabel kalau belum ada (tabel yang sudah ada tidak diubah)
    p = argparse.ArgumentParser(description="Buat atau reset akun uji coba")
    p.add_argument("--email", required=True)
    p.add_argument("--nama", required=True)
    p.add_argument("--password", required=True)
    p.add_argument("--instansi", default=None)
    a = p.parse_args()
    email = normalize_email(a.email)
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email))
        if user:
            user.nama, user.password_hash = a.nama, hash_password(a.password)
            if a.instansi:
                user.instansi = a.instansi
            aksi = "diperbarui"
        else:
            db.add(User(nama=a.nama, email=email, role="pegawai",
                        password_hash=hash_password(a.password), instansi=a.instansi))
            aksi = "dibuat"
        db.commit()
    print(f"Akun {email} {aksi}.")


if __name__ == "__main__":
    main()