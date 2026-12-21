from app.engine import analyze, compare, gap_analysis, export_docx, export_pdf, parse_document

def test_match_has_evidence():
    result = analyze('Built Python APIs using FastAPI and PostgreSQL for enterprise services.', 'Seeking Python and FastAPI developer experienced in Azure and PostgreSQL.')
    assert 'azure' in result['missing_skills']
    assert any(x['skill'] == 'python' and 'Python' in x['evidence'] for x in result['matched_skills'])
    assert 0 <= result['score'] <= 100

def test_comparison_uses_same_jd():
    result = compare('Python and Azure experience on enterprise projects.', 'React and JavaScript experience building applications.', 'Seeking Python and Azure engineer for cloud projects.')
    assert result['candidate_a']['score'] > result['candidate_b']['score']

def test_gap_detection():
    result = gap_analysis([{'start':'2020-01','end':'2021-03'},{'start':'2021-06','end':'2022-02'}])
    assert result[0]['months'] == 2
    assert result[0]['start'] == '2021-04'

def test_export_roundtrip():
    docx = export_docx('Sample Resume\nPython engineer')
    pdf = export_pdf('Sample Resume\nPython engineer')
    assert parse_document('resume.docx', docx).startswith('Sample Resume')
    assert parse_document('resume.pdf', pdf).startswith('Sample Resume')

def test_unsupported_extension():
    try:
        parse_document('bad.exe', b'not a resume')
        assert False
    except ValueError:
        pass


def test_pdf_import_recovers_visual_sections_and_detached_bullets():
    from io import BytesIO
    from reportlab.pdfgen.canvas import Canvas

    buffer = BytesIO()
    pdf = Canvas(buffer)
    for heading, y in [('EXPERIENCE', 750), ('PROJECTS', 680), ('LANGUAGES', 600),
                       ('Achievements & Certifications', 555)]:
        pdf.drawString(50, y, heading)
    pdf.drawString(50, 731, 'Example Company')
    pdf.drawString(50, 662, 'Sales Dashboard')
    pdf.drawString(64, 712, 'Maintained reporting systems for the sales team,')
    pdf.drawString(64, 698, 'including recurring reconciliation checks.')
    pdf.drawString(64, 644, 'Built a dashboard that tracked weekly inventory changes.')
    pdf.drawString(50, 581, 'Python, SQL')
    pdf.drawString(64, 536, 'Completed a reporting certification.')
    for y in [712, 644, 536]:
        pdf.drawString(50, y, '•')
    pdf.showPage()
    pdf.drawString(50, 748, 'EDUCATION')
    pdf.drawString(50, 730, 'Bachelor of Science')
    pdf.save()

    assert parse_document('resume.pdf', buffer.getvalue()).splitlines() == [
        'EXPERIENCE', 'Example Company',
        '• Maintained reporting systems for the sales team, including recurring reconciliation checks.',
        'PROJECTS', 'Sales Dashboard',
        '• Built a dashboard that tracked weekly inventory changes.',
        'LANGUAGES', 'Python, SQL', 'Achievements & Certifications',
        '• Completed a reporting certification.', 'EDUCATION', 'Bachelor of Science',
    ]


def test_pdf_export_keeps_wrapped_bullets_together_at_page_breaks():
    import pymupdf

    bullet = '• Built analytics workflows using Python and SQL to process weekly sales data and monitor exceptions for the reporting team.'
    text = '\n'.join(['EXPERIENCE', *['Experience line'] * 47, bullet, 'PROJECTS', 'Dashboard'])
    with pymupdf.open(stream=export_pdf(text), filetype='pdf') as document:
        assert len(document) == 2
        assert 'Built analytics workflows' not in document[0].get_text()
        assert 'Built analytics workflows' in document[1].get_text()
        assert 'reporting team.' in document[1].get_text()


def test_pdf_import_rejoins_an_indented_bullet_across_pages():
    from io import BytesIO
    from reportlab.lib.pagesizes import letter
    from reportlab.pdfgen.canvas import Canvas

    buffer = BytesIO()
    pdf = Canvas(buffer, pagesize=letter)
    pdf.drawString(50, 740, 'PROJECTS')
    pdf.drawString(50, 55, '• Built a reporting dashboard using PostgreSQL,')
    pdf.showPage()
    pdf.drawString(64, 740, 'including automated data checks and monthly reports.')
    pdf.drawString(50, 712, 'EDUCATION')
    pdf.drawString(50, 694, 'Example University')
    pdf.save()
    assert parse_document('resume.pdf', buffer.getvalue()).splitlines() == [
        'PROJECTS',
        '• Built a reporting dashboard using PostgreSQL, including automated data checks and monthly reports.',
        'EDUCATION', 'Example University',
    ]


def test_export_uses_plain_job_headline():
    from io import BytesIO

    import pymupdf
    from docx import Document

    draft = 'Casey Example\nTarget role: Reporting Analyst\n\nPROFESSIONAL SUMMARY\nBuilt SQL reports.'
    docx = Document(BytesIO(export_docx(draft)))
    assert [item.text for item in docx.paragraphs[:2]] == ['Casey Example', 'Reporting Analyst']
    assert docx.paragraphs[1].runs[0].bold
    with pymupdf.open(stream=export_pdf(draft), filetype='pdf') as pdf:
        text = pdf[0].get_text()
        assert 'Reporting Analyst' in text
        assert 'Target role:' not in text


def test_resume_exports_normalize_square_bullets_and_pdf_typography():
    from io import BytesIO

    import pymupdf
    from docx import Document

    draft = 'PROJECTS\nOMNICＸ AI\nOct 2024 − Nov 2024\n■ Built Cafe\u0301 reporting； tested APIs.\n□ Documented APIs.'
    docx = Document(BytesIO(export_docx(draft)))
    assert [item.style.name for item in docx.paragraphs[-2:]] == ['List Bullet', 'List Bullet']
    with pymupdf.open(stream=export_pdf(draft), filetype='pdf') as pdf:
        text = pdf[0].get_text()
        assert 'OMNICX AI' in text
        assert 'Oct 2024 – Nov 2024' in text
        assert 'Built Café reporting; tested APIs.' in text
        assert text.count('•') == 2
        assert 'ZapfDingbats' not in {font[3] for font in pdf[0].get_fonts()}
