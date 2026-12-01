"""Transparent, evidence-first resume analysis. Scores are heuristic fit indicators, not ATS predictions."""
import re
from collections import Counter
from datetime import date
from io import BytesIO
from typing import Any

from docx import Document
from reportlab.lib.pagesizes import letter
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen.canvas import Canvas

SKILLS = {
    'python': ['python'], 'java': ['java'], 'javascript': ['javascript', 'js'],
    'typescript': ['typescript'], 'react': ['react', 'react.js'], 'node.js': ['node.js', 'nodejs'],
    'fastapi': ['fastapi'], 'django': ['django'], 'sql': ['sql'], 'postgresql': ['postgresql', 'postgres'],
    'mysql': ['mysql'], 'mongodb': ['mongodb'], 'aws': ['aws', 'amazon web services'],
    'azure': ['azure', 'microsoft azure'], 'gcp': ['gcp', 'google cloud'], 'docker': ['docker'],
    'kubernetes': ['kubernetes', 'k8s'], 'terraform': ['terraform'], 'ansible': ['ansible'],
    'jenkins': ['jenkins'], 'github actions': ['github actions'], 'git': ['git'],
    'linux': ['linux'], 'ci/cd': ['ci/cd', 'continuous integration'], 'devops': ['devops'],
    'machine learning': ['machine learning'], 'nlp': ['nlp', 'natural language processing'],
    'pytorch': ['pytorch'], 'tensorflow': ['tensorflow'], 'scikit-learn': ['scikit-learn', 'sklearn'],
    'pandas': ['pandas'], 'numpy': ['numpy'], 'power bi': ['power bi'],
    'tableau': ['tableau'], 'excel': ['excel'], 'rest api': ['rest api', 'restful'],
    'microservices': ['microservices'], 'agile': ['agile'], 'scrum': ['scrum'],
    'security': ['security'], 'iam': ['iam', 'identity and access management'],
    'entra id': ['entra id', 'azure active directory', 'azure ad'], 'rbac': ['rbac'],
    'mfa': ['mfa', 'multi-factor authentication'], 'conditional access': ['conditional access'],
    'microsoft defender': ['microsoft defender', 'defender for cloud'],
    'sentinel': ['microsoft sentinel', 'azure sentinel'], 'siem': ['siem'],
    'incident response': ['incident response'], 'vulnerability management': ['vulnerability management'],
    'compliance': ['compliance'], 'iso 27001': ['iso 27001'], 'soc 2': ['soc 2'],
    'networking': ['networking'], 'firewalls': ['firewall', 'firewalls'],
    'communication': ['communication'], 'leadership': ['leadership'],
}
STOP = set('the and for with from that this your you are our will have has using used able experience years work working skills strong knowledge role team candidate required preferred responsibilities including across into about more than must should'.split())

def clean(s: str) -> str:
    return re.sub(r'\s+', ' ', s).strip()

def extract_skills(text: str) -> list[str]:
    low = text.lower()
    found = []
    for name, aliases in SKILLS.items():
        if any(re.search(r'(?<![\w])' + re.escape(alias) + r'(?![\w])', low) for alias in aliases):
            found.append(name)
    return sorted(found)

def evidence(text: str, skill: str) -> str | None:
    aliases = SKILLS[skill]
    for line in text.splitlines():
        if any(re.search(r'(?<![\w])' + re.escape(a) + r'(?![\w])', line, re.I) for a in aliases):
            return clean(line)[:240]
    return None

def tokenize(text: str) -> Counter:
    return Counter(t for t in re.findall(r'[a-z][a-z0-9+#.-]{2,}', text.lower()) if t not in STOP)

def similarity(a: str, b: str) -> float:
    # Cosine over term frequencies: deterministic and works offline.
    x, y = tokenize(a), tokenize(b)
    if not x or not y:
        return 0.0
    dot = sum(v * y.get(k, 0) for k, v in x.items())
    normx = sum(v*v for v in x.values()) ** .5
    normy = sum(v*v for v in y.values()) ** .5
    return dot / (normx * normy)

def analyze(resume: str, jd: str) -> dict[str, Any]:
    if len(clean(resume)) < 20 or len(clean(jd)) < 20:
        raise ValueError('Resume and job description must each contain at least 20 characters.')
    required = extract_skills(jd)
    present = extract_skills(resume)
    matched = [s for s in required if s in present]
    missing = [s for s in required if s not in present]
    coverage = len(matched) / len(required) if required else None
    semantic = similarity(resume, jd)
    # Without detected JD skills, do not imply a skill-coverage measurement exists.
    score = round(100 * (.75 * coverage + .25 * semantic)) if coverage is not None else round(100 * semantic)
    return {
        'score': score, 'score_label': 'Heuristic job-description relevance (not an official ATS score)',
        'skill_coverage': round(coverage * 100) if coverage is not None else None,
        'text_similarity': round(semantic * 100),
        'matched_skills': [{'skill': s, 'evidence': evidence(resume, s)} for s in matched],
        'missing_skills': missing,
        'resume_skills': present, 'jd_skills': required,
        'suggestions': suggestions(resume, jd, missing),
        'methodology': '75% detected JD skill coverage + 25% bag-of-words cosine similarity; if no JD skills are detected, similarity only. This is a heuristic, not a validated hiring prediction.',
    }

def suggestions(resume: str, jd: str, missing: list[str]) -> list[str]:
    output = ['Tailor the professional summary to the target role using only verified experience.',
              'Lead bullet points with concrete actions and outcomes you can substantiate.',
              'Review all suggested changes before exporting; never add unverified facts.']
    if missing:
        output.append('The JD mentions ' + ', '.join(missing[:8]) + '. Add these only if you genuinely have the experience; otherwise consider learning or projects.')
    return output

def compare(a: str, b: str, jd: str) -> dict:
    return {'candidate_a': analyze(a, jd), 'candidate_b': analyze(b, jd),
            'disclaimer': 'Evidence-based comparison for human review; never an automated hiring or rejection decision.'}

def parse_document(filename: str, raw: bytes) -> str:
    if len(raw) > 8 * 1024 * 1024:
        raise ValueError('Maximum file size is 8 MB.')
    ext = filename.lower().rsplit('.', 1)[-1]
    if ext == 'pdf':
        import fitz
        with fitz.open(stream=raw, filetype='pdf') as doc:
            if len(doc) > 35:
                raise ValueError('Maximum 35 pages per document.')
            text = '\n'.join(page.get_text() for page in doc)
    elif ext == 'docx':
        document = Document(BytesIO(raw))
        text = '\n'.join([p.text for p in document.paragraphs] + [cell.text for table in document.tables for row in table.rows for cell in row.cells])
    elif ext == 'txt':
        text = raw.decode('utf-8-sig')
    else:
        raise ValueError('Only PDF, DOCX, and TXT files are supported.')
    if not text.strip():
        raise ValueError('No selectable text found. Scanned PDFs need OCR, which is not enabled.')
    return text[:120000]

def gap_analysis(roles: list[dict]) -> list[dict]:
    """Accept YYYY-MM start/end; do not infer activities during gaps."""
    periods = []
    for role in roles:
        try:
            start = date.fromisoformat(role['start'] + '-01')
            end = date.fromisoformat(role['end'] + '-01') if role.get('end') else date.today().replace(day=1)
        except (ValueError, KeyError, TypeError):
            raise ValueError('Each role needs YYYY-MM start and optional YYYY-MM end.')
        if end < start:
            raise ValueError('A role end date cannot precede its start date.')
        periods.append((start.year*12+start.month, end.year*12+end.month, role.get('title', 'Role')))
    periods.sort()
    gaps = []
    for prev, nxt in zip(periods, periods[1:]):
        missing_months = nxt[0] - prev[1] - 1
        if missing_months > 0:
            start_m, end_m = prev[1]+1, nxt[0]-1
            fmt = lambda m: f'{(m-1)//12:04d}-{(m-1)%12+1:02d}'
            gaps.append({'start': fmt(start_m), 'end': fmt(end_m), 'months': missing_months,
                         'prompt': 'What did you actually do during this period? Only confirmed activities can be included.'})
    return gaps

RESUME_HEADINGS = frozenset({
    "PROFESSIONAL SUMMARY", "SKILLS", "EXPERIENCE", "PROJECTS", "EDUCATION",
    "CERTIFICATIONS", "EDUCATION & CERTIFICATIONS", "ADDITIONAL EXPERIENCE",
    "ADDITIONAL INFORMATION", "LANGUAGES", "AWARDS", "PUBLICATIONS",
})


def export_docx(text: str) -> bytes:
    doc = Document()
    for line in text.splitlines():
        if line in RESUME_HEADINGS:
            doc.add_heading(line, level=2)
        elif line.startswith("• "):
            doc.add_paragraph(line[2:], style="List Bullet")
        else:
            doc.add_paragraph(line)
    out = BytesIO()
    doc.save(out)
    return out.getvalue()


def export_pdf(text: str) -> bytes:
    out = BytesIO()
    canvas = Canvas(out, pagesize=letter)
    width, height = letter
    y = height - 55
    for line in text.splitlines():
        heading = line in RESUME_HEADINGS
        bullet = line.startswith("• ")
        font = "Helvetica-Bold" if heading else "Helvetica"
        size = 11 if heading else 10
        indent = 14 if bullet else 0
        if not line:
            y -= 7
            continue
        wrapped = simpleSplit(line[2:] if bullet else line, font, size, width - 100 - indent)
        if heading and y < 85:
            canvas.showPage()
            y = height - 55
        for index, part in enumerate(wrapped):
            if y < 55:
                canvas.showPage()
                y = height - 55
            canvas.setFont(font, size)
            if bullet and index == 0:
                canvas.drawString(50, y, "•")
            canvas.drawString(50 + indent, y, part)
            y -= 15
    canvas.save()
    return out.getvalue()
