import uuid

from fastapi.testclient import TestClient

from app.auth_service import create_token, hash_password
from app.db import SessionLocal
from app.main import app
from app.models import Anomaly, User

CSV = "tahun,siswa,catatan\n" + "\n".join(f"{2018 + i},{1000 + 50 * i},ok" for i in range(6)) + "\n"
KUNCI_BARU = {"total_datasets", "status_counts", "total_anomalies_pending", "rata_rata_kelengkapan",
              "rata_rata_kelengkapan_persen", "last_sync_timestamp", "top_pending_anomalies"}
KUNCI_LAMA = {"jumlah_dataset", "per_status", "anomali_pending", "dataset_dengan_pending", "pending_teratas"}


def buat_dataset(c):
    did = c.post("/datasets/upload", files={"file": ("d.csv", CSV, "text/csv")}).json()["dataset_id"]
    c.post(f"/datasets/{did}/clean")
    return did


def test_format_baru_dan_kunci_lama_ada_semua():
    with TestClient(app) as c:
        did = buat_dataset(c)
        with SessionLocal() as db:
            db.add_all([Anomaly(dataset_id=did, row_index=i, kolom="siswa", alasan="x", status="pending")
                        for i in range(2)])
            db.commit()
        d = c.get("/ringkasan").json()
        assert KUNCI_BARU | KUNCI_LAMA <= set(d)
        assert sum(d["status_counts"].values()) == d["total_datasets"] == d["jumlah_dataset"]
        assert d["total_anomalies_pending"] == d["anomali_pending"] >= 2
        assert d["last_sync_timestamp"].endswith("Z")


def test_top_anomali_maks_5_dan_terurut():
    with TestClient(app) as c:
        for _ in range(6):
            did = buat_dataset(c)
            with SessionLocal() as db:
                db.add(Anomaly(dataset_id=did, row_index=0, kolom="siswa", alasan="x", status="pending"))
                db.commit()
        top = c.get("/ringkasan").json()["top_pending_anomalies"]
        assert 1 <= len(top) <= 5
        jumlah = [t["pending_count"] for t in top]
        assert jumlah == sorted(jumlah, reverse=True)
        assert set(top[0]) == {"dataset_id", "dataset_nama", "jenis_data", "status", "pending_count", "updated_at"}


def test_ringkasan_isolasi_akun_dan_abaikan_soft_delete(monkeypatch):
    monkeypatch.setenv("REQUIRE_AUTH", "true")
    monkeypatch.delenv("INTERNAL_API_KEY", raising=False)
    with SessionLocal() as db:
        ua = User(nama="A", email=f"ra_{uuid.uuid4().hex[:8]}@gmail.com", role="pegawai",
                  password_hash=hash_password("pass12345"))
        ub = User(nama="B", email=f"rb_{uuid.uuid4().hex[:8]}@gmail.com", role="pegawai",
                  password_hash=hash_password("pass12345"))
        db.add_all([ua, ub])
        db.commit()
        ha = {"Authorization": f"Bearer {create_token(ua)}"}
        hb = {"Authorization": f"Bearer {create_token(ub)}"}

    with TestClient(app) as c:
        d1 = c.post("/datasets/upload", headers=ha, files={"file": ("a1.csv", CSV, "text/csv")}).json()["dataset_id"]
        d2 = c.post("/datasets/upload", headers=ha, files={"file": ("a2.csv", CSV, "text/csv")}).json()["dataset_id"]
        c.post(f"/datasets/{d1}/clean", headers=ha)
        c.post(f"/datasets/{d2}/clean", headers=ha)
        with SessionLocal() as db:
            db.add_all([
                Anomaly(dataset_id=d1, row_index=0, kolom="siswa", alasan="x", status="pending"),
                Anomaly(dataset_id=d2, row_index=0, kolom="siswa", alasan="y", status="pending"),
            ])
            db.commit()

        # Akun A melihat 2 dataset & 2 pending; Akun B melihat 0
        ra = c.get("/ringkasan", headers=ha).json()
        rb = c.get("/ringkasan", headers=hb).json()
        assert ra["total_datasets"] == 2 and ra["total_anomalies_pending"] == 2
        assert rb["total_datasets"] == 0 and rb["total_anomalies_pending"] == 0

        # Setelah d2 di-soft-delete, ringkasan Akun A langsung turun jadi 1 dataset & 1 pending
        assert c.delete(f"/datasets/{d2}", headers=ha).status_code == 200
        ra_after = c.get("/ringkasan", headers=ha).json()
        assert ra_after["total_datasets"] == 1 and ra_after["total_anomalies_pending"] == 1