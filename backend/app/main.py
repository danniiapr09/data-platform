import logging
import os

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from . import models  # noqa: F401  (daftarkan semua tabel)
from .api.analysis import router as analysis_router
from .api.anomalies import router as anomalies_router
from .api.cleaning import router as cleaning_router
from .api.compare import router as compare_router
from .api.datasets import router as datasets_router
from .api.edits import router as edits_router
from .api.export import router as export_router
from .api.forecast import router as forecast_router
from .api.reports import router as reports_router
from .api.review import router as review_router
from .api.ringkasan import router as ringkasan_router
from .api.columns import router as columns_router
from .api.data_review import router as data_review_router
from .api.analysis_charts import router as analysis_charts_router
from .api.auth import router as auth_router 
from .errors import register_error_handlers
from .db import SessionLocal
from .security import require_auth, require_dataset_owner, require_role

app = FastAPI(title="Platform Data & Forecasting")

register_error_handlers(app)

# Origin frontend yang boleh memanggil API ini. Ubah lewat env CORS_ORIGINS (pisah dengan koma).
origins = os.getenv("CORS_ORIGINS", "http://localhost:3000,http://localhost:5173").split(",")
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in origins],
                   allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
                   expose_headers=["Content-Disposition"])

# Semua endpoint data dilindungi autentikasi (JWT cookie/Bearer atau X-API-Key) dan role pegawai/admin.
# /health dan /auth/* tetap terbuka.
guard = [Depends(require_auth), Depends(require_role("pegawai", "admin")), Depends(require_dataset_owner)]
for router in (datasets_router, cleaning_router, anomalies_router, edits_router, analysis_router,
                compare_router, forecast_router, reports_router, export_router, review_router, 
                ringkasan_router, columns_router, data_review_router, analysis_charts_router):
    app.include_router(router, dependencies=guard)
app.include_router(auth_router)


@app.on_event("startup")
def startup():
    # Skema dikelola Alembic: jalankan `python -m alembic upgrade head` sebelum server menyala.
    if not os.getenv("INTERNAL_API_KEY"):
        logging.getLogger("uvicorn.error").warning(
            "INTERNAL_API_KEY belum diisi: API terbuka tanpa kunci (hanya untuk development).")


@app.get("/health")
def health():
    with SessionLocal() as db:
        db.execute(text("SELECT 1"))
    return {"status": "ok"}