"""PBKDF2 password hashing and signed JWT authentication."""
import os
from datetime import datetime, timedelta, timezone
import hashlib, hmac, secrets
import jwt
from fastapi import HTTPException

SECRET = os.getenv('JWT_SECRET', '')

def require_secret():
    if len(SECRET) < 32:
        raise RuntimeError('JWT_SECRET must be set to a random secret of at least 32 characters.')

def hash_password(password: str):
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac('sha256', password.encode(), salt, 310000)
    return f'pbkdf2_sha256$310000${salt.hex()}${digest.hex()}'

def verify_password(password: str, encoded: str):
    try:
        _, iterations, salt, digest = encoded.split('$')
        check = hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), int(iterations))
        return hmac.compare_digest(check, bytes.fromhex(digest))
    except (ValueError, TypeError):
        return False

def token_for(user_id: int, generation: int = 0):
    require_secret()
    return jwt.encode({'sub': str(user_id), 'generation': generation, 'exp': datetime.now(timezone.utc) + timedelta(hours=12)}, SECRET, algorithm='HS256')

def token_identity(token: str):
    require_secret()
    try:
        claims = jwt.decode(token, SECRET, algorithms=['HS256'])
        return int(claims['sub']), int(claims.get('generation', 0))
    except (jwt.PyJWTError, KeyError, ValueError) as exc:
        raise HTTPException(status_code=401, detail='Invalid or expired token') from exc
