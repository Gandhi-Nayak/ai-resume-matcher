import json
from contextlib import asynccontextmanager
from io import BytesIO
from typing import Annotated, Literal
from fastapi import FastAPI, File, UploadFile, HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, EmailStr, StringConstraints
from sqlalchemy.exc import IntegrityError
from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from .engine import compare, gap_analysis, parse_document, export_docx, export_pdf
from .advanced import advanced_match, rewrite_suggestions
from .storage import init_db, SessionLocal, User, UserProfile, Analysis
from .security import hash_password, verify_password, token_for, token_user, require_secret
import os

@asynccontextmanager
async def lifespan(app):
    require_secret()
    init_db()
    yield

app = FastAPI(title='AI Resume Matcher & Optimizer 2.0', version='2.0.0', lifespan=lifespan)
origins = os.getenv('CORS_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173').split(',')
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=['GET','POST'], allow_headers=['Authorization','Content-Type'])
bearer = HTTPBearer()

def current_user(auth: HTTPAuthorizationCredentials = Depends(bearer)):
    uid = token_user(auth.credentials)
    with SessionLocal() as db:
        user = db.get(User, uid)
        if not user:
            raise HTTPException(401, 'Account no longer exists')
        return {'id': user.id, 'email': user.email}

class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
DisplayName = Annotated[str, StringConstraints(
    strip_whitespace=True, min_length=1, max_length=100, pattern=r'^[^\x00-\x1f\x7f]+$',
)]

class Registration(Credentials):
    display_name: DisplayName | None = None

class ProfileInput(BaseModel):
    display_name: DisplayName

class MatchInput(BaseModel):
    resume: str = Field(min_length=20, max_length=120000)
    jd: str = Field(min_length=20, max_length=120000)
class CompareInput(BaseModel):
    candidate_a: str = Field(min_length=20, max_length=120000)
    candidate_b: str = Field(min_length=20, max_length=120000)
    jd: str = Field(min_length=20, max_length=120000)
class GapInput(BaseModel):
    roles: list[dict] = Field(max_length=100)
class ExportInput(BaseModel):
    text: str = Field(min_length=1, max_length=120000)
    format: Literal['pdf', 'docx']

@app.get('/api/health')
def health():
    return {'status': 'ok', 'version': '2.0.0'}

@app.post('/api/auth/register', status_code=201)
def register(data: Registration):
    with SessionLocal() as db:
        user = User(email=str(data.email).lower(), password_hash=hash_password(data.password))
        db.add(user)
        try:
            db.flush()
            if data.display_name:
                db.add(UserProfile(user_id=user.id, display_name=data.display_name))
            db.commit()
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, 'Email is already registered')
        return {'access_token': token_for(user.id), 'token_type': 'bearer', 'email': user.email,
                'display_name': data.display_name}

@app.post('/api/auth/login')
def login(data: Credentials):
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == str(data.email).lower()).first()
        if not user or not verify_password(data.password, user.password_hash):
            raise HTTPException(401, 'Invalid credentials')
        profile = db.get(UserProfile, user.id)
        return {'access_token': token_for(user.id), 'token_type': 'bearer', 'email': user.email,
                'display_name': profile.display_name if profile else None}

@app.get('/api/auth/me')
def me(user=Depends(current_user)):
    with SessionLocal() as db:
        profile = db.get(UserProfile, user['id'])
        return {**user, 'display_name': profile.display_name if profile else None}

@app.post('/api/auth/profile')
def update_profile(data: ProfileInput, user=Depends(current_user)):
    with SessionLocal() as db:
        insert = postgres_insert if db.get_bind().dialect.name == 'postgresql' else sqlite_insert
        statement = insert(UserProfile).values(user_id=user['id'], display_name=data.display_name)
        db.execute(statement.on_conflict_do_update(
            index_elements=[UserProfile.user_id],
            set_={'display_name': statement.excluded.display_name},
        ))
        db.commit()
    return {'email': user['email'], 'display_name': data.display_name}

@app.post('/api/parse')
async def parse(file: UploadFile = File(...), user=Depends(current_user)):
    try:
        raw = await file.read(8 * 1024 * 1024 + 1)
        text = parse_document(file.filename or '', raw)
        return {'text': text, 'characters': len(text)}
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(422, 'Unable to read this document.') from exc

@app.post('/api/match')
def match(payload: MatchInput, user=Depends(current_user)):
    result = advanced_match(payload.resume, payload.jd)
    # Persist only the result summary, never the raw resume/JD text.
    with SessionLocal() as db:
        db.add(Analysis(user_id=user['id'], score=result['score'], result_json=json.dumps(result)))
        db.commit()
    return result

@app.get('/api/history')
def history(user=Depends(current_user)):
    with SessionLocal() as db:
        rows = db.query(Analysis).filter(Analysis.user_id == user['id']).order_by(Analysis.id.desc()).limit(30).all()
        return [{'id': x.id, 'score': x.score, 'created_at': x.created_at.isoformat()} for x in rows]

@app.post('/api/compare')
def compare_candidates(payload: CompareInput, user=Depends(current_user)):
    return {'candidate_a': advanced_match(payload.candidate_a, payload.jd),
            'candidate_b': advanced_match(payload.candidate_b, payload.jd),
            'disclaimer': 'Evidence-based comparison for human review, not automated hiring or rejection.'}

@app.post('/api/rewrite')
def rewrite(payload: MatchInput, user=Depends(current_user)):
    return rewrite_suggestions(payload.resume, payload.jd)

@app.post('/api/gaps')
def gaps(payload: GapInput, user=Depends(current_user)):
    try:
        return {'gaps': gap_analysis(payload.roles)}
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc

@app.post('/api/export')
def export(payload: ExportInput, user=Depends(current_user)):
    data = export_pdf(payload.text) if payload.format == 'pdf' else export_docx(payload.text)
    mime = 'application/pdf' if payload.format == 'pdf' else 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    return StreamingResponse(BytesIO(data), media_type=mime, headers={'Content-Disposition': f'attachment; filename="optimized-resume.{payload.format}"'})

from .generator import GenerateInput, generate_resume

@app.post('/api/generate')
def generate(payload: GenerateInput, user=Depends(current_user)):
    return generate_resume(payload)
