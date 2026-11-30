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
