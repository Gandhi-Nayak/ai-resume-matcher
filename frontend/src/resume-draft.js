import {instructionRelevance, readInstructions} from './resume-instructions.js';
import skillAliases from './resume-skills.json';

const displayNames = {
  aws: 'AWS', gcp: 'GCP', azure: 'Azure', sql: 'SQL', postgresql: 'PostgreSQL',
  mysql: 'MySQL', mongodb: 'MongoDB', javascript: 'JavaScript', typescript: 'TypeScript',
  'node.js': 'Node.js', 'power bi': 'Power BI', 'rest api': 'REST APIs', 'ci/cd': 'CI/CD',
  nlp: 'NLP', rbac: 'RBAC', iam: 'IAM', mfa: 'MFA', siem: 'SIEM', html: 'HTML',
  css: 'CSS', 'c++': 'C++', 'c#': 'C#', '.net': '.NET', github: 'GitHub',
  'github actions': 'GitHub Actions', pytorch: 'PyTorch', tensorflow: 'TensorFlow',
  fastapi: 'FastAPI', 'scikit-learn': 'scikit-learn', numpy: 'NumPy',
};
export const skillName = key => displayNames[key] ?? key[0].toUpperCase() + key.slice(1);
const skillPatterns = Object.entries(skillAliases).map(([key, aliases]) => [
  key,
  new RegExp(`(?<![\\w+#.])(?:${aliases.map(alias => alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\w+#])`, 'i'),
]);
const negativeClaim = /\b(?:no experience|no knowledge|never used|not familiar|not proficient|want to learn|planning to learn|haven.t used|have not used|unfamiliar)\b/i;
const unique = values => [...new Set(values)];
export const cleanLines = text => unique(text.split(/\r?\n/).map(line => line.replace(/^\s*(?:[-*•]|\d+\.)\s+/, '').trim()).filter(Boolean));
export const detectedSkills = text => skillPatterns.filter(([, pattern]) => pattern.test(text)).map(([key]) => key);

const headings = {
  profile: 'PROFESSIONAL SUMMARY', skills: 'SKILLS', experience: 'EXPERIENCE',
  projects: 'PROJECTS', education: 'EDUCATION & CERTIFICATIONS', additional: 'ADDITIONAL EXPERIENCE',
};
const sectionLabels = {
  experience: /^(?:work experience|experience|employment|work history)$/i,
  projects: /^(?:projects?|portfolio|academic projects?|personal projects?)$/i,
  education: /^(?:education|certifications?|training|qualifications)$/i,
  skills: /^(?:technical skills|core skills|skills|tools)$/i,
  additional: /^(?:additional details|additional experience|other experience)$/i,
};

export function organizeFacts({ facts, skills = '', projects = '', education = '' }) {
  const sections = { skills: cleanLines(skills), experience: [], projects: cleanLines(projects), education: cleanLines(education), additional: [] };
  let activeSection;
  for (const line of cleanLines(facts)) {
    if (negativeClaim.test(line)) continue;
    const [label, ...content] = line.split(':');
    const labeled = Object.keys(sectionLabels).find(key => sectionLabels[key].test(label.trim()));
    if (labeled) {
      activeSection = labeled;
      if (content.join(':').trim()) sections[labeled].push(content.join(':').trim());
      continue;
    }
    let inferred = 'experience';
    if (/\b(?:degree|bachelor|master|diploma|graduated|certified|certification|university|college)\b/i.test(line) && !/\b(?:built|created|developed|worked|led)\b/i.test(line)) inferred = 'education';
    if (/\b(?:project|prototype|capstone|portfolio)\b/i.test(line)) inferred = 'projects';
    if (/^(?:interests?|hobbies?)\s*:/i.test(line)) inferred = 'additional';
    sections[activeSection ?? inferred].push(line);
  }
  for (const key of Object.keys(sections)) {
    sections[key] = unique(sections[key].filter(line => !negativeClaim.test(line)));
  }
  return sections;
}

const rewrites = [
  [/^(?:was |were )?responsible for managing\b/i, 'Managed'],
  [/^(?:was |were )?responsible for maintaining\b/i, 'Maintained'],
  [/^(?:was |were )?responsible for developing\b/i, 'Developed'],
  [/^(?:was |were )?responsible for creating\b/i, 'Created'],
  [/^(?:in charge of|responsible for) tracking\b/i, 'Tracked'],
  [/^did (?:the )?testing (?:for|of)\b/i, 'Tested'],
  [/^did (?:the )?analysis (?:for|of|on)\b/i, 'Analyzed'],
  [/^(?:made|put together)\b/i, 'Created'],
  [/^used (.+?) (?:in order )?to (analyze|build|create|develop|design|track|test|manage|visualize)\b(.*?)[.!]?$/i, (_, tool, verb, rest) => `${({analyze: 'Analyzed', build: 'Built', create: 'Created', develop: 'Developed', design: 'Designed', track: 'Tracked', test: 'Tested', manage: 'Managed', visualize: 'Visualized'})[verb.toLowerCase()]}${rest} using ${tool}`],
];
function writeBullet(line) {
  let text = line.replace(/^(?:I|we)\s+/i, '').replace(/^helped (?:to )?/i, 'Helped ');
  for (const [pattern, replacement] of rewrites) {
    if (pattern.test(text)) {
      text = text.replace(pattern, replacement);
      break;
    }
  }
  text = text[0].toUpperCase() + text.slice(1);
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

function formatEvidence(key, lines, rank, limit) {
  const groups = [{ title: '', details: [] }];
  for (const line of lines) {
    const project = key === 'projects' && line.match(/^([^:]{2,90}):\s+(.+)$/);
    if (project) {
      groups.push({ title: project[1], details: [project[2]] });
    } else if (key === 'experience' && /\S\s+\|\s+\S/.test(line)) {
      groups.push({ title: line, details: [] });
    } else {
      groups.at(-1).details.push(line);
    }
  }
  return groups.flatMap(({ title, details }) => {
    const ordered = key === 'education' ? details : rank(details);
    return [title, ...(limit ? ordered.slice(0, limit) : ordered).map(line => `• ${writeBullet(line.replace(/^\s+/, ''))}`)].filter(Boolean);
  }).join('\n');
}

export function buildResume(input, sections, relevance) {
  const { role, jd, layout, name, contact } = input;
  const instructions = readInstructions(input.prompt);
  const requirements = detectedSkills(`${role}\n${jd}`);
  const confirmed = unique(detectedSkills(Object.values(sections).flat().join('\n')));
  const matched = requirements.filter(key => confirmed.includes(key));
  const missing = requirements.filter(key => !confirmed.includes(key));
  const explicit = sections.skills.flatMap(line => line.split(/[,;|]/).map(value => value.trim()).filter(Boolean));
  const skills = unique([
    ...matched.map(skillName),
    ...confirmed.filter(key => !matched.includes(key)).map(skillName),
    ...explicit.filter(value => !detectedSkills(value).some(key => skillAliases[key].some(alias => alias.toLowerCase() === value.toLowerCase()))),
  ]);
  const score = line => (relevance.get(line) ?? 0) + 1.25 * instructionRelevance(line, instructions.focus);
  const rank = lines => [...lines].sort((a, b) => score(b) - score(a));
  const relevantExperience = Math.max(...sections.experience.map(line => relevance.get(line) ?? 0), 0);
  const relevantProject = Math.max(...sections.projects.map(line => relevance.get(line) ?? 0), 0);
  const evidenceOrder = relevantProject > relevantExperience ? ['projects', 'experience'] : ['experience', 'projects'];
  const summarySkills = (matched.length ? matched : confirmed).slice(0, 4).map(skillName);
  const evidence = rank([...sections.experience.filter(line => !/\s\|\s/.test(line)), ...sections.projects])[0];
  const summary = [
    `Candidate for ${role} roles${summarySkills.length ? ` with skills in ${summarySkills.join(', ')}` : ''}.`,
    evidence ? writeBullet(evidence.replace(/^[^:]{2,90}:\s+(?=I\s|we\s|built\b|used\b|developed\b|created\b)/i, '')) : '',
  ].filter(Boolean).join(' ');
  const header = [name, `Target role: ${role}`, contact].filter(Boolean).join('\n');
  const resume = [header, !instructions.noSummary && `${headings.profile}\n${summary}`].filter(Boolean);
  if (skills.length) resume.push(`${headings.skills}\n${categorizeSkills(skills).join('\n')}`);
  const order = [...new Set([instructions.first, ...evidenceOrder, 'education', 'additional'].filter(Boolean))];
  for (const key of order) {
    const content = formatEvidence(key, sections[key], rank, instructions.limit ?? (layout === 'short' ? 4 : null));
    if (content) resume.push(`${headings[key]}\n${content}`);
  }
  return {
    draft: resume.join('\n\n'),
    missingSkills: missing.map(skillName),
  };
}

const equivalentSkillLabels = {
  'languages': 'programming', 'programming languages': 'programming',
  'data': 'data & analytics', 'analytics': 'data & analytics', 'databases': 'data & analytics',
  'cloud': 'cloud & devops', 'devops': 'cloud & devops',
};
const canonicalCategory = label => equivalentSkillLabels[label.toLowerCase()] ?? label.toLowerCase();
const skillCategories = [
  ['Programming', /^(?:python|java|javascript|typescript|c\+\+|c#|ruby|rust|go|kotlin|html|css)$/i],
  ['Data & analytics', /sql|database|mongo|oracle|excel|tableau|power bi|pandas|numpy|analytics|data analysis/i],
  ['Frameworks & testing', /react|angular|vue|fastapi|django|flask|spring|node\.js|\.net|api|testing|pytest/i],
  ['Cloud & DevOps', /aws|azure|gcp|docker|kubernetes|terraform|ci\/cd|github|git|linux|devops/i],
  ['AI & machine learning', /machine learning|nlp|pytorch|tensorflow|scikit-learn|llm|generative ai/i],
];

function categorizeSkills(lines, additions = []) {
  const groups = new Map();
  const seen = new Set();
  for (const line of [...lines, ...additions]) {
    const content = line.replace(bulletPrefix, '').trim();
    const labeled = content.match(/^([^:]{1,50}):\s*(.+)$/);
    for (const value of (labeled?.[2] ?? content).split(/\s*[,;•▪●◦‣|]\s*/)) {
      const skill = value.replace(bulletPrefix, '').trim();
      if (!skill) continue;
      const key = Object.entries(skillAliases).find(([, aliases]) => aliases.some(alias => alias.toLowerCase() === skill.toLowerCase()))?.[0] ?? skill.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const category = labeled?.[1] ?? skillCategories.find(([, pattern]) => pattern.test(skill))?.[0] ?? 'Other skills';
      const label = [...groups.keys()].find(item=>canonicalCategory(item)===canonicalCategory(category)) ?? category;
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(skill);
    }
  }
  return [...groups].map(([category, skills]) => `${category}: ${skills.join(', ')}`);
}

export function addConfirmedSkill(draft, skill) {
  const sections = readResume(draft);
  const current = sections.get('SKILLS') ?? [];
  const before = categorizeSkills(current);
  const after = categorizeSkills(current, [skill]);
  if (before.join('\n') === after.join('\n')) return draft;
  if (sections.has('SKILLS')) {
    sections.set('SKILLS', after);
    return templateTextFromSections(sections);
  }
  const ordered = [...sections];
  const summary = ordered.findIndex(([key])=>key==='PROFESSIONAL SUMMARY');
  ordered.splice(summary >= 0 ? summary + 1 : 1, 0, ['SKILLS', after]);
  return templateTextFromSections(ordered);
}

const jobWords = /\b(?:engineer|developer|designer|analyst|manager|specialist|intern|consultant|associate|architect|scientist|coordinator|lead|administrator|accountant|officer|recruiter|director|writer|researcher|nurse|teacher|representative|executive|assistant|tester|technician)\b/i;
const titleLine = /^(?:target (?:role|title|job title)|role|job title|position|resume headline|resume title|headline)\s*:\s*/i;
const isJobTitle = line => line.length <= 105 && line.split(/\s+/).length <= 12 &&
  jobWords.test(line) && !/[.!?]$|@|https?:|\b(?:looking|seeking|responsibilities|required|experience with|we are|you will|must|should|about|hiring)\b/i.test(line);

export function inferTargetTitle(jd) {
  const lines = cleanLines(jd);
  const tagged = lines.find(line=>titleLine.test(line));
  if (tagged) return tagged.replace(titleLine, '').split(/\s+\|\s+/)[0].trim().slice(0, 120);
  const first = lines[0]?.split(/\s+\|\s+/)[0] ?? '';
  if (isJobTitle(first)) return first;
  for (const line of lines.slice(0, 6)) {
    const phrase = line.match(/\b(?:hiring|seeking|looking for)\s+(?:(?:a|an|our next)\s+)?(.+?)(?=\s+(?:who|with|to|for)\b|[.;,]|$)/i)?.[1]?.trim();
    if (phrase && isJobTitle(phrase)) return phrase;
  }
  return '';
}

function applyTargetTitle(groups, title) {
  if (!title?.trim()) return;
  const header = [...(groups.get('header') ?? [])];
  while (header.at(-1) === '') header.pop();
  const marked = header.findIndex(line=>titleLine.test(line));
  const old = marked >= 0 ? marked : header.findIndex((line,index)=>index===1 && isJobTitle(line));
  const headline = `Target role: ${title.trim().replace(/\s+/g,' ').slice(0,120)}`;
  if (old >= 0) header[old] = headline;
  else header.splice(header.length ? 1 : 0, 0, headline);
  groups.set('header', header);
}

export function retitleResume(draft, title) {
  if (!draft.trim() || !title?.trim()) return draft;
  const lines = draft.split('\n');
  const isSection = line => Object.values(resumeHeadings).some(pattern=>pattern.test(line.trim().split(':', 1)[0]));
  const boundary = lines.findIndex(isSection);
  const header = lines.slice(0, boundary < 0 ? lines.length : boundary);
  const first = header.findIndex(line=>line.trim());
  const marked = header.findIndex(line=>titleLine.test(line.trim()));
  const oldTitle = first >= 0 && isJobTitle(header[first + 1]?.trim() ?? '') ? first + 1 : -1;
  const index = marked >= 0 ? marked : oldTitle;
  const headline = `Target role: ${title.trim().replace(/\s+/g, ' ').slice(0, 120)}`;
  if (index >= 0) lines[index] = headline;
  else lines.splice(first >= 0 ? first + 1 : 0, 0, headline);
  return lines.join('\n');
}

const proposedProjectsHeading = 'PROPOSED PORTFOLIO PROJECTS';
const resumeHeadings = {
  'PROFESSIONAL SUMMARY': /^(?:professional summary|summary|profile|objective|career objective|about me)$/i,
  SKILLS: /^(?:technical skills|core skills|skills|tools|competencies|core competencies)$/i,
  EXPERIENCE: /^(?:professional experience|work experience|experience|employment|work history|internships)$/i,
  PROJECTS: /^(?:selected projects|projects?|portfolio|academic projects?|personal projects?)$/i,
  [proposedProjectsHeading]: /^proposed portfolio projects$/i,
  EDUCATION: /^(?:education|academic background|qualifications)$/i,
  CERTIFICATIONS: /^(?:certifications?|licenses|training)$/i,
  'ACHIEVEMENTS & CERTIFICATIONS': /^(?:achievements|awards)\s*(?:&|and)\s*certifications$/i,
  'ADDITIONAL EXPERIENCE': /^(?:additional experience|volunteer experience|volunteering)$/i,
  'EDUCATION & CERTIFICATIONS': /^education (?:&|and) certifications$/i,
  'ADDITIONAL INFORMATION': /^(?:additional information|additional details|interests)$/i,
  LANGUAGES: /^languages$/i,
  AWARDS: /^(?:honors|awards|achievements|honors and awards)$/i,
  PUBLICATIONS: /^publications$/i,
};
const glyphBulletPrefix = /^(?:[•▪●◦‣\uF0B7]\s*|[■□](?:\s+|$))/;
const bulletPrefix = /^\s*(?:[•▪●◦‣\uF0B7]\s*|(?:[■□*-]|–|\d+[.)])\s+)/;
const detachedBullet = /^[•▪●◦‣\uF0B7■□*-]$/;
const programmingTools = /\b(?:python|javascript|typescript|java|kotlin|ruby|rust|sql)\b|c\+\+/i;
const uncertainSkill = /\b(?:no|not|never|without|lack|learning|interested in|exposure to|beginner|familiar with|limited|aspiring|required|preferred|want to|plan to)\b/i;
export function candidateSkills(text) {
  const sections = readResume(text);
  sections.delete(proposedProjectsHeading);
  return detectedSkills(cleanLines([...sections.values()].flat().join('\n')).filter(line => !uncertainSkill.test(line)).join('\n'));
}
const skillEvidenceAction = /\b(?:used|using|built|created|developed|designed|implemented|packaged|containerized|shipped|managed|maintained|deployed|automated|analyzed|tested|configured|administered|worked|wrote|delivered|applied|programmed|trained|queried|integrated|migrated|debugged|proficient|certified)\b/i;

function readResume(text) {
  const groups = new Map();
  let current = 'header';
  const lines = groups.get(current) ?? [];
  groups.set(current, lines);
  const source = text.split(/\r?\n/);
  let pendingBullet = false;
  for (const [index, raw] of source.entries()) {
    let line = raw.trim();
    if (detachedBullet.test(line)) {
      pendingBullet = true;
      continue;
    }
    if (!line) {
      if (groups.get(current).at(-1)) groups.get(current).push('');
      continue;
    }
    const colon = bulletPrefix.test(line) ? -1 : line.indexOf(':');
    const label = (colon < 0 ? line : line.slice(0, colon)).trim();
    let heading = Object.keys(resumeHeadings).find(key => resumeHeadings[key].test(label));
    if (heading === 'LANGUAGES' && programmingTools.test(colon >= 0 ? line.slice(colon + 1) : source.slice(index + 1).find(item => item.trim()) ?? '')) {
      heading = current === 'SKILLS' && colon >= 0 ? undefined : 'SKILLS';
    }
    if (heading) {
      pendingBullet = false;
      current = heading;
      if (!groups.has(current)) groups.set(current, []);
      const content = colon < 0 ? '' : line.slice(colon + 1).trim();
      if (content) groups.get(current).push(content);
    } else {
      if (pendingBullet && !bulletPrefix.test(line)) line = `• ${line}`;
      pendingBullet = false;
      groups.get(current).push(line);
    }
  }
  if (groups.size === 1 && lines.filter(Boolean).length > 1) {
    const firstDetail = lines.findIndex((line, index) => index > 0 && (bulletPrefix.test(line) || /^(?:I |we |built |created |developed |managed |worked |used )/i.test(line)));
    const split = firstDetail > 0 ? firstDetail : lines[1]?.match(/@|https?:|\+?\d[\d ()-]{7,}/) ? 2 : 1;
    groups.set('EXPERIENCE', lines.splice(split));
  }
  return groups;
}

function tailorBullets(lines, required, section) {
  const score = line => detectedSkills(line).filter(skill => required.includes(skill)).length;
  const result = [];
  const isBullet = line => bulletPrefix.test(line) ||
    (['EXPERIENCE', 'PROJECTS', 'ADDITIONAL EXPERIENCE'].includes(section) &&
      /^(?:I |we |built |created |developed |designed |managed |maintained |worked |used |analyzed |implemented |led |tested )/i.test(line));
  let start = 0;
  while (start < lines.length) {
    if (!isBullet(lines[start])) {
      result.push(lines[start]);
      start++;
      continue;
    }
    let end = start + 1;
    while (end < lines.length && isBullet(lines[end])) end++;
    const bullets = lines.slice(start, end).map(line => line.replace(bulletPrefix, ''));
    bullets.sort((a, b) => score(b) - score(a));
    result.push(...bullets.map(line => `• ${writeBullet(line)}`));
    start = end;
  }
  return result.join('\n').trim();
}

const summaryStop = new Set('and the for with from this that you will must our your into role looking seeking job title position experience years skills required preferred responsibilities work team using use build built used strong and or in to is of a an on are by as be'.split(' '));
const summaryWords = text => new Set((text.toLowerCase().match(/[a-z][a-z0-9+#-]{2,}/g) ?? []).filter(word=>!summaryStop.has(word)));

function summaryFromEvidence(sections, jd, originalSummary = []) {
  const target = summaryWords(jd);
  if (jd.trim().length < 20 || !target.size) return '';
  const required = detectedSkills(jd);
  const bullets = ['EXPERIENCE','PROJECTS','ADDITIONAL EXPERIENCE'].flatMap(key=>sections.get(key) ?? [])
    .map(line=>line.replace(bulletPrefix,'').trim()).filter(line=>skillEvidenceAction.test(line));
  const candidates = unique([...originalSummary, ...(sections.get('PROFESSIONAL SUMMARY') ?? []), ...bullets]
    .flatMap(line=>line.trim().split(/(?<=[.!?])\s+(?=[A-Z])/))
    .map(line=>line.replace(bulletPrefix,'').trim())
    .filter(line=>line.length >= 24 && line.length <= 475 && !uncertainSkill.test(line)));
  const ranked = candidates.map(line=>{
    const keywords = [...summaryWords(line)].filter(word=>target.has(word)).length;
    const skills = detectedSkills(line).filter(skill=>required.includes(skill)).length;
    return {line, score: keywords + skills * 3};
  }).filter(item=>item.score > 0).sort((a,b)=>b.score-a.score);
  const selected = [];
  for (const {line} of ranked) {
    const rewritten = writeBullet(line);
    if (!selected.some(other=>other.toLowerCase()===rewritten.toLowerCase())) selected.push(rewritten);
    if (selected.length === 2) break;
  }
  return selected.join(' ');
}

export function tailorResumeIntroduction(draft, jd, title = inferTargetTitle(jd), originalResume = draft) {
  const titled = retitleResume(draft, title);
  if (!titled.trim() || !jd.trim()) return titled;
  const originalSummary = readResume(originalResume).get('PROFESSIONAL SUMMARY') ?? [];
  const summary = summaryFromEvidence(readResume(titled), jd, originalSummary);
  if (!summary) return titled;
  const lines = titled.split('\n');
  const sectionKey = line => {
    const label = line.trim().split(':',1)[0];
    return Object.keys(resumeHeadings).find(key=>resumeHeadings[key].test(label));
  };
  const index = lines.findIndex(line=>sectionKey(line)==='PROFESSIONAL SUMMARY');
  if (index >= 0) {
    const next = lines.findIndex((line, offset)=>offset>index && sectionKey(line));
    lines.splice(index, (next < 0 ? lines.length : next) - index, 'PROFESSIONAL SUMMARY', summary, ...(next < 0 ? [] : ['']));
  } else {
    const next = lines.findIndex(line=>sectionKey(line));
    lines.splice(next < 0 ? lines.length : next, 0, ...(next < 0 ? [''] : []), 'PROFESSIONAL SUMMARY', summary, ...(next < 0 ? [] : ['']));
  }
  return lines.join('\n');
}

export function tailorExistingResume(resume, jd, targetTitle = inferTargetTitle(jd)) {
  const groups = readResume(resume);
  applyTargetTitle(groups, targetTitle);
  const summary = summaryFromEvidence(groups, jd);
  if (summary) groups.set('PROFESSIONAL SUMMARY', [summary]);
  const required = detectedSkills(jd);
  const existing = groups.get('SKILLS') ?? [];
  const alreadyListed = detectedSkills(existing.filter(line => !uncertainSkill.test(line)).join('\n'));
  const projectLines = groups.get('PROJECTS') ?? [];
  const projectEvidence = [];
  const structuredProjects = [];
  let project = '';
  for (const line of projectLines) {
    if (!line.trim()) {
      structuredProjects.push(line);
      continue;
    }
    const text = line.replace(bulletPrefix, '').trim();
    const labeled = !bulletPrefix.test(line) && text.match(/^([^:]{2,90}):\s+(.+)$/);
    if (labeled && skillEvidenceAction.test(labeled[2]) && !uncertainSkill.test(labeled[2])) {
      project = labeled[1];
      const evidence = writeBullet(labeled[2]);
      projectEvidence.push({project,evidence});
      structuredProjects.push(project,`• ${evidence}`);
      continue;
    } else if (!uncertainSkill.test(text) && skillEvidenceAction.test(text)) {
      projectEvidence.push({project, evidence:writeBullet(text)});
    } else if (!bulletPrefix.test(line) && !labeled && !uncertainSkill.test(text)) {
      project = text;
    }
    structuredProjects.push(line);
  }
  if (structuredProjects.length) groups.set('PROJECTS',structuredProjects);
  const supportedInProjects = required.flatMap(key=>{
    const proof = projectEvidence.find(item=>detectedSkills(item.evidence).includes(key));
    return proof ? [{skill:skillName(key),...proof}] : [];
  });
  const evidence = [...groups.entries()].filter(([key]) => !['header', 'SKILLS', 'PROFESSIONAL SUMMARY', 'LANGUAGES', proposedProjectsHeading].includes(key))
    .flatMap(([, lines]) => lines.map(line => line.replace(bulletPrefix, '')))
    .filter(line => !uncertainSkill.test(line) && skillEvidenceAction.test(line));
  const additions = required.filter(key => !alreadyListed.includes(key)).map(key => {
    const skill = skillName(key);
    const proof = supportedInProjects.find(item=>item.skill===skill);
    return proof ?? {skill, evidence:evidence.find(text=>detectedSkills(text).includes(key))};
  });
  const addedSkills = additions.filter(entry => entry.evidence);
  const missingSkills = additions.filter(entry => !entry.evidence).map(entry => entry.skill);
  if (existing.length || addedSkills.length) groups.set('SKILLS', categorizeSkills(existing, addedSkills.map(entry => entry.skill)));
  const order = ['header', 'PROFESSIONAL SUMMARY', 'SKILLS', ...[...groups.keys()].filter(key => !['header', 'PROFESSIONAL SUMMARY', 'SKILLS'].includes(key))];
  const draft = order.flatMap(key => {
    const lines = groups.get(key) ?? [];
    const content = key === proposedProjectsHeading ? lines.join('\n').trim() : tailorBullets(lines, required, key);
    if (!content) return [];
    return [key === 'header' ? content : `${key}\n${content}`];
  }).join('\n\n');
  return { draft, addedSkills, missingSkills, supportedInProjects };
}

function templateTextFromSections(sections) {
  return [...sections].flatMap(([heading, lines]) => {
    const content = (heading === 'SKILLS' ? categorizeSkills(lines) : lines.map(line => line.replace(bulletPrefix, '• '))).join('\n').trim();
    if (!content) return [];
    return [heading === 'header' ? content : `${heading}\n${content}`];
  }).join('\n\n');
}

export function resumeTemplateText(text, template = 'classic') {
  const sections = readResume(text);
  if (template !== 'early-career') return templateTextFromSections(sections);
  const order = ['header', 'PROFESSIONAL SUMMARY', 'EDUCATION', 'EDUCATION & CERTIFICATIONS', 'SKILLS'];
  const prioritized = order.filter(section => sections.has(section)).map(section => [section, sections.get(section)]);
  return templateTextFromSections([...prioritized, ...[...sections].filter(([section]) => !order.includes(section))]);
}

export function resumeTemplateRows(text) {
  const lines = text.trim().split(/\r?\n/);
  let inHeader = lines.some(line => Object.hasOwn(resumeHeadings, line.trim())) || lines.slice(0,4).some(line=>titleLine.test(line.trim()));
  return lines.map((raw, index) => {
    const line = raw.trim();
    if (Object.hasOwn(resumeHeadings, line)) {
      inHeader = false;
      return { kind: 'section', line };
    }
    if (!line) return { kind: 'space', line };
    const display = line.replace(glyphBulletPrefix, '').replace(/[■□\uFFFD]/g, '?');
    if (glyphBulletPrefix.test(line)) return { kind: display ? 'bullet' : 'space', line: display };
    if (inHeader && titleLine.test(display)) return {kind:'headline', line:display.replace(titleLine,'')};
    return { kind: inHeader ? (index === 0 ? 'title' : 'contact') : 'body', line: display };
  });
}


export function appendCompletedProject(draft, title, facts, month) {
  const sections = readResume(draft);
  const details = cleanLines(facts);
  const heading = month ? `${title} | ${month}` : title;
  const projects = sections.get('PROJECTS') ?? [];
  const lines = [...projects];
  if (lines.at(-1)) lines.push('');
  lines.push(heading, ...details.map(line => `• ${writeBullet(line)}`));
  if (sections.has('PROJECTS')) {
    sections.set('PROJECTS', lines);
    return templateTextFromSections(sections);
  }
  const ordered = [...sections];
  const education = ordered.findIndex(([label]) => label === 'EDUCATION' || label === 'EDUCATION & CERTIFICATIONS');
  ordered.splice(education < 0 ? ordered.length : education, 0, ['PROJECTS', lines]);
  return templateTextFromSections(ordered);
}


export function hasPlannedProject(draft, title) {
  return (readResume(draft).get(proposedProjectsHeading) ?? []).includes(title);
}

export function appendPlannedProject(draft, idea) {
  const sections = readResume(draft);
  const current = sections.get(proposedProjectsHeading) ?? [];
  if (current.includes(idea.title)) return draft;
  const existing = current.join('\n').trimEnd();
  const lines = existing ? existing.split('\n') : [];
  if (lines.length) lines.push('');
  lines.push(idea.title, `• Planned objective: ${idea.core}`, `• Planned scope (${idea.weeks} ${idea.weeks === 1 ? 'week' : 'weeks'}): ${idea.scope}`, `• Planned deliverables: ${idea.output}`);
  if (idea.known.length) lines.push(`• Planned tools: ${idea.known.join(', ')}.`);
  sections.set(proposedProjectsHeading, lines);
  return templateTextFromSections(sections);
}


export function carryPlannedProjects(previous, draft) {
  const plans = readResume(previous).get(proposedProjectsHeading);
  if (!plans?.some(Boolean)) return draft;
  const sections = readResume(draft);
  sections.set(proposedProjectsHeading, plans);
  return templateTextFromSections(sections);
}

const chatSections = {
  project: 'PROJECTS', projects: 'PROJECTS', experience: 'EXPERIENCE',
  education: 'EDUCATION', skills: 'SKILLS', summary: 'PROFESSIONAL SUMMARY',
  certifications: 'CERTIFICATIONS',
};

export function resumeChatEvidence(draft) {
  return [...readResume(draft)]
    .filter(([key]) => key !== proposedProjectsHeading)
    .flatMap(([, lines]) => lines.filter(line => bulletPrefix.test(line)));
}

export function reviseResumeFromPrompt({draft, jd, prompt}, relevance = new Map()) {
  const instructions = readInstructions(prompt);
  const changes = [];
  const source = draft.trim();
  if (!source) return {message: 'Load or create a draft in the optimizer first.'};

  const titleRequest = prompt.match(/\b(?:change|update|set|make|rename)\s+(?:(?:my|the)\s+)?(?:resume\s+)?(?:title|headline|target role)\s+(?:to|as)\s+(.+)$/i);
  if (titleRequest) {
    const title = titleRequest[1].trim().replace(/^["“]|[.!?"”]+$/g, '');
    if (!title) return {message:'Tell me the target job title you want to use.'};
    return {draft:retitleResume(draft, title), message:'Updated the resume headline. Your previous job titles are unchanged.'};
  }

  const skillsRequest = prompt.match(/^\s*(?:please\s+)?(?:add|include)\s+(.+?)\s+(?:to|in)\s+(?:my|the)\s+(?:technical\s+)?skills(?:\s+section)?[.!]?\s*$/i);
  if (skillsRequest) {
    const skills = detectedSkills(skillsRequest[1]).map(skillName);
    if (!skills.length) return {message:'I could not identify the skill names. You can type the exact names in the Skills section of the editor.'};
    const updated = skills.reduce(addConfirmedSkill, draft);
    if (updated === draft) return {message:'Those skills are already listed.'};
    return {draft:updated, message:'Placed the requested skills in their categories. Apply this only if you can demonstrate them.'};
  }

  const literal = prompt.match(/^\s*(?:replace|change)\s+["“]([^"”]+)["”]\s+(?:with|to)\s+["“]([^"”]+)["”]\s*[.!]?\s*$/i);
  if (literal) {
    const [, original, replacement] = literal;
    const offset = draft.indexOf(original);
    if (offset < 0) return {message: 'That exact wording is not in this draft. Copy the phrase from the editor and try again.'};
    if (draft.indexOf(original, offset + original.length) >= 0) {
      return {message: 'That wording occurs more than once. Quote a longer passage so I can identify one place to edit.'};
    }
    if (original === replacement) return {message: 'Both quoted phrases are the same.'};
    return {draft: draft.slice(0, offset) + replacement + draft.slice(offset + original.length), message: 'Replaced the quoted wording with the text you supplied. Review it before applying.'};
  }

  const tailor = /\b(?:tailor|align|optimi[sz]e)\b[\s\S]*\b(?:jd|job description|job posting)\b/i.test(prompt);
  if (tailor && !jd.trim()) return {message: 'Add a job description above the editor, then ask me to tailor the draft to it.'};
  const initial = tailor ? tailorExistingResume(draft, jd).draft : draft;
  if (tailor && initial !== draft) changes.push('Tailored headings and supported skills to the job description');
  let sections = readResume(initial);
  const move = prompt.match(/\b(?:put|move|place|bring)\s+(?:the\s+)?(skills|education|projects?|experience|summary|certifications)\s+(?:first|at the top|up)\b/i);
  const first = chatSections[move?.[1].toLowerCase()] || chatSections[instructions.first];
  const firstKey = first === 'EDUCATION' && !sections.has(first) && sections.has('EDUCATION & CERTIFICATIONS')
    ? 'EDUCATION & CERTIFICATIONS' : first;
  if (firstKey && sections.get(firstKey)?.some(Boolean)) {
    const keys = [...sections.keys()].filter(key => key !== 'header');
    if (keys[0] !== firstKey) {
      sections = new Map([['header', sections.get('header')], [firstKey, sections.get(firstKey)],
        ...[...sections].filter(([key]) => key !== 'header' && key !== firstKey)]);
      changes.push(`Moved ${firstKey.toLowerCase()} to the top of the resume body`);
    }
  }
  if (instructions.noSummary && sections.get('PROFESSIONAL SUMMARY')?.some(Boolean)) {
    sections.delete('PROFESSIONAL SUMMARY');
    changes.push('Removed the professional summary');
  }
  const directLimit = /\b(?:shorten|trim|make (?:it|this draft) (?:shorter|more concise))\b/i.test(prompt);
  const limit = instructions.limit ?? (directLimit ? 3 : null);
  const requestedArea = prompt.match(/\b(?:shorten|trim|rewrite|polish)\s+(?:my\s+|the\s+)?(projects?|experience)\b/i);
  const area = chatSections[requestedArea?.[1].toLowerCase()];
  const polish = /\b(?:rewrite|polish|action verbs|action bullets|more professional)\b/i.test(prompt);
  const focus = instructions.focus;
  const edited = new Set();
  const score = line => (relevance.get(line) ?? 0) + 1.25 * instructionRelevance(line, focus);

  for (const key of ['EXPERIENCE', 'PROJECTS', 'ADDITIONAL EXPERIENCE']) {
    const lines = sections.get(key);
    if (!lines || (area && area !== key) || (!limit && !polish && !focus)) continue;
    const revised = [];
    for (let start = 0; start < lines.length;) {
      if (!bulletPrefix.test(lines[start])) {
        revised.push(lines[start++]);
        continue;
      }
      let end = start + 1;
      while (end < lines.length && bulletPrefix.test(lines[end])) end++;
      let group = lines.slice(start, end);
      if (focus) group.sort((a, b) => score(b) - score(a));
      if (limit) group = group.slice(0, limit);
      if (polish) group = group.map(line => {
        const text = line.replace(bulletPrefix, '').trim();
        return text ? `• ${writeBullet(text)}` : line;
      });
      revised.push(...group);
      start = end;
    }
    if (revised.join('\n') !== lines.join('\n')) {
      sections.set(key, revised);
      edited.add(key.toLowerCase());
    }
  }

  if (edited.size) changes.push(`Updated the bullets in ${[...edited].join(' and ')}`);
  if (!changes.length) return {message: 'I did not find an applicable edit. Tell me what you want changed, such as your headline, bullet wording, or section order. For an exact edit, ask me to replace one quoted phrase with another.'};
  return {draft: templateTextFromSections(sections), message: changes.join('. ') + '.'};
}

export function completedProjectHeadings(draft) {
  return (readResume(draft).get('PROJECTS') ?? []).flatMap((line,index)=>
    line.trim() && !bulletPrefix.test(line) && !skillEvidenceAction.test(line.split(':',1)[0])
      ? [{index,title:line}] : []);
}

export function addProjectSkill(draft, {skill, project, newTitle, contribution}) {
  const cleaned = contribution.trim().replace(bulletPrefix,'').trim();
  const name = skill.trim();
  if (!cleaned || !name) return draft;

  const aliases = detectedSkills(name);
  const mentionsSkill = aliases.length
    ? detectedSkills(cleaned).some(key=>aliases.includes(key))
    : cleaned.toLowerCase().includes(name.toLowerCase());
  const detail = mentionsSkill ? cleaned : `${cleaned.replace(/[.!?]+$/,'')} using ${name}`;
  const updated = addConfirmedSkill(draft,name);
  if (project === 'new') {
    return newTitle.trim() ? appendCompletedProject(updated,newTitle.trim(),detail,'') : draft;
  }

  const sections = readResume(updated);
  const lines = sections.get('PROJECTS');
  const headings = completedProjectHeadings(updated);
  const index = headings.findIndex(heading=>String(heading.index)===project);
  if (!lines || index < 0) return draft;
  let end = headings[index+1]?.index ?? lines.length;
  while (end > headings[index].index + 1 && !lines[end-1].trim()) end--;
  const bullet = `• ${writeBullet(detail)}`;
  if (!lines.slice(headings[index].index + 1,end).includes(bullet)) lines.splice(end,0,bullet);
  return templateTextFromSections(sections);
}
