"""add dataset deleted_at for soft delete

Revision ID: a1b2c3d4e5f6
Revises: 9587d9e4e5ca
Create Date: 2026-12-16 10:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, Sequence[str], None] = '9587d9e4e5ca'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('datasets', sa.Column('deleted_at', sa.DateTime(), nullable=True))
    op.create_index(op.f('ix_datasets_deleted_at'), 'datasets', ['deleted_at'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_datasets_deleted_at'), table_name='datasets')
    op.drop_column('datasets', 'deleted_at')
