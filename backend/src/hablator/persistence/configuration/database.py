"""SQLAlchemy async engine wiring — the `DatabaseConfig` equivalent."""

from __future__ import annotations

from typing import Any

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)


def mysql_connect_args() -> dict[str, Any]:
    """Driver options shared by the app engine and Alembic.

    asyncmy 0.3 refuses caching_sha2_password public-key retrieval over a non-TLS connection
    unless opted in; the pre-0.3 driver allowed it and this MySQL link is plaintext.
    """
    return {"allow_public_key_retrieval": True}


def build_engine(url: str, *, echo: bool = False) -> AsyncEngine:
    return create_async_engine(url, echo=echo, pool_pre_ping=True, connect_args=mysql_connect_args())


def build_session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(engine, expire_on_commit=False)
