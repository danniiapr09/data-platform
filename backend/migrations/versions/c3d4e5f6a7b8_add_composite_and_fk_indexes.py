"""add composite and foreign-key indexes

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2026-12-16 10:55:00.000000

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'c3d4e5f6a7b8'
down_revision: Union[str, Sequence[str], None] = 'b2c3d4e5f6a7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_index('ix_raw_data_dataset_row', 'raw_data', ['dataset_id', 'row_index'], unique=False)
    op.create_index('ix_clean_data_dataset_version_row', 'clean_data', ['dataset_id', 'version', 'row_index'], unique=False)
    op.create_index(op.f('ix_datasets_uploaded_by'), 'datasets', ['uploaded_by'], unique=False)
    op.create_index(op.f('ix_anomalies_reviewed_by'), 'anomalies', ['reviewed_by'], unique=False)
    op.create_index(op.f('ix_audit_log_user_id'), 'audit_log', ['user_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_audit_log_user_id'), table_name='audit_log')
    op.drop_index(op.f('ix_anomalies_reviewed_by'), table_name='anomalies')
    op.drop_index(op.f('ix_datasets_uploaded_by'), table_name='datasets')
    op.drop_index('ix_clean_data_dataset_version_row', table_name='clean_data')
    op.drop_index('ix_raw_data_dataset_row', table_name='raw_data')
