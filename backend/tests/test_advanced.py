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
