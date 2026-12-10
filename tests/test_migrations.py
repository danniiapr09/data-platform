from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect

BACKEND = Path(__file__).resolve().parents[1] / "backend"


def make_config(tmp_path, monkeypatch):
    url = f"sqlite:///{(tmp_path / 'm.db').as_posix()}"
    monkeypatch.setenv("DATABASE_URL", url)
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND / "migrations"))
    return cfg, url


def test_migrations_create_every_model_table(tmp_path, monkeypatch):
    cfg, url = make_config(tmp_path, monkeypatch)
    command.upgrade(cfg, "head")
    from app import models  # noqa: F401
    from app.db import Base
    assert set(Base.metadata.tables) <= set(inspect(create_engine(url)).get_table_names())


def test_models_and_migrations_are_in_sync(tmp_path, monkeypatch):
    """Gagal kalau models.py diubah tapi file migrasinya belum dibuat."""
    cfg, _ = make_config(tmp_path, monkeypatch)
    command.upgrade(cfg, "head")
    command.check(cfg)