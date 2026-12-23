"""Transparent, evidence-first resume analysis. Scores are heuristic fit indicators, not ATS predictions."""
import re
from collections import Counter
from datetime import date
from io import BytesIO
from typing import Any
from unicodedata import normalize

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

SKILL_PATTERNS = {
    skill: re.compile(r'(?<![\w+#])(?:' + '|'.join(map(re.escape, aliases)) + r')(?![\w+#])', re.I)
    for skill, aliases in SKILLS.items()
}
NEGATED_SKILL = re.compile(
    r"\b(?:no|not|never|without|lack(?:ed|ing)?|unfamiliar|haven.t|hasn.t|didn.t|learning|plan to learn)\b", re.I
)
ACTION_EVIDENCE = re.compile(
    r"\b(?:built|created|developed|used|using|implemented|packaged|containerized|shipped|maintained|designed|deployed|automated|"
    r"analyzed|tested|configured|managed|wrote|delivered|integrated|migrated|debugged|worked|certified)\b", re.I
)

def extract_skills(text: str) -> list[str]:
    return sorted(skill for skill, pattern in SKILL_PATTERNS.items() if pattern.search(text))

def skill_support(text: str) -> dict[str, dict]:
    support = {}
    for line in text.splitlines():
        clauses = re.split(r'(?<=[.!?])\s+|;|\bbut\b|,\s*(?=(?:no|not|never|without)\b)', line, flags=re.I)
        for clause in clauses:
            if NEGATED_SKILL.search(clause):
                continue
            status = 'demonstrated' if ACTION_EVIDENCE.search(clause) else 'listed'
            for skill in extract_skills(clause):
                if skill not in support or (status == 'demonstrated' and support[skill]['status'] == 'listed'):
                    support[skill] = {'status': status, 'evidence': clean(clause)[:240]}
    return support

def evidence(text: str, skill: str) -> str | None:
    return skill_support(text).get(skill, {}).get('evidence')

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
    support = skill_support(resume)
    present = sorted(support)
    matched = [s for s in required if s in present]
    missing = [s for s in required if s not in present]
    coverage = sum(1 if support[s]['status'] == 'demonstrated' else .5 for s in matched) / len(required) if required else None
    semantic = similarity(resume, jd)
    # Without detected JD skills, do not imply a skill-coverage measurement exists.
    score = round(100 * (.75 * coverage + .25 * semantic)) if coverage is not None else round(100 * semantic)
    return {
        'score': score, 'score_label': 'Heuristic job-description relevance (not an official ATS score)',
        'skill_coverage': round(coverage * 100) if coverage is not None else None,
        'text_similarity': round(semantic * 100),
        'matched_skills': [{'skill': s, **support[s]} for s in matched],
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
        from docx.text.paragraph import Paragraph
        paragraphs = []
        for item in document.iter_inner_content():
            if isinstance(item, Paragraph):
                paragraphs.append(item.text)
            else:
                paragraphs.extend(' | '.join(cell.text for cell in row.cells) for row in item.rows)
        text = '\n'.join(paragraphs)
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
    from .pdf_text import BULLET, SKILLS_HEADING

    lines = text.strip().splitlines()
    skills_heading = re.compile(SKILLS_HEADING + r":?", re.I)
    lines = ["SKILLS" if skills_heading.fullmatch(line.strip()) else line for line in lines]
    headline_pattern = re.compile(r"^(?:target (?:role|title|job title)|role|job title|position|resume headline|resume title|headline)\s*:\s*(.+)$", re.I)
    in_header = any(line.strip() in RESUME_HEADINGS for line in lines) or any(
        headline_pattern.match(line.strip()) for line in lines[:4]
    )
    for index, raw_line in enumerate(lines):
        line = raw_line.strip()
        if line in RESUME_HEADINGS:
            in_header = False
            yield "section", line
        elif not line:
            yield "space", ""
        elif BULLET.match(line):
            content = BULLET.sub("", line, count=1)
            if content:
                yield "bullet", content
        elif in_header:
            headline = headline_pattern.match(line)
            if headline:
                yield "headline", headline.group(1)
            else:
                yield ("title" if index == 0 else "contact"), line
        else:
            yield "body", line


TEMPLATE_FORMATS = {
    'classic': ('Times New Roman', 'Times-Roman', 'Times-Bold', '#17212d', 11, 22, 50),
    'compact': ('Arial', 'Helvetica', 'Helvetica-Bold', '#17212d', 9.5, 18, 42),
    'early-career': ('Arial', 'Helvetica', 'Helvetica-Bold', '#214269', 11, 22, 50),
    'editorial': ('Times New Roman', 'Times-Roman', 'Times-Bold', '#592f48', 11.5, 24, 56),
    'slate': ('Arial', 'Helvetica', 'Helvetica-Bold', '#204b48', 10.5, 21, 46),
}

UNREADABLE_RESUME_GLYPHS = str.maketrans({"■": "?", "□": "?", "\ufffd": "?"})


def export_docx(text: str, template: str = 'classic') -> bytes:
    doc = Document()
    page = doc.sections[0]
    page.page_width, page.page_height = Inches(8.5), Inches(11)
    page.top_margin = page.bottom_margin = Inches(.65)
    font_name, _, _, color, body_size, title_size, margin = TEMPLATE_FORMATS[template]
    page.left_margin = page.right_margin = Pt(margin)
    for name in ("Normal", "List Bullet", "Heading 2"):
        style = doc.styles[name]
        style.font.name = font_name
        style.font.size = Pt(body_size)
        style.font.color.rgb = RGBColor.from_string(color[1:].upper())
        style.paragraph_format.space_after = Pt(3)
        style.paragraph_format.line_spacing = 1.05

    for kind, line in resume_rows(text):
        line = line.translate(UNREADABLE_RESUME_GLYPHS)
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
            if kind in ("title", "headline", "contact"):
                paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
                paragraph.paragraph_format.keep_with_next = True
                if kind == "title":
                    run.font.size = Pt(title_size)
                if kind in ("title", "headline"):
                    run.bold = True
            elif kind == "space":
                paragraph.paragraph_format.space_after = Pt(0)
                paragraph.paragraph_format.line_spacing = Pt(5)

    out = BytesIO()
    doc.save(out)
    return out.getvalue()


def export_pdf(text: str, template: str = 'classic') -> bytes:
    out = BytesIO()
    canvas = Canvas(out, pagesize=letter)
    width, height = letter
    _, regular_font, bold_font, color, body_size, title_size, margin = TEMPLATE_FORMATS[template]
    y = height - 55
    for kind, line in resume_rows(text):
        if kind == "space":
            y -= 6
            continue

        heading = kind == "section"
        centered = kind in ("title", "headline", "contact")
        bullet = kind == "bullet"
        font = bold_font if kind in ("section", "title", "headline") else regular_font
        size = title_size if kind == "title" else body_size
        leading = size + (5 if kind == "title" else 3)
        indent = 14 if bullet else 0
        # The built-in PDF fonts use WinAnsi. Normalize common variants before
        # measuring, and use a readable placeholder for any unmapped glyph.
        line = normalize("NFKC", line).translate(UNREADABLE_RESUME_GLYPHS)
        line = line.replace("−", "–").replace("‐", "-").replace("⁄", "/")
        line = line.encode("cp1252", errors="replace").decode("cp1252")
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
            canvas.setFillColor(HexColor(color))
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
