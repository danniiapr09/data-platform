import os
import sys
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy.engine import make_url

BACKEND = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

TEST_URL = os.environ.get("TEST_DATABASE_URL")
if not TEST_URL:
    raise pytest.UsageError("TEST_DATABASE_URL belum di-set (contoh: postgresql+psycopg2://app_user:...@127.0.0.1:5433/app_test)")
if "test" not in (make_url(TEST_URL).database or ""):
    raise pytest.UsageError("Nama database test harus mengandung 'test' supaya data dev tidak ikut terhapus.")
# Harus di-set sebelum file test meng-import app.
os.environ["DATABASE_URL"] = TEST_URL


@pytest.fixture(scope="session", autouse=True)
def migrated_test_database():
    """Mulai dari database test kosong di setiap run: downgrade ke base, lalu upgrade ke head."""
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND / "migrations"))
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    yield