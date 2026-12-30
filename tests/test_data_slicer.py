import json
import uuid

from fastapi.testclient import TestClient

from app.auth_service import create_token, hash_password
from app.db import SessionLocal
from app.main import app
from app.models import User

CSV = (
    "wilayah,tahun,siswa,guru\n"
    "Kota Bandung,2022,1000,50\n"
    "Kota Bandung,2023,1200,60\n"
    "Kota Bandung,2024,1400,70\n"
    "Kota Cimahi,2023,500,25\n"
    "Kota Cimahi,2024,600,30\n"
    "Kab Garut,2023,800,40\n"
    ",2024,300,15\n"
)


def setup(c, headers=None):
    up = c.post("/datasets/upload", headers=headers, files={"file": ("slicer.csv", CSV, "text/csv")})
    assert up.status_code == 201
    did = up.json()["dataset_id"]
    assert c.post(f"/datasets/{did}/clean", headers=headers).status_code == 200
    return did


def test_column_values_text_numeric_search_and_errors():
    with TestClient(app) as c:
        # Belum di-cleaning -> 400 DATASET_NOT_CLEANED
        uncleaned = c.post("/datasets/upload", files={"file": ("u.csv", CSV, "text/csv")}).json()["dataset_id"]
        r0 = c.get(f"/datasets/{uncleaned}/columns/wilayah/values")
        assert r0.status_code == 400 and r0.json()["error_code"] == "DATASET_NOT_CLEANED"

        did = setup(c)

        # Kolom tidak ada -> 404 KOLOM_TIDAK_DITEMUKAN
        r404 = c.get(f"/datasets/{did}/columns/tidak_ada/values")
        assert r404.status_code == 404 and r404.json()["error_code"] == "KOLOM_TIDAK_DITEMUKAN"

        # Kolom teks: frekuensi terbanyak dulu + has_null
        r_txt = c.get(f"/datasets/{did}/columns/wilayah/values").json()
        assert r_txt["kolom"] == "wilayah" and r_txt["tipe"] == "text"
        assert r_txt["total_unik"] == 3 and r_txt["has_null"] is True and r_txt["truncated"] is False
        assert r_txt["values"][0] == {"value": "Kota Bandung", "count": 3}

        # Search substring case-insensitive + limit/truncated
        r_search = c.get(f"/datasets/{did}/columns/wilayah/values", params={"search": "cimahi"}).json()
        assert r_search["values"] == [{"value": "Kota Cimahi", "count": 2}]
        r_lim = c.get(f"/datasets/{did}/columns/wilayah/values", params={"limit": 1}).json()
        assert r_lim["truncated"] is True and len(r_lim["values"]) == 1

        # Kolom numerik sedikit unik (tahun): min/max + values terisi
        r_yr = c.get(f"/datasets/{did}/columns/tahun/values").json()
        assert r_yr["tipe"] == "integer" and r_yr["min"] == 2022 and r_yr["max"] == 2024
        assert r_yr["truncated"] is False and [v["value"] for v in r_yr["values"]] == [2022, 2023, 2024]

        # Kolom numerik melebihi limit: min/max tetap ada, values kosong, truncated=True
        r_num = c.get(f"/datasets/{did}/columns/siswa/values", params={"limit": 2}).json()
        assert r_num["min"] == 300 and r_num["max"] == 1400
        assert r_num["truncated"] is True and r_num["values"] == []


def test_column_values_account_isolation(monkeypatch):
    monkeypatch.setenv("REQUIRE_AUTH", "true")
    monkeypatch.delenv("INTERNAL_API_KEY", raising=False)
    with SessionLocal() as db:
        ua = User(nama="A", email=f"sa_{uuid.uuid4().hex[:8]}@gmail.com", role="pegawai",
                  password_hash=hash_password("pass12345"))
        ub = User(nama="B", email=f"sb_{uuid.uuid4().hex[:8]}@gmail.com", role="pegawai",
                  password_hash=hash_password("pass12345"))
        db.add_all([ua, ub])
        db.commit()
        ha = {"Authorization": f"Bearer {create_token(ua)}"}
        hb = {"Authorization": f"Bearer {create_token(ub)}"}

    with TestClient(app) as c:
        did = setup(c, headers=ha)
        assert c.get(f"/datasets/{did}/columns/wilayah/values", headers=ha).status_code == 200
        assert c.get(f"/datasets/{did}/columns/wilayah/values", headers=hb).status_code == 404


def test_filters_across_all_tab3_endpoints():
    with TestClient(app) as c:
        did = setup(c)
        f = json.dumps({
            "wilayah": {"in": ["Kota Bandung", "Kota Cimahi"]},
            "tahun": {"min": 2023, "max": 2024},
        })
        # 4 baris lolos: Bandung (2023:1200, 2024:1400) + Cimahi (2023:500, 2024:600) => total siswa = 3700

        r_eda = c.get(f"/datasets/{did}/eda", params={"filters": f}).json()
        assert r_eda["total_rows"] == 7 and r_eda["filtered_rows"] == 4 and r_eda["jumlah_baris"] == 4
        assert r_eda["ringkasan"]["numerik"]["siswa"]["jumlah"] == 4

        r_dist = c.get(f"/datasets/{did}/eda/distribution", params={"kolom": "siswa", "filters": f}).json()
        assert r_dist["total_rows"] == 7 and r_dist["filtered_rows"] == 4
        assert sum(b["jumlah"] for b in r_dist["bins"]) == 4

        r_trend = c.get(f"/datasets/{did}/eda/trend", params={"nilai": "siswa", "filters": f}).json()
        assert r_trend["total_rows"] == 7 and r_trend["filtered_rows"] == 4
        assert [(t["periode"], t["nilai"]) for t in r_trend["total"]["titik"]] == [(2023, 1700.0), (2024, 2000.0)]

        r_cmp = c.get(f"/datasets/{did}/compare", params={"nilai": "siswa", "kelompok": "wilayah", "filters": f}).json()
        assert r_cmp["total_rows"] == 7 and r_cmp["filtered_rows"] == 4 and r_cmp["total"] == 3700.0
        assert {d["label"] for d in r_cmp["data"]} == {"Kota Bandung", "Kota Cimahi"}

        r_cp = c.get(f"/datasets/{did}/compare/periode", params={
            "nilai": "siswa", "kelompok": "wilayah", "periode_a": "2023", "periode_b": "2024", "filters": f
        }).json()
        assert r_cp["total_rows"] == 7 and r_cp["filtered_rows"] == 4
        assert r_cp["total_a"] == 1700.0 and r_cp["total_b"] == 2000.0

        r_rat = c.get(f"/datasets/{did}/ratio", params={
            "pembilang": "siswa", "penyebut": "guru", "kelompok": "wilayah", "filters": f
        }).json()
        assert r_rat["total_rows"] == 7 and r_rat["filtered_rows"] == 4 and r_rat["rasio_keseluruhan"] == 20.0

        r_hier = c.get(f"/datasets/{did}/analysis/hierarchy", params={
            "levels": "wilayah", "metric": "siswa", "agg": "sum", "filters": f
        }).json()
        assert r_hier["total_rows"] == 7 and r_hier["filtered_rows"] == 4
        assert {n["name"]: n["value"] for n in r_hier["children"]} == {"Kota Bandung": 2600, "Kota Cimahi": 1100}

        r_mat = c.get(f"/datasets/{did}/analysis/matrix", params={
            "row": "wilayah", "col": "tahun", "metric": "siswa", "agg": "sum", "filters": f
        }).json()
        assert r_mat["total_rows"] == 7 and r_mat["filtered_rows"] == 4
        assert r_mat["rows"] == ["Kota Bandung", "Kota Cimahi"] and r_mat["cols"] == ["2023", "2024"]

        # include_null=True ikut menyertakan baris kosong (baris ke-7)
        f_null = json.dumps({"wilayah": {"in": ["Kota Cimahi"], "include_null": True}})
        r_null = c.get(f"/datasets/{did}/eda", params={"filters": f_null}).json()
        assert r_null["filtered_rows"] == 3


def test_empty_filter_returns_200_and_invalid_filter_returns_422():
    with TestClient(app) as c:
        did = setup(c)
        empty_f = json.dumps({"wilayah": {"in": ["Tidak Ada Sama Sekali"]}})

        for url, params in [
            (f"/datasets/{did}/eda", {"filters": empty_f}),
            (f"/datasets/{did}/eda/distribution", {"kolom": "siswa", "filters": empty_f}),
            (f"/datasets/{did}/eda/trend", {"nilai": "siswa", "filters": empty_f}),
            (f"/datasets/{did}/compare", {"nilai": "siswa", "kelompok": "wilayah", "filters": empty_f}),
            (f"/datasets/{did}/compare/periode", {
                "nilai": "siswa", "kelompok": "wilayah", "periode_a": "2023", "periode_b": "2024", "filters": empty_f
            }),
            (f"/datasets/{did}/ratio", {
                "pembilang": "siswa", "penyebut": "guru", "kelompok": "wilayah", "filters": empty_f
            }),
            (f"/datasets/{did}/analysis/hierarchy", {"levels": "wilayah", "metric": "siswa", "filters": empty_f}),
            (f"/datasets/{did}/analysis/matrix", {"row": "wilayah", "col": "tahun", "metric": "siswa", "filters": empty_f}),
        ]:
            r = c.get(url, params=params)
            assert r.status_code == 200, (url, r.text)
            body = r.json()
            assert body["total_rows"] == 7 and body["filtered_rows"] == 0

        # JSON rusak -> 422 INVALID_FILTER
        bad_json = c.get(f"/datasets/{did}/eda", params={"filters": "{bukan json"})
        assert bad_json.status_code == 422 and bad_json.json()["error_code"] == "INVALID_FILTER"

        # min > max -> 422 INVALID_FILTER
        bad_range = c.get(f"/datasets/{did}/eda", params={"filters": json.dumps({"tahun": {"min": 2025, "max": 2020}})})
        assert bad_range.status_code == 422 and bad_range.json()["error_code"] == "INVALID_FILTER"

        # Kolom tidak ada -> 422 COLUMN_NOT_FOUND
        bad_col = c.get(f"/datasets/{did}/eda", params={"filters": json.dumps({"kolom_palsu": {"in": ["x"]}})})
        assert bad_col.status_code == 422 and bad_col.json()["error_code"] == "COLUMN_NOT_FOUND"
