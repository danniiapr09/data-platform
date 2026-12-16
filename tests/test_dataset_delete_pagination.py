import uuid

from fastapi.testclient import TestClient

from app.auth_service import create_token, hash_password
from app.db import SessionLocal
from app.main import app
from app.models import User

CSV = "tahun,siswa\n2020,100\n2021,110\n2022,120\n"


def upload(c, nama="data.csv", jenis="umum", **kwargs):
    r = c.post("/datasets/upload", files={"file": ("data.csv", CSV, "text/csv")}, data={"nama": nama, "jenis": jenis}, **kwargs)
    assert r.status_code == 201
    return r.json()["dataset_id"]


def test_list_datasets_pagination_search_and_jenis():
    tag = f"pag_{uuid.uuid4().hex[:6]}"
    with TestClient(app) as c:
        ids = [upload(c, nama=f"{tag}_{i}", jenis="pendidikan" if i < 2 else "agama") for i in range(5)]

        p1 = c.get("/datasets", params={"search": tag, "limit": 2, "offset": 0}).json()
        p2 = c.get("/datasets", params={"search": tag, "limit": 2, "offset": 2}).json()
        p3 = c.get("/datasets", params={"search": tag, "limit": 2, "offset": 4}).json()

        assert p1["total"] == 5 and p1["limit"] == 2 and p1["offset"] == 0
        assert len(p1["data"]) == 2 and len(p2["data"]) == 2 and len(p3["data"]) == 1
        seen = [d["id"] for d in p1["data"] + p2["data"] + p3["data"]]
        assert set(seen) == set(ids)

        pend = c.get("/datasets", params={"search": tag, "jenis": "pendidikan"}).json()
        agama = c.get("/datasets", params={"search": tag, "jenis": "agama"}).json()
        assert pend["total"] == 2 and all(d["jenis"] == "pendidikan" for d in pend["data"])
        assert agama["total"] == 3 and all(d["jenis"] == "agama" for d in agama["data"])


def test_soft_delete_and_restore_flow():
    tag = f"del_{uuid.uuid4().hex[:6]}"
    with TestClient(app) as c:
        did = upload(c, nama=tag)

        r = c.delete(f"/datasets/{did}")
        assert r.status_code == 200 and r.json()["status"] == "deleted" and r.json()["deleted_at"] is not None

        # Tidak muncul di list default dan preview/meta jadi 404
        listed = c.get("/datasets", params={"search": tag}).json()
        assert listed["total"] == 0 and listed["data"] == []
        assert c.get(f"/datasets/{did}/preview").status_code == 404
        assert c.patch(f"/datasets/{did}/meta", json={"deskripsi": "x"}).status_code == 404
        assert c.delete(f"/datasets/{did}").status_code == 404

        # Masih terlihat jika include_deleted=true
        with_del = c.get("/datasets", params={"search": tag, "include_deleted": "true"}).json()
        assert with_del["total"] == 1 and with_del["data"][0]["deleted_at"] is not None

        # Restore mengembalikan dataset
        res = c.post(f"/datasets/{did}/restore")
        assert res.status_code == 200 and res.json()["status"] == "restored"
        assert c.post(f"/datasets/{did}/restore").status_code == 400
        assert c.get("/datasets", params={"search": tag}).json()["total"] == 1
        assert c.get(f"/datasets/{did}/preview").status_code == 200


def test_soft_delete_and_restore_by_owner_with_account_isolation(monkeypatch):
    monkeypatch.setenv("REQUIRE_AUTH", "true")
    monkeypatch.delenv("INTERNAL_API_KEY", raising=False)
    owner_email = f"owner_{uuid.uuid4().hex[:8]}@gmail.com"
    other_email = f"other_{uuid.uuid4().hex[:8]}@gmail.com"

    with SessionLocal() as db:
        owner = User(nama="Pemilik", email=owner_email, role="pegawai", password_hash=hash_password("pass12345"))
        other = User(nama="Akun Lain", email=other_email, role="pegawai", password_hash=hash_password("pass12345"))
        db.add_all([owner, other])
        db.commit()
        owner_token = create_token(owner)
        other_token = create_token(other)

    h_owner = {"Authorization": f"Bearer {owner_token}"}
    h_other = {"Authorization": f"Bearer {other_token}"}

    with TestClient(app) as c:
        did = upload(c, nama="milik_owner", headers=h_owner)
        # Akun lain tidak boleh menghapus dataset milik owner
        assert c.delete(f"/datasets/{did}", headers=h_other).status_code == 404
        # Owner (role pegawai) bebas soft delete & restore dataset miliknya sendiri
        assert c.delete(f"/datasets/{did}", headers=h_owner).status_code == 200
        assert c.post(f"/datasets/{did}/restore", headers=h_other).status_code == 404
        assert c.post(f"/datasets/{did}/restore", headers=h_owner).status_code == 200
