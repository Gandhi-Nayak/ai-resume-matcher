"""Evidence-grounded matching and conservative resume rewrite suggestions.
Optional sentence-transformers are enabled by SEMANTIC_MODEL; no model downloads by default.
"""
import os, re
from functools import lru_cache
from .engine import analyze, extract_skills, skill_support, similarity, clean, resume_evidence_lines

@lru_cache(maxsize=1)
def _model():
    name = os.getenv('SEMANTIC_MODEL', '').strip()
    if not name:
        return None
    from sentence_transformers import SentenceTransformer
    return SentenceTransformer(name)

def semantic_score(a: str, b: str):
    model = _model()
    if model is None:
        return similarity(a, b), 'lexical cosine (offline fallback)'
    embeddings = model.encode([a[:12000], b[:12000]], normalize_embeddings=True)
    return max(0., min(1., float(embeddings[0] @ embeddings[1]))), 'sentence-transformer cosine'

def advanced_match(resume: str, jd: str):
    result = analyze(resume, jd)
    resume = '\n'.join(resume_evidence_lines(resume))
    semantic, method = semantic_score(resume, jd)
    coverage = result['skill_coverage']
    result['score'] = round((0.7 * coverage + 0.3 * semantic * 100) if coverage is not None else semantic * 100)
    result['text_similarity'] = round(semantic * 100)
    result['semantic_method'] = method
    result['methodology'] = ('70% recognized JD skill coverage (listed skills receive half credit) + 30% ' + method + '; '
       'when no JD skills are recognized, semantic relevance only. Heuristic, uncalibrated; not an ATS or hiring prediction.')
    matched = {row['skill']: row for row in result['matched_skills']}
    result['requirement_evidence'] = [
        {'requirement': skill, 'status': matched.get(skill, {}).get('status', 'missing'),
         'resume_excerpt': matched.get(skill, {}).get('evidence')}
        for skill in result['jd_skills']
    ]
    return result

def rewrite_suggestions(resume: str, jd: str):
    """Return reviewable line-level edits based solely on existing resume content.
    Never add invented metrics, technologies, or employers.
    """
    if len(clean(resume)) < 20 or len(clean(jd)) < 20:
        raise ValueError('Resume and job description must each contain at least 20 characters.')
    relevant = set(extract_skills(jd))
    items = []
    for line_no, line in enumerate(resume_evidence_lines(resume), start=1):
        original = line.strip()
        if len(original) < 18 or len(original) > 500:
            continue
        overlap = set(skill_support(original)) & relevant
        if not overlap:
            continue
        revised = re.sub(r'^(?:[-•*]\s*)?', '', original)
        revised = re.sub(r'^(?:responsible for|worked on|involved in)\s+', 'Contributed to ', revised, flags=re.I)
        revised = re.sub(r'\s+', ' ', revised).strip()
        if revised and revised[-1] not in '.!?':
            revised += '.'
        if revised != original:
            items.append({'line': line_no, 'original': original, 'suggested': revised,
                          'matched_requirements': sorted(overlap), 'approved': False,
                          'rationale': 'Improved formatting/clarity; candidate must verify accuracy.'})
    return {'suggestions': items[:40], 'missing_skills': advanced_match(resume, jd)['missing_skills'],
            'policy': 'Suggestions are not applied automatically. Review and approve each change; no new facts are introduced.'}
