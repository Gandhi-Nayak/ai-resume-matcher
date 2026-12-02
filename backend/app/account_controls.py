import hashlib
import hmac
import secrets
from time import time

from fastapi import HTTPException
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from .security import SECRET, hash_password, verify_password
from .storage import RecoveryCredential, RequestWindow, SessionLocal, User


def insert_for(db, model):
    dialect = db.get_bind().dialect.name
    return (postgres_insert if dialect == 'postgresql' else sqlite_insert)(model)


def enforce_limit(scope, identity, maximum):
    # Fixed ten-minute windows shared across serverless instances.
    bucket = int(time() // 600)
    key = hmac.new(SECRET.encode(), f'{scope}:{identity}'.encode(), hashlib.sha256).hexdigest()
    with SessionLocal() as db:
        statement = insert_for(db, RequestWindow).values(key=key, bucket=bucket, attempts=1)
        result = db.execute(statement.on_conflict_do_update(
            index_elements=[RequestWindow.key, RequestWindow.bucket],
            set_={'attempts': RequestWindow.attempts + 1},
            where=RequestWindow.attempts < maximum,
        ).returning(RequestWindow.attempts)).scalar_one_or_none()
        if result == 1:
            db.execute(delete(RequestWindow).where(RequestWindow.bucket < bucket - 1))
        db.commit()
    if result is None:
        raise HTTPException(429, 'Too many requests. Try again shortly.', headers={'Retry-After': str(600 - int(time() % 600))})


def issue_recovery_code(user_id, password):
    with SessionLocal() as db:
        credentials = db.execute(select(User.password_hash, RecoveryCredential.auth_generation)
            .outerjoin(RecoveryCredential, RecoveryCredential.user_id == User.id)
            .where(User.id == user_id)).one_or_none()
        if not credentials or not verify_password(password, credentials.password_hash):
            raise HTTPException(401, 'Current password is incorrect.')
        code = secrets.token_urlsafe(32)
        digest = hashlib.sha256(code.encode()).hexdigest()
        statement = insert_for(db, RecoveryCredential).values(user_id=user_id, code_hash=digest, auth_generation=0)
        saved = db.execute(statement.on_conflict_do_update(
            index_elements=[RecoveryCredential.user_id], set_={'code_hash': digest},
            where=RecoveryCredential.auth_generation == (credentials.auth_generation or 0),
        ).returning(RecoveryCredential.user_id)).scalar_one_or_none()
        if saved is None:
            raise HTTPException(401, 'Password changed. Sign in again.')
        db.commit()
        return code


def reset_password(email, code, password):
    digest = hashlib.sha256(code.encode()).hexdigest()
    with SessionLocal() as db:
        consumed = db.execute(update(RecoveryCredential).where(
            RecoveryCredential.user_id == select(User.id).where(User.email == email).scalar_subquery(),
            RecoveryCredential.code_hash == digest,
        ).values(code_hash=None, auth_generation=RecoveryCredential.auth_generation + 1)
          .returning(RecoveryCredential.user_id)).scalar_one_or_none()
        if consumed is None:
            raise HTTPException(400, 'Email or recovery code is incorrect.')
        db.execute(update(User).where(User.id == consumed).values(password_hash=hash_password(password)))
        db.commit()
