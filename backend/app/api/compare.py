from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..analysis import compare as cmp
from ..analysis import eda
from ..analysis.slicer import apply_data_filters
from ..db import get_db
from .analysis import load_clean_df

router = APIRouter(prefix="/datasets/{dataset_id}", tags=["compare"])


def _prepare(db, dataset_id, waktu, periode=None, dari=None, sampai=None,
             filter_kolom=None, filter_nilai=None, filters=None):
    df = load_clean_df(db, dataset_id)
    waktu = waktu or eda.detect_time_column(df)
    sub, total_rows, filtered_rows = apply_data_filters(df, filters)
    has_legacy = any(x is not None for x in (periode, dari, sampai, filter_kolom, filter_nilai))
    if has_legacy and not (sub.empty and filters):
        try:
            sub = cmp.apply_filters(sub, waktu, periode, dari, sampai, filter_kolom, filter_nilai)
        except ValueError as e:
            if filters and "Tidak ada data yang cocok" in str(e):
                sub = sub.iloc[0:0]
            else:
                raise HTTPException(400, str(e))
        filtered_rows = len(sub)
    ket = cmp.describe_filters(periode, dari, sampai, filter_kolom, filter_nilai)
    return df, sub, waktu, ket, total_rows, filtered_rows


@router.get("/compare/options")
def options(dataset_id: int, db: Session = Depends(get_db)):
    """Isi dropdown di UI: kolom angka, kolom pengelompokan, periode, dan pilihan filter."""
    df = load_clean_df(db, dataset_id)
    waktu = eda.detect_time_column(df)
    angka = [c for c in eda.numeric_cols(df) if c != waktu]
    kategori = [c for c in df.columns if c not in eda.numeric_cols(df) and c != waktu]
    periode = []
    if waktu:
        vals = {v for v in cmp._labels(df, waktu).dropna()}
        periode = sorted(vals, key=lambda x: (0, int(x), x) if x.lstrip("-").isdigit() else (1, 0, x))
    return {
        "kolom_waktu": waktu,
        "kolom_angka": angka,
        "kolom_kelompok": kategori + ([waktu] if waktu else []),
        "periode": periode,
        "pilihan_filter": {c: sorted(df[c].dropna().astype(str).str.strip().unique())
                           for c in kategori if df[c].nunique() <= 50},
        "agg": list(eda.AGGS),
    }


@router.get("/compare")
def compare(dataset_id: int, nilai: str, kelompok: str, agg: str = "sum", waktu: str | None = None,
            periode: str | None = None, dari: float | None = None, sampai: float | None = None,
            filter_kolom: str | None = None, filter_nilai: str | None = None,
            urut: str = "desc", top: int | None = None, filters: str | None = None,
            db: Session = Depends(get_db)):
    df, sub, waktu, ket, total_rows, filtered_rows = _prepare(
        db, dataset_id, waktu, periode, dari, sampai, filter_kolom, filter_nilai, filters
    )
    if sub.empty and filters:
        for c in (nilai, kelompok):
            if c not in df.columns:
                raise HTTPException(400, f"Kolom '{c}' tidak ada.")
        return {
            "nilai": nilai, "kelompok": kelompok, "agg": agg,
            "jumlah_kelompok": 0, "total": None, "rata_rata_per_kelompok": None,
            "grafik_disarankan": [], "data": [],
            "deskripsi": "Tidak ada data yang cocok dengan filter.",
            "total_rows": total_rows, "filtered_rows": 0,
        }
    try:
        res = cmp.compare(sub, nilai, kelompok, waktu, agg, urut, top, ket)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {**res, "total_rows": total_rows, "filtered_rows": filtered_rows}


@router.get("/compare/periode")
def compare_periode(dataset_id: int, nilai: str, kelompok: str, periode_a: str, periode_b: str,
                    agg: str = "sum", waktu: str | None = None,
                    filter_kolom: str | None = None, filter_nilai: str | None = None,
                    filters: str | None = None, db: Session = Depends(get_db)):
    df, sub, waktu, ket, total_rows, filtered_rows = _prepare(
        db, dataset_id, waktu, None, None, None, filter_kolom, filter_nilai, filters
    )
    if sub.empty and filters:
        for c in (nilai, kelompok):
            if c not in df.columns:
                raise HTTPException(400, f"Kolom '{c}' tidak ada.")
        return {
            "nilai": nilai, "kelompok": kelompok, "agg": agg,
            "periode_a": str(periode_a), "periode_b": str(periode_b),
            "total_a": None, "total_b": None,
            "grafik_disarankan": ["batang_berkelompok"], "data": [],
            "deskripsi": "Tidak ada data yang cocok dengan filter.",
            "total_rows": total_rows, "filtered_rows": 0,
        }
    try:
        res = cmp.compare_periode(sub, nilai, kelompok, waktu, periode_a, periode_b, agg, ket)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {**res, "total_rows": total_rows, "filtered_rows": filtered_rows}


@router.get("/ratio")
def ratio(dataset_id: int, pembilang: str, penyebut: str, kelompok: str,
          sebagai_persen: bool = False, waktu: str | None = None,
          periode: str | None = None, dari: float | None = None, sampai: float | None = None,
          filter_kolom: str | None = None, filter_nilai: str | None = None,
          urut: str = "desc", top: int | None = None, filters: str | None = None,
          db: Session = Depends(get_db)):
    df, sub, waktu, ket, total_rows, filtered_rows = _prepare(
        db, dataset_id, waktu, periode, dari, sampai, filter_kolom, filter_nilai, filters
    )
    if sub.empty and filters:
        for c in (pembilang, penyebut, kelompok):
            if c not in df.columns:
                raise HTTPException(400, f"Kolom '{c}' tidak ada.")
        return {
            "pembilang": pembilang, "penyebut": penyebut, "kelompok": kelompok,
            "satuan": "%" if sebagai_persen else "x",
            "rasio_keseluruhan": None, "rata_rata_rasio": None,
            "grafik_disarankan": [], "data": [],
            "deskripsi": "Tidak ada data yang cocok dengan filter.",
            "total_rows": total_rows, "filtered_rows": 0,
        }
    try:
        res = cmp.ratio(sub, pembilang, penyebut, kelompok, waktu, sebagai_persen, urut, top, ket)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {**res, "total_rows": total_rows, "filtered_rows": filtered_rows}