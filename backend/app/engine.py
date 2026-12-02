"""Transparent, evidence-first resume analysis. Scores are heuristic fit indicators, not ATS predictions."""
import re
from collections import Counter
from datetime import date
from io import BytesIO
from typing import Any

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from reportlab.lib.colors import HexColor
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
    resume = '\n'.join(resume_evidence_lines(resume))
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
        import pymupdf
        from .pdf_text import read_pdf_text
        with pymupdf.open(stream=raw, filetype='pdf') as doc:
            if len(doc) > 35:
                raise ValueError('Maximum 35 pages per document.')
            text = read_pdf_text(doc)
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

PROPOSED_PROJECTS_HEADING = "PROPOSED PORTFOLIO PROJECTS"
RESUME_HEADINGS = frozenset({
    "PROFESSIONAL SUMMARY", "SKILLS", "EXPERIENCE", "PROJECTS", "EDUCATION",
    "CERTIFICATIONS", "EDUCATION & CERTIFICATIONS", "ACHIEVEMENTS & CERTIFICATIONS", "ADDITIONAL EXPERIENCE",
    "ADDITIONAL INFORMATION", "LANGUAGES", "AWARDS", "PUBLICATIONS", PROPOSED_PROJECTS_HEADING,
})


def resume_evidence_lines(text: str) -> list[str]:
    """Keep line positions while excluding future project plans from evidence."""
    lines = []
    in_plan = False
    for line in text.splitlines():
        heading = line.strip().rstrip(":").upper()
        if heading in RESUME_HEADINGS:
            in_plan = heading == PROPOSED_PROJECTS_HEADING
        lines.append("" if in_plan else line)
    return lines


def resume_rows(text: str):
    lines = text.strip().splitlines()
    has_sections = any(line.strip() in RESUME_HEADINGS for line in lines)
    in_header = has_sections
    for index, raw_line in enumerate(lines):
        line = raw_line.strip()
        if line in RESUME_HEADINGS:
            in_header = False
            yield "section", line
        elif not line:
            yield "space", ""
        elif line.startswith("• "):
            yield "bullet", line[2:]
        elif in_header:
            yield ("title" if index == 0 else "contact"), line
        else:
            yield "body", line


def export_docx(text: str) -> bytes:
    doc = Document()
    page = doc.sections[0]
    page.page_width, page.page_height = Inches(8.5), Inches(11)
    page.top_margin = page.bottom_margin = Inches(.65)
    page.left_margin = page.right_margin = Inches(.7)
    for name in ("Normal", "List Bullet", "Heading 2"):
        style = doc.styles[name]
        style.font.name = "Times New Roman"
        style.font.size = Pt(11)
        style.font.color.rgb = RGBColor.from_string("17212D")
        style.paragraph_format.space_after = Pt(3)
        style.paragraph_format.line_spacing = 1.05

    for kind, line in resume_rows(text):
        if kind == "section":
            paragraph = doc.add_heading(line, level=2)
            border = OxmlElement("w:pBdr")
            bottom = OxmlElement("w:bottom")
            for name, value in {"val": "single", "sz": "4", "space": "2", "color": "475569"}.items():
                bottom.set(qn(f"w:{name}"), value)
            border.append(bottom)
            paragraph._p.get_or_add_pPr().append(border)
        elif kind == "bullet":
            paragraph = doc.add_paragraph(line, style="List Bullet")
            paragraph.paragraph_format.keep_together = True
        else:
            paragraph = doc.add_paragraph()
            run = paragraph.add_run(line)
            if kind in ("title", "contact"):
                paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
                paragraph.paragraph_format.keep_with_next = True
                if kind == "title":
                    run.font.size = Pt(22)
                    run.bold = True
            elif kind == "space":
                paragraph.paragraph_format.space_after = Pt(0)
                paragraph.paragraph_format.line_spacing = Pt(5)

    out = BytesIO()
    doc.save(out)
    return out.getvalue()


def export_pdf(text: str) -> bytes:
    out = BytesIO()
    canvas = Canvas(out, pagesize=letter)
    width, height = letter
    margin = 50
    y = height - 55
    for kind, line in resume_rows(text):
        if kind == "space":
            y -= 6
            continue

        heading = kind == "section"
        centered = kind in ("title", "contact")
        bullet = kind == "bullet"
        font = "Times-Bold" if kind in ("section", "title") else "Times-Roman"
        size = 22 if kind == "title" else 11
        leading = 27 if kind == "title" else 14
        indent = 14 if bullet else 0
        wrapped = simpleSplit(line, font, size, width - 2 * margin - indent)
        height_needed = len(wrapped) * leading + (21 if heading else 0)
        if (heading or bullet) and height_needed <= height - 107 and y - height_needed < 52:
            canvas.showPage()
            y = height - 55
        for index, part in enumerate(wrapped):
            if y < 52:
                canvas.showPage()
                y = height - 55
            canvas.setFont(font, size)
            canvas.setFillColor(HexColor("#17212d"))
            if centered:
                canvas.drawCentredString(width / 2, y, part)
            else:
                if bullet and index == 0:
                    canvas.drawString(margin, y, "•")
                canvas.drawString(margin + indent, y, part)
            y -= leading
        if heading:
            canvas.setStrokeColor(HexColor("#475569"))
            canvas.setLineWidth(.5)
            canvas.line(margin, y + 10, width - margin, y + 10)
            y -= 3
    canvas.save()
    return out.getvalue()
