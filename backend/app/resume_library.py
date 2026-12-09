from datetime import date
from typing import Annotated, Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import delete, func, select

from .storage import Analysis, PortfolioWorkspace, ResumeFolder, ResumeVersion, SessionLocal

ShortText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]

class ApplicationDetails(BaseModel):
    title: ShortText = Field(min_length=1)
    company: ShortText = ''
    role: ShortText = ''
    status: Literal['draft', 'applied', 'interviewing', 'offer', 'closed'] = 'draft'
    interview_date: date | None = None

class VersionInput(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120000)]
    job_description: str = Field(default='', max_length=120000)

class NewResume(ApplicationDetails, VersionInput):
    pass

def owned_folder(db, user_id, folder_id):
    row = db.scalar(select(ResumeFolder).where(ResumeFolder.id == folder_id, ResumeFolder.user_id == user_id))
    if row is None:
        raise HTTPException(404, 'Saved resume was not found.')
    return row

def application_data(row):
    return {key: getattr(row, key) for key in ('id', 'title', 'company', 'role', 'status', 'interview_date')}

def version_data(row):
    return {'id': row.id, 'text': row.text, 'job_description': row.job_description, 'created_at': row.created_at}

def list_resumes(user_id):
    with SessionLocal() as db:
        counts = select(ResumeVersion.folder_id, func.count().label('count'), func.max(ResumeVersion.id).label('latest')).group_by(ResumeVersion.folder_id).subquery()
        query = select(ResumeFolder, counts.c.count).join(counts, counts.c.folder_id == ResumeFolder.id, isouter=True)
        return [{**application_data(row), 'version_count': count or 0} for row, count in db.execute(
            query.where(ResumeFolder.user_id == user_id).order_by(counts.c.latest.desc().nulls_last(), ResumeFolder.id.desc())
        )]

def get_versions(user_id, folder_id):
    with SessionLocal() as db:
        folder = owned_folder(db, user_id, folder_id)
        versions = db.scalars(select(ResumeVersion).where(ResumeVersion.folder_id == folder.id).order_by(ResumeVersion.id.desc()))
        return [version_data(row) for row in versions]

def create_resume(user_id, payload):
    with SessionLocal() as db:
        details = payload.model_dump(mode='json', exclude={'text', 'job_description'})
        details['interview_date'] = details['interview_date'] or ''
        folder = ResumeFolder(user_id=user_id, **details)
        db.add(folder)
        db.flush()
        db.add(ResumeVersion(folder_id=folder.id, text=payload.text, job_description=payload.job_description))
        data = application_data(folder)
        db.commit()
        return data

def create_version(user_id, folder_id, payload):
    with SessionLocal() as db:
        folder = owned_folder(db, user_id, folder_id)
        version = ResumeVersion(folder_id=folder.id, **payload.model_dump())
        db.add(version)
        db.flush()
        data = version_data(version)
        db.commit()
        return data

def update_application(user_id, folder_id, payload):
    with SessionLocal() as db:
        folder = owned_folder(db, user_id, folder_id)
        for key, value in payload.model_dump(mode='json').items():
            setattr(folder, key, value if value is not None else '')
        data = application_data(folder)
        db.commit()
        return data

def delete_resume(user_id, folder_id):
    with SessionLocal() as db:
        folder = owned_folder(db, user_id, folder_id)
        db.execute(delete(ResumeVersion).where(ResumeVersion.folder_id == folder.id))
        db.delete(folder)
        db.commit()

def delete_analysis(user_id, analysis_id):
    with SessionLocal() as db:
        deleted = db.execute(delete(Analysis).where(Analysis.user_id == user_id, Analysis.id == analysis_id))
        if not deleted.rowcount:
            raise HTTPException(404, 'Analysis was not found.')
        db.commit()

class NewPortfolioProject(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=140)]
    objective: str = Field(min_length=1, max_length=1500)

class ProjectProgress(BaseModel):
    milestones_done: int = Field(ge=0, le=7)
    evidence_url: str = Field(default='', max_length=500, pattern=r'^(?:https?://[^\s]+)?$')
    results: str = Field(default='', max_length=2400)

def portfolio_data(row):
    return {key: getattr(row, key) for key in ('id', 'title', 'objective', 'milestones_done', 'evidence_url', 'results')}

def list_projects(user_id):
    with SessionLocal() as db:
        query = select(PortfolioWorkspace).where(PortfolioWorkspace.user_id == user_id)
        return [portfolio_data(row) for row in db.scalars(query.order_by(PortfolioWorkspace.id.desc()))]

def create_project(user_id, payload):
    with SessionLocal() as db:
        row = PortfolioWorkspace(user_id=user_id, **payload.model_dump())
        db.add(row)
        db.flush()
        data = portfolio_data(row)
        db.commit()
        return data

def change_project(user_id, project_id, payload=None):
    with SessionLocal() as db:
        row = db.scalar(select(PortfolioWorkspace).where(PortfolioWorkspace.id == project_id, PortfolioWorkspace.user_id == user_id))
        if row is None:
            raise HTTPException(404, 'Portfolio project was not found.')
        if payload is None:
            db.delete(row)
            db.commit()
            return None
        for key, value in payload.model_dump().items():
            setattr(row, key, value)
        data = portfolio_data(row)
        db.commit()
        return data
