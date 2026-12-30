import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..analysis import eda
from ..analysis.slicer import apply_data_filters
from ..db import get_db
from ..models import CleanData, Dataset

router = APIRouter(prefix="/datasets/{dataset_id}/eda", tags=["analysis"])


def load_clean_df(db: Session, dataset_id: int) -> pd.DataFrame:
    ds = db.get(Dataset, dataset_id)
    if not ds or ds.deleted_at is not None:
        raise HTTPException(404, "Dataset tidak ditemukan.")
    version = db.scalar(select(func.max(CleanData.version)).where(CleanData.dataset_id == dataset_id))
    if not version:
        raise HTTPException(400, "Dataset belum di-cleaning. Jalankan POST /datasets/{id}/clean dulu.")
    rows = db.scalars(select(CleanData).where(CleanData.dataset_id == dataset_id,
                                              CleanData.version == version)
                      .order_by(CleanData.row_index)).all()
    return pd.DataFrame([r.row_json for r in rows])


@router.get("")
def overview(dataset_id: int, filters: str | None = None, db: Session = Depends(get_db)):
    df = load_clean_df(db, dataset_id)
    waktu = eda.detect_time_column(df)
    kandidat = [c for c in eda.numeric_cols(df) if c != waktu]
    sub, total_rows, filtered_rows = apply_data_filters(df, filters)
    return {
        "dataset_id": dataset_id,
        "jumlah_baris": filtered_rows,
        "total_rows": total_rows,
        "filtered_rows": filtered_rows,
        "kolom_waktu": waktu,
        "kandidat_indikator": kandidat,
        "ringkasan": eda.summarize(sub) if not sub.empty else {"numerik": {}, "kategorikal": {}},
        "korelasi": eda.correlations(sub) if not sub.empty else {"matriks": {}, "pasangan_teratas": []},
    }


@router.get("/distribution")
def distribution(dataset_id: int, kolom: str, bins: int = 10, filters: str | None = None,
                 db: Session = Depends(get_db)):
    df = load_clean_df(db, dataset_id)
    if kolom not in df.columns:
        raise HTTPException(400, f"Kolom '{kolom}' tidak ada.")
    sub, total_rows, filtered_rows = apply_data_filters(df, filters)
    if sub.empty and filters:
        return {
            "kolom": kolom,
            "skewness": None,
            "bins": [],
            "total_rows": total_rows,
            "filtered_rows": 0,
        }
    try:
        res = eda.distribution(sub, kolom, bins)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {**res, "total_rows": total_rows, "filtered_rows": filtered_rows}


@router.get("/trend")
def trend(dataset_id: int, nilai: str, waktu: str | None = None, agg: str = "sum",
          group_by: str | None = None, filters: str | None = None, db: Session = Depends(get_db)):
    df = load_clean_df(db, dataset_id)
    waktu = waktu or eda.detect_time_column(df)
    if not waktu:
        raise HTTPException(400, "Kolom waktu tidak terdeteksi. Isi parameter 'waktu'.")
    sub, total_rows, filtered_rows = apply_data_filters(df, filters)
    if sub.empty and filters:
        for c in (waktu, nilai) + ((group_by,) if group_by else ()):
            if c not in df.columns:
                raise HTTPException(400, f"Kolom '{c}' tidak ada.")
        if agg not in eda.AGGS:
            raise HTTPException(400, f"agg harus salah satu dari: {', '.join(eda.AGGS)}")
        return {
            "waktu": waktu,
            "nilai": nilai,
            "agg": agg,
            "total": {"titik": [], "slope_per_periode": None, "arah": "data kurang"},
            "per_kelompok": {} if group_by else None,
            "total_rows": total_rows,
            "filtered_rows": 0,
        }
    try:
        res = eda.trend(sub, waktu, nilai, agg, group_by)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {**res, "total_rows": total_rows, "filtered_rows": filtered_rows}