import json
import os

os.environ["DATABASE_URL"] = "sqlite:///./test.db"

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db import SessionLocal
from app.main import app
from app.models import ProcessingLog

CSV = "tahun,siswa\n" + "\n".join(f"{2014 + i},{1000 + 50 * i}" for i in range(10)) + "\n"
BODY = {"nilai": "siswa", "waktu": "tahun", "horizon": 2}


def setup(c):
    did = c.post("/datasets/upload", files={"file": ("d.csv", CSV, "text/csv")}).json()["dataset_id"]
    assert c.post(f"/datasets/{did}/clean").status_code in (200, 201)
    return did


def test_report_shows_clean_version_and_staleness():
    with TestClient(app) as c:
        did = setup(c)
        r = c.post(f"/datasets/{did}/forecast", json=BODY)
        assert r.status_code == 200 and r.json()["versi_bersih"] == 1

        rep = c.get(f"/datasets/{did}/forecast/laporan").json()
        assert rep["versi_bersih"] == 1 and rep["versi_aktif"] == 1 and rep["usang"] is False

        e = c.patch(f"/datasets/{did}/data", headers={"X-User": "sari@instansi.id"},
                    json={"alasan": "koreksi", "perubahan": [{"row_index": 2, "kolom": "siswa", "nilai": 1111}]})
        assert e.status_code == 200
        rep = c.get(f"/datasets/{did}/forecast/laporan").json()
        assert rep["versi_bersih"] == 1 and rep["versi_aktif"] == 2 and rep["usang"] is True

        c.post(f"/datasets/{did}/forecast", json=BODY)                      # hitung ulang dari data terbaru
        rep = c.get(f"/datasets/{did}/forecast/laporan").json()
        assert rep["versi_bersih"] == 2 and rep["versi_aktif"] == 2 and rep["usang"] is False


def test_old_forecast_without_clean_version():
    with TestClient(app) as c:
        did = setup(c)
        c.post(f"/datasets/{did}/forecast", json=BODY)
        with SessionLocal() as db:                       # simulasi forecast lama: hapus versi_bersih dari log
            log = db.scalars(select(ProcessingLog).where(ProcessingLog.dataset_id == did,
                                                         ProcessingLog.langkah == "forecast_report")
                             .order_by(ProcessingLog.id.desc())).first()
            detail = json.loads(log.ringkasan)
            detail.pop("versi_bersih")
            log.ringkasan = json.dumps(detail)
            db.commit()
        rep = c.get(f"/datasets/{did}/forecast/laporan").json()
        assert rep["versi_bersih"] is None and rep["usang"] is None and rep["versi_aktif"] == 1