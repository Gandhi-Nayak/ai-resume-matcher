from app.advanced import advanced_match, rewrite_suggestions
from app.security import hash_password, verify_password

def test_password_hash():
    hashed = hash_password('verylongpassword123')
    assert verify_password('verylongpassword123', hashed)
    assert not verify_password('incorrectpassword', hashed)

def test_advanced_evidence():
    result = advanced_match('Developed APIs in Python and FastAPI for internal tools.', 'Looking for Python, FastAPI, and Azure engineering skills.')
    assert 'azure' in result['missing_skills']
    assert any(x['resume_excerpt'] for x in result['requirement_evidence'] if x['requirement']=='python')

def test_rewrite_does_not_invent():
    original = 'Worked on Python APIs for internal reporting tools and monitoring.'
    result = rewrite_suggestions(original, 'Need Python and Azure experience in enterprise infrastructure.')
    assert 'azure' in result['missing_skills']
    assert all('Azure' not in x['suggested'] for x in result['suggestions'])


def test_proposed_projects_do_not_change_match_or_rewrite_evidence():
    confirmed = 'Worked on Python reporting for a customer support team.'
    education = 'EDUCATION\nCompleted Excel training for financial analysis.'
    plan = 'PROPOSED PORTFOLIO PROJECTS\nCloud automation\n• Planned objective: Build deployment tooling on Azure.'
    jd = 'Seeking practical Python, Excel and Azure experience for internal reporting.'
    original = f'{confirmed}\n\n{education}'
    with_plan = f'{confirmed}\n\n{plan}\n\n{education}'
    result = advanced_match(with_plan, jd)
    assert result == advanced_match(original, jd)
    assert 'azure' in result['missing_skills']

    rewrite = rewrite_suggestions(with_plan, jd)
    assert all('Azure' not in item['original'] for item in rewrite['suggestions'])
    assert rewrite['suggestions'][0]['line'] == 1


def test_match_distinguishes_demonstrated_listed_and_negated_skills():
    resume = 'Built reports with Python. No experience with Tableau.\nSQL, Excel'
    jd = 'Seeking Python, Tableau, SQL and Excel for recurring reports.'
    result = advanced_match(resume, jd)
    assert {item['requirement']: item['status'] for item in result['requirement_evidence']} == {
        'python': 'demonstrated', 'tableau': 'missing', 'sql': 'listed', 'excel': 'listed',
    }
    assert result['skill_coverage'] == 50
