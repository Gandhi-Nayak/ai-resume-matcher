"""SQLAlchemy persistence. SQLite default; PostgreSQL via DATABASE_URL."""
import os
from datetime import datetime, timezone
from sqlalchemy import create_engine, Column, Integer, String, DateTime, ForeignKey, Text, text
from sqlalchemy.orm import declarative_base, sessionmaker

DATABASE_URL = os.getenv('DATABASE_URL') or os.getenv('RESUMEIQ_NEON_DATABASE_URL')
if not DATABASE_URL:
    if os.getenv('VERCEL_ENV') == 'production':
        raise RuntimeError('Configure a PostgreSQL connection for the production API.')
    DATABASE_URL = 'sqlite:///./resumeiq.db'

scheme, separator, address = DATABASE_URL.partition('://')
if scheme in ('postgres', 'postgresql'):
    DATABASE_URL = f'postgresql+psycopg{separator}{address}'

engine = create_engine(DATABASE_URL, pool_pre_ping=True, connect_args={'check_same_thread': False} if DATABASE_URL.startswith('sqlite') else {})
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
Base = declarative_base()
class User(Base):
    __tablename__ = 'users'
    id = Column(Integer, primary_key=True)
    email = Column(String(320), unique=True, nullable=False, index=True)
    password_hash = Column(String(256), nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
class UserProfile(Base):
    __tablename__ = 'user_profiles'
    user_id = Column(Integer, ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    display_name = Column(String(100), nullable=False)

class Analysis(Base):
    __tablename__ = 'analyses'
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey('users.id'), nullable=False, index=True)
    score = Column(Integer, nullable=False)
    result_json = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
class ResumeFolder(Base):
    __tablename__ = 'resume_folders'
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey('users.id'), nullable=False, index=True)
    title = Column(String(120), nullable=False)
    company = Column(String(120), default='', nullable=False)
    role = Column(String(120), default='', nullable=False)
    status = Column(String(24), default='draft', nullable=False)
    interview_date = Column(String(10), default='', nullable=False)

class ResumeVersion(Base):
    __tablename__ = 'resume_versions'
    id = Column(Integer, primary_key=True)
    folder_id = Column(Integer, ForeignKey('resume_folders.id', ondelete='CASCADE'), nullable=False, index=True)
    text = Column(Text, nullable=False)
    job_description = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)

class PortfolioWorkspace(Base):
    __tablename__ = 'portfolio_workspaces'
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey('users.id'), nullable=False, index=True)
    title = Column(String(140), nullable=False)
    objective = Column(Text, nullable=False)
    milestones_done = Column(Integer, default=0, nullable=False)
    evidence_url = Column(String(500), default='', nullable=False)
    results = Column(Text, default='', nullable=False)

class RecoveryCredential(Base):
    __tablename__ = 'recovery_credentials'
    user_id = Column(Integer, ForeignKey('users.id'), primary_key=True)
    code_hash = Column(String(64), nullable=True)
    auth_generation = Column(Integer, default=0, nullable=False)

class RequestWindow(Base):
    __tablename__ = 'request_windows'
    key = Column(String(64), primary_key=True)
    bucket = Column(Integer, primary_key=True, index=True)
    attempts = Column(Integer, nullable=False)

def init_db():
    with engine.begin() as connection:
        if connection.dialect.name == 'postgresql':
            # Serialize table creation when multiple production instances start together.
            connection.execute(text('SELECT pg_advisory_xact_lock(825960412)'))
        Base.metadata.create_all(connection)
