import json
from contextlib import asynccontextmanager
from io import BytesIO
from typing import Annotated, Literal
from fastapi import FastAPI, File, UploadFile, HTTPException, Depends, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, EmailStr, StringConstraints
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy import text
from sqlalchemy.dialects.postgresql import insert as postgres_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from .engine import compare, gap_analysis, parse_document, export_docx, export_pdf
from .advanced import advanced_match, rewrite_suggestions
from .storage import init_db, SessionLocal, User, UserProfile, RecoveryCredential, Analysis
from . import resume_library as library
from .account_controls import enforce_limit, issue_recovery_code, reset_password
from .security import hash_password, verify_password, token_for, token_identity, require_secret
import os

@asynccontextmanager
async def lifespan(app):
    require_secret()
    init_db()
    yield

app = FastAPI(title='AI Resume Matcher & Optimizer 2.0', version='2.0.0', lifespan=lifespan)
origins = os.getenv('CORS_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173').split(',')
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=['GET','POST','DELETE'], allow_headers=['Authorization','Content-Type'])
bearer = HTTPBearer()

def current_user(auth: HTTPAuthorizationCredentials = Depends(bearer)):
    uid, generation = token_identity(auth.credentials)
    with SessionLocal() as db:
        user = db.get(User, uid)
        if not user:
            raise HTTPException(401, 'Account no longer exists')
        recovery = db.get(RecoveryCredential, uid)
        if generation != (recovery.auth_generation if recovery else 0):
            raise HTTPException(401, 'Session expired. Sign in again.')
        return {'id': user.id, 'email': user.email}

def browser_address(request: Request):
    return request.client.host if request.client else 'unknown'

class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
DisplayName = Annotated[str, StringConstraints(
    strip_whitespace=True, min_length=1, max_length=100, pattern=r'^[^\x00-\x1f\x7f]+$',
)]

class Registration(Credentials):
    display_name: DisplayName | None = None

class ProfileInput(BaseModel):
    display_name: DisplayName

class RecoverySetup(BaseModel):
    password: str = Field(min_length=8, max_length=128)

class PasswordReset(Credentials):
    recovery_code: str = Field(min_length=30, max_length=100)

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
    template: Literal['classic', 'compact', 'early-career', 'editorial', 'slate'] = 'classic'

@app.get('/api/health')
def health():
    return {'status': 'ok', 'version': '2.0.0'}

@app.get('/api/ready')
def readiness():
    try:
        with SessionLocal() as db:
            db.execute(text('SELECT 1'))
    except SQLAlchemyError as exc:
        raise HTTPException(503, 'Database unavailable.') from exc
    return {'status': 'ok', 'database': 'available'}

@app.post('/api/auth/register', status_code=201)
def register(data: Registration, request: Request):
    enforce_limit('register', browser_address(request), 30)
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
def login(data: Credentials, request: Request):
    enforce_limit('login', browser_address(request), 100)
    enforce_limit('login-email', str(data.email).lower(), 15)
    with SessionLocal() as db:
        row = db.query(User, RecoveryCredential.auth_generation).outerjoin(
            RecoveryCredential, RecoveryCredential.user_id == User.id
        ).filter(User.email == str(data.email).lower()).first()
        if not row or not verify_password(data.password, row[0].password_hash):
            raise HTTPException(401, 'Invalid credentials')
        user, generation = row
        profile = db.get(UserProfile, user.id)
        return {'access_token': token_for(user.id, generation or 0), 'token_type': 'bearer', 'email': user.email,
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

@app.post('/api/auth/recovery-code')
def create_recovery_code(data: RecoverySetup, user=Depends(current_user)):
    enforce_limit('recovery-code', user['id'], 8)
    return {'recovery_code': issue_recovery_code(user['id'], data.password)}

@app.post('/api/auth/reset-password', status_code=204)
def recover_account(data: PasswordReset, request: Request):
    enforce_limit('recover-account', browser_address(request), 20)
    reset_password(str(data.email).lower(), data.recovery_code, data.password)

@app.post('/api/parse')
def parse(file: UploadFile = File(...), user=Depends(current_user)):
    enforce_limit('parse', user['id'], 30)
    try:
        raw = file.file.read(8 * 1024 * 1024 + 1)
        text = parse_document(file.filename or '', raw)
        return {'text': text, 'characters': len(text)}
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(422, 'Unable to read this document.') from exc

@app.post('/api/match')
def match(payload: MatchInput, user=Depends(current_user)):
    enforce_limit('match', user['id'], 60)
    result = advanced_match(payload.resume, payload.jd)
    # Persist only the result summary, never the raw resume/JD text.
    with SessionLocal() as db:
        db.add(Analysis(user_id=user['id'], score=result['score'], result_json=json.dumps(result)))
        db.commit()
    return result

@app.post('/api/match/preview')
def preview_match(payload: MatchInput, user=Depends(current_user)):
    enforce_limit('preview_match', user['id'], 120)
    return advanced_match(payload.resume, payload.jd)

@app.get('/api/history')
def history(user=Depends(current_user)):
    with SessionLocal() as db:
        rows = db.query(Analysis).filter(Analysis.user_id == user['id']).order_by(Analysis.id.desc()).limit(30).all()
        return [{'id': x.id, 'score': x.score, 'created_at': x.created_at.isoformat()} for x in rows]

@app.get('/api/resumes')
def saved_resumes(user=Depends(current_user)):
    return library.list_resumes(user['id'])

@app.post('/api/resumes', status_code=201)
def save_resume(payload: library.NewResume, user=Depends(current_user)):
    return library.create_resume(user['id'], payload)

@app.get('/api/resumes/{folder_id}/versions')
def resume_versions(folder_id: int, user=Depends(current_user)):
    return library.get_versions(user['id'], folder_id)

@app.post('/api/resumes/{folder_id}/versions', status_code=201)
def save_resume_version(folder_id: int, payload: library.VersionInput, user=Depends(current_user)):
    return library.create_version(user['id'], folder_id, payload)

@app.post('/api/resumes/{folder_id}/application')
def change_application(folder_id: int, payload: library.ApplicationDetails, user=Depends(current_user)):
    return library.update_application(user['id'], folder_id, payload)

@app.delete('/api/resumes/{folder_id}', status_code=204)
def remove_saved_resume(folder_id: int, user=Depends(current_user)):
    library.delete_resume(user['id'], folder_id)

@app.delete('/api/history/{analysis_id}', status_code=204)
def remove_analysis(analysis_id: int, user=Depends(current_user)):
    library.delete_analysis(user['id'], analysis_id)

@app.get('/api/portfolio')
def portfolio_projects(user=Depends(current_user)):
    return library.list_projects(user['id'])

@app.post('/api/portfolio', status_code=201)
def save_portfolio_project(payload: library.NewPortfolioProject, user=Depends(current_user)):
    return library.create_project(user['id'], payload)

@app.post('/api/portfolio/{project_id}')
def update_portfolio_project(project_id: int, payload: library.ProjectProgress, user=Depends(current_user)):
    return library.change_project(user['id'], project_id, payload)

@app.delete('/api/portfolio/{project_id}', status_code=204)
def delete_portfolio_project(project_id: int, user=Depends(current_user)):
    library.change_project(user['id'], project_id)

@app.post('/api/compare')
def compare_candidates(payload: CompareInput, user=Depends(current_user)):
    enforce_limit('compare_candidates', user['id'], 40)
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
    enforce_limit('export', user['id'], 50)
    data = export_pdf(payload.text, payload.template) if payload.format == 'pdf' else export_docx(payload.text, payload.template)
    mime = 'application/pdf' if payload.format == 'pdf' else 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    return StreamingResponse(BytesIO(data), media_type=mime, headers={'Content-Disposition': f'attachment; filename="optimized-resume.{payload.format}"'})

from .generator import GenerateInput, generate_resume

@app.post('/api/generate')
def generate(payload: GenerateInput, user=Depends(current_user)):
    enforce_limit('generate', user['id'], 30)
    return generate_resume(payload)
