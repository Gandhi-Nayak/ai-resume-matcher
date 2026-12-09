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
  const header = [name, contact].filter(Boolean).join('\n');
  const resume = [header, !instructions.noSummary && `${headings.profile}\n${summary}`].filter(Boolean);
  if (skills.length) resume.push(`${headings.skills}\n${skills.join(' • ')}`);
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

export function addConfirmedSkill(draft, skill) {
  const sections = draft.split(/\n\n+/);
  const index = sections.findIndex(section => section.startsWith(`${headings.skills}\n`));
  if (index < 0) {
    const summary = sections.findIndex(section => section.startsWith(`${headings.profile}\n`));
    sections.splice(summary + 1, 0, `${headings.skills}\n${skill}`);
  } else {
    const existing = sections[index].split('\n').slice(1).join('\n').split(/\s*[\n•,;|]\s*/);
    if (!existing.some(item => item.trim().toLowerCase() === skill.toLowerCase())) {
      sections[index] += ` • ${skill}`;
    }
  }
  return sections.join('\n\n');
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
const bulletPrefix = /^\s*(?:[•▪●◦‣\uF0B7]\s*|(?:[-*–]|\d+[.)])\s+)/;
const detachedBullet = /^[•▪●◦‣\uF0B7*-]$/;
const programmingTools = /\b(?:python|javascript|typescript|java|kotlin|ruby|rust|sql)\b|c\+\+/i;
const uncertainSkill = /\b(?:no|not|never|without|lack|learning|interested in|exposure to|beginner|familiar with|limited|aspiring|required|preferred|want to|plan to)\b/i;
export function candidateSkills(text) {
  const sections = readResume(text);
  sections.delete(proposedProjectsHeading);
  return detectedSkills(cleanLines([...sections.values()].flat().join('\n')).filter(line => !uncertainSkill.test(line)).join('\n'));
}
const skillEvidenceAction = /\b(?:used|using|built|created|developed|designed|implemented|managed|maintained|deployed|automated|analyzed|tested|configured|administered|worked|wrote|delivered|applied|programmed|trained|queried|integrated|migrated|debugged|proficient|certified)\b/i;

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
      heading = 'SKILLS';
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

export function tailorExistingResume(resume, jd) {
  const groups = readResume(resume);
  const required = detectedSkills(jd);
  const existing = groups.get('SKILLS') ?? [];
  const alreadyListed = detectedSkills(existing.filter(line => !uncertainSkill.test(line)).join('\n'));
  const evidence = [...groups.entries()].filter(([key]) => !['header', 'SKILLS', 'PROFESSIONAL SUMMARY', 'LANGUAGES', proposedProjectsHeading].includes(key))
    .flatMap(([, lines]) => lines.map(line => line.replace(bulletPrefix, '')))
    .filter(line => !uncertainSkill.test(line) && skillEvidenceAction.test(line));
  const additions = required.filter(key => !alreadyListed.includes(key)).map(key => {
    const line = evidence.find(text => detectedSkills(text).includes(key));
    return { skill: skillName(key), evidence: line };
  });
  const addedSkills = additions.filter(entry => entry.evidence);
  const missingSkills = additions.filter(entry => !entry.evidence).map(entry => entry.skill);
  if (addedSkills.length) groups.set('SKILLS', [...existing.join('\n').trim().split('\n').filter(Boolean), addedSkills.map(entry => entry.skill).join(' • ')]);
  const order = ['header', 'PROFESSIONAL SUMMARY', 'SKILLS', ...[...groups.keys()].filter(key => !['header', 'PROFESSIONAL SUMMARY', 'SKILLS'].includes(key))];
  const draft = order.flatMap(key => {
    const lines = groups.get(key) ?? [];
    const content = key === proposedProjectsHeading ? lines.join('\n').trim() : tailorBullets(lines, required, key);
    if (!content) return [];
    return [key === 'header' ? content : `${key}\n${content}`];
  }).join('\n\n');
  return { draft, addedSkills, missingSkills };
}

function templateTextFromSections(sections) {
  return [...sections].flatMap(([heading, lines]) => {
    const content = lines.map(line => line.replace(bulletPrefix, '• ')).join('\n').trim();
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
  let inHeader = lines.some(line => Object.hasOwn(resumeHeadings, line.trim()));
  return lines.map((raw, index) => {
    const line = raw.trim();
    if (Object.hasOwn(resumeHeadings, line)) {
      inHeader = false;
      return { kind: 'section', line };
    }
    if (!line) return { kind: 'space', line };
    if (line.startsWith('• ')) return { kind: 'bullet', line: line.slice(2) };
    return { kind: inHeader ? (index === 0 ? 'title' : 'contact') : 'body', line };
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
  const move = prompt.match(/\b(?:put|move|place)\s+(?:the\s+)?(skills|education|projects?|experience|summary|certifications)\s+(?:first|at the top|up)\b/i);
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
  if (!changes.length) return {message: 'I did not find an applicable edit. Try “Put education first”, “Use 2 bullets per entry”, or “Emphasize SQL”. For an exact edit, ask me to replace one quoted phrase with another.'};
  return {draft: templateTextFromSections(sections), message: changes.join('. ') + '.'};
}
