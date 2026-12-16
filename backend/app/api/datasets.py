import io

import pandas as pd
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..ingestion.parser import ParseError, profile_columns, read_file, to_records
from ..models import Anomaly, AuditLog, CleanData, Dataset, DatasetMeta, ProcessingLog, RawData, now
from ..security import Actor, get_actor

router = APIRouter(prefix="/datasets", tags=["datasets"])


class MetaUpdate(BaseModel):
    instansi_pengelola: str | None = Field(None, max_length=200)
    deskripsi: str | None = Field(None, max_length=1000)


def _clean(text: str | None) -> str | None:
    return (text or "").strip() or None


def _format_size(n: int | None) -> str | None:
    if n is None:
        return None
    if n < 1024:
        return f"{n} B"
    if n < 1024 ** 2:
        return f"{round(n / 1024)} KB"
    return f"{n / 1024 ** 2:.1f} MB"


def _sheet_name(content: bytes, filename: str) -> str | None:
    """Nama sheet pertama untuk file Excel (CSV tidak punya sheet)."""
    if filename.lower().endswith((".xlsx", ".xlsm", ".xls")):
        try:
            return pd.ExcelFile(io.BytesIO(content)).sheet_names[0]
        except Exception:
            return None
    return None


def _iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ") if dt else None


@router.post("/upload", status_code=201)
async def upload_dataset(
    file: UploadFile = File(...),
    nama: str | None = Form(None),
    jenis: str = Form("umum"),
    instansi_pengelola: str | None = Form(None),
    deskripsi: str | None = Form(None),
    actor: Actor = Depends(get_actor),
    db: Session = Depends(get_db),
):
    content = await file.read()
    try:
        df = read_file(content, file.filename or "")
    except ParseError as e:
        raise HTTPException(status_code=400, detail=str(e))

    ds = Dataset(nama=nama or file.filename, jenis=jenis, uploaded_by=actor.user_id, status="uploaded")
    db.add(ds)
    db.flush()  # dapatkan ds.id

    db.add(DatasetMeta(
        dataset_id=ds.id,
        file_size_bytes=len(content),
        sheet_name=_sheet_name(content, file.filename or ""),
        instansi_pengelola=_clean(instansi_pengelola),
        deskripsi=_clean(deskripsi),
        total_columns=len(df.columns),
    ))

    records = to_records(df)
    db.bulk_insert_mappings(
        RawData,
        [{"dataset_id": ds.id, "row_index": i, "row_json": r} for i, r in enumerate(records)],
    )
    db.add(ProcessingLog(
        dataset_id=ds.id,
        langkah="upload",
        ringkasan=f"{file.filename}: {len(df)} baris, {len(df.columns)} kolom",
    ))
    db.add(AuditLog(user_id=actor.user_id, aksi=f"upload dataset {ds.id} ({file.filename})"))
    db.commit()

    return {
        "dataset_id": ds.id,
        "nama": ds.nama,
        "jumlah_baris": len(df),
        "jumlah_kolom": len(df.columns),
        "kolom": profile_columns(df),
        "preview": records[:10],
    }


@router.get("")
def list_datasets(
    limit: int = 20,
    offset: int = 0,
    search: str | None = None,
    status: str | None = None,
    jenis: str | None = None,
    include_deleted: bool = False,
    actor: Actor = Depends(get_actor),
    db: Session = Depends(get_db),
):
    limit = max(1, min(limit, 200))
    offset = max(offset, 0)

    q = select(Dataset)
    if actor.user_id is not None and actor.role != "admin":
        q = q.where(Dataset.uploaded_by == actor.user_id)
    if not include_deleted:
        q = q.where(Dataset.deleted_at.is_(None))
    if search and search.strip():
        q = q.where(Dataset.nama.ilike(f"%{search.strip()}%"))
    if status and status.strip():
        q = q.where(Dataset.status == status.strip())
    if jenis and jenis.strip():
        q = q.where(Dataset.jenis == jenis.strip())

    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    rows = db.scalars(
        q.order_by(Dataset.uploaded_at.desc(), Dataset.id.desc()).limit(limit).offset(offset)
    ).all()

    ids = [d.id for d in rows]
    if ids:
        meta = {m.dataset_id: m for m in db.scalars(select(DatasetMeta).where(DatasetMeta.dataset_id.in_(ids))).all()}
        raw_counts = dict(db.execute(
            select(RawData.dataset_id, func.count())
            .where(RawData.dataset_id.in_(ids))
            .group_by(RawData.dataset_id)
        ).all())
        latest = (
            select(CleanData.dataset_id, func.max(CleanData.version).label("v"))
            .where(CleanData.dataset_id.in_(ids))
            .group_by(CleanData.dataset_id)
            .subquery()
        )
        clean_counts = dict(db.execute(
            select(CleanData.dataset_id, func.count())
            .join(latest, and_(CleanData.dataset_id == latest.c.dataset_id, CleanData.version == latest.c.v))
            .group_by(CleanData.dataset_id)
        ).all())
        pending = dict(db.execute(
            select(Anomaly.dataset_id, func.count())
            .where(Anomaly.dataset_id.in_(ids), Anomaly.status == "pending")
            .group_by(Anomaly.dataset_id)
        ).all())
    else:
        meta, raw_counts, clean_counts, pending = {}, {}, {}, {}

    out = []
    for d in rows:
        m = meta.get(d.id)
        size = m.file_size_bytes if m else None
        out.append({
            "id": d.id,
            "nama": d.nama,
            "jenis": d.jenis,
            "status": d.status,
            "file_size": _format_size(size),
            "file_size_bytes": size,
            "sheet_name": m.sheet_name if m else None,
            "instansi_pengelola": m.instansi_pengelola if m else None,
            "deskripsi": m.deskripsi if m else None,
            "dimensi": {
                "total_baris": clean_counts.get(d.id, raw_counts.get(d.id, 0)),
                "total_kolom": m.total_columns if m else None,
            },
            "anomali_pending": pending.get(d.id, 0),
            "uploaded_at": _iso(d.uploaded_at),
            "deleted_at": _iso(d.deleted_at),
        })
    return {"total": total, "limit": limit, "offset": offset, "data": out}


@router.delete("/{dataset_id}")
def delete_dataset(
    dataset_id: int,
    actor: Actor = Depends(get_actor),
    db: Session = Depends(get_db),
):
    """Soft delete dataset milik pemilik akun. Data tetap tersimpan dan dapat dipulihkan."""
    ds = db.get(Dataset, dataset_id)
    if not ds or ds.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Dataset tidak ditemukan.")
    ds.deleted_at = now()
    db.add(AuditLog(user_id=actor.user_id, aksi=f"soft delete dataset {dataset_id} oleh {actor.nama}"[:200]))
    db.commit()
    return {"dataset_id": dataset_id, "status": "deleted", "deleted_at": _iso(ds.deleted_at)}


@router.post("/{dataset_id}/restore")
def restore_dataset(
    dataset_id: int,
    actor: Actor = Depends(get_actor),
    db: Session = Depends(get_db),
):
    """Pulihkan dataset milik pemilik akun yang telah di-soft-delete."""
    ds = db.get(Dataset, dataset_id)
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset tidak ditemukan.")
    if ds.deleted_at is None:
        raise HTTPException(status_code=400, detail="Dataset tidak dalam status terhapus.")
    ds.deleted_at = None
    db.add(AuditLog(user_id=actor.user_id, aksi=f"restore dataset {dataset_id} oleh {actor.nama}"[:200]))
    db.commit()
    return {"dataset_id": dataset_id, "status": "restored"}


@router.patch("/{dataset_id}/meta")
def update_meta(dataset_id: int, body: MetaUpdate, db: Session = Depends(get_db)):
    ds = db.get(Dataset, dataset_id)
    if not ds or ds.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Dataset tidak ditemukan.")
    m = db.get(DatasetMeta, dataset_id)
    if m is None:
        m = DatasetMeta(dataset_id=dataset_id)
        db.add(m)
    for field in body.model_fields_set:  # hanya field yang dikirim; null = kosongkan
        setattr(m, field, _clean(getattr(body, field)))
    db.commit()
    return {"dataset_id": dataset_id, "instansi_pengelola": m.instansi_pengelola, "deskripsi": m.deskripsi}


@router.get("/{dataset_id}/preview")
def preview_dataset(dataset_id: int, limit: int = 20, db: Session = Depends(get_db)):
    ds = db.get(Dataset, dataset_id)
    if not ds or ds.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Dataset tidak ditemukan.")
    limit = max(1, min(limit, 200))
    rows = db.scalars(
        select(RawData).where(RawData.dataset_id == dataset_id)
        .order_by(RawData.row_index).limit(limit)
    ).all()
    total = db.scalar(select(func.count()).select_from(RawData).where(RawData.dataset_id == dataset_id))
    return {"dataset_id": ds.id, "nama": ds.nama, "total_baris": total,
            "preview": [r.row_json for r in rows]}