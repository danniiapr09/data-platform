"""Data slicer (B-15): parsing & filtering DataFrame bersih berdasarkan query parameter `filters`."""
import json

import pandas as pd

from ..errors import AppError

ALLOWED_RULE_KEYS = {"in", "min", "max", "include_null"}


def _null_mask(s: pd.Series) -> pd.Series:
    mask = s.isna()
    if not pd.api.types.is_numeric_dtype(s) and not pd.api.types.is_bool_dtype(s):
        mask = mask | (s.astype(str).str.strip() == "")
    return mask


def parse_filters(raw: str | None) -> dict | None:
    """Parse JSON query param `filters` menjadi dict {kolom: rule}."""
    if raw is None or not raw.strip():
        return None
    try:
        parsed = json.loads(raw)
    except Exception:
        raise AppError(
            422,
            "INVALID_FILTER",
            "Format parameter filters tidak valid.",
            detail="Parameter filters harus berupa objek JSON yang valid.",
            field="filters",
        )
    if not isinstance(parsed, dict):
        raise AppError(
            422,
            "INVALID_FILTER",
            "Format parameter filters harus berupa objek JSON.",
            field="filters",
        )

    out: dict = {}
    for col, rule in parsed.items():
        if not isinstance(col, str) or not col.strip():
            raise AppError(422, "INVALID_FILTER", "Nama kolom di filters tidak valid.", field="filters")
        if not isinstance(rule, dict):
            raise AppError(
                422,
                "INVALID_FILTER",
                f"Aturan filter untuk kolom '{col}' harus berupa objek JSON.",
                field="filters",
            )
        unknown = set(rule) - ALLOWED_RULE_KEYS
        if unknown:
            raise AppError(
                422,
                "INVALID_FILTER",
                f"Kunci filter tidak dikenal pada kolom '{col}': {', '.join(sorted(unknown))}.",
                detail=f"Gunakan salah satu dari: {', '.join(sorted(ALLOWED_RULE_KEYS))}.",
                field="filters",
            )
        if "in" in rule and rule["in"] is not None and not isinstance(rule["in"], list):
            raise AppError(422, "INVALID_FILTER", f"Nilai 'in' pada kolom '{col}' harus berupa array.", field="filters")
        if "include_null" in rule and not isinstance(rule["include_null"], bool):
            raise AppError(422, "INVALID_FILTER", f"Nilai 'include_null' pada kolom '{col}' harus boolean.", field="filters")
        if "min" in rule and "max" in rule and rule["min"] is not None and rule["max"] is not None:
            try:
                if float(rule["min"]) > float(rule["max"]):
                    raise AppError(
                        422,
                        "INVALID_FILTER",
                        f"Nilai min tidak boleh lebih besar dari max pada kolom '{col}'.",
                        field="filters",
                    )
            except (TypeError, ValueError):
                if str(rule["min"]) > str(rule["max"]):
                    raise AppError(
                        422,
                        "INVALID_FILTER",
                        f"Nilai min tidak boleh lebih besar dari max pada kolom '{col}'.",
                        field="filters",
                    )
        out[col] = rule
    return out


def _match_in(s: pd.Series, values: list, null_m: pd.Series) -> pd.Series:
    non_null_vals = [v for v in values if v is not None]
    if not non_null_vals:
        return pd.Series(False, index=s.index)

    if pd.api.types.is_bool_dtype(s):
        bool_targets = set()
        for v in non_null_vals:
            if isinstance(v, bool):
                bool_targets.add(v)
            elif str(v).strip().lower() in ("true", "1", "ya", "yes"):
                bool_targets.add(True)
            elif str(v).strip().lower() in ("false", "0", "tidak", "no"):
                bool_targets.add(False)
        return (~null_m) & s.isin(bool_targets)

    if pd.api.types.is_numeric_dtype(s):
        num_targets = []
        for v in non_null_vals:
            try:
                num_targets.append(float(v))
            except (TypeError, ValueError):
                pass
        if num_targets:
            num_s = pd.to_numeric(s, errors="coerce")
            return (~null_m) & num_s.isin(num_targets)

    str_targets = {str(v).strip() for v in non_null_vals}
    return (~null_m) & s.astype(str).str.strip().isin(str_targets)


def apply_data_filters(df: pd.DataFrame, filters_raw: str | None) -> tuple[pd.DataFrame, int, int]:
    """Terapkan filter multi-kolom (AND antar kolom, OR antar nilai di kolom yang sama).

    Mengembalikan (filtered_df, total_rows, filtered_rows).
    """
    total_rows = len(df)
    parsed = parse_filters(filters_raw)
    if not parsed:
        return df, total_rows, total_rows

    for col in parsed:
        if col not in df.columns:
            raise AppError(
                422,
                "COLUMN_NOT_FOUND",
                f"Kolom '{col}' tidak ada di dataset ini.",
                field="filters",
            )

    mask = pd.Series(True, index=df.index)
    for col, rule in parsed.items():
        s = df[col]
        null_m = _null_mask(s)
        col_mask = pd.Series(True, index=df.index)

        has_in = "in" in rule and rule["in"] is not None
        has_range = ("min" in rule and rule["min"] is not None) or ("max" in rule and rule["max"] is not None)
        include_null = bool(rule.get("include_null", False))

        if has_in:
            vals = rule["in"]
            if any(v is None for v in vals):
                include_null = True
            m = _match_in(s, vals, null_m)
            if include_null:
                m = m | null_m
            col_mask &= m

        if has_range:
            lo, hi = rule.get("min"), rule.get("max")
            use_num = pd.api.types.is_numeric_dtype(s) and not pd.api.types.is_bool_dtype(s)
            if not use_num:
                try:
                    if lo is not None:
                        float(lo)
                    if hi is not None:
                        float(hi)
                    num_try = pd.to_numeric(s.dropna(), errors="coerce")
                    use_num = not num_try.empty and num_try.notna().all()
                except (TypeError, ValueError):
                    use_num = False

            if use_num:
                num_s = pd.to_numeric(s, errors="coerce")
                r_mask = ~num_s.isna()
                if lo is not None:
                    r_mask &= num_s >= float(lo)
                if hi is not None:
                    r_mask &= num_s <= float(hi)
            else:
                st = s.astype(str).str.strip()
                r_mask = ~null_m
                if lo is not None:
                    r_mask &= st >= str(lo).strip()
                if hi is not None:
                    r_mask &= st <= str(hi).strip()

            if include_null:
                r_mask = r_mask | null_m
            col_mask &= r_mask

        if not has_in and not has_range and "include_null" in rule and not include_null:
            col_mask &= ~null_m

        mask &= col_mask

    sub = df[mask]
    return sub, total_rows, len(sub)
