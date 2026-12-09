const sectionNames = {projects: 'Projects', experience: 'Experience', education: 'Education'};

export function readInstructions(prompt = '') {
  const section = prompt.match(/\b(?:put\s+|place\s+|start\s+with\s+|lead\s+with\s+)(?:my\s+)?(projects?|(?:work\s+)?experience|education)\b(?:\s+first)?|\b(projects?|experience|education)\s+(?:first|at the top)\b/i);
  const first = (section?.[1] || section?.[2] || '').toLowerCase().replace(/^work\s+/, '').replace(/^project$/, 'projects');
  const count = prompt.match(/\b(?:at most|up to|limit(?: it)? to|use|maximum of)\s+(\d{1,2})\s+(?:bullets?|bullet points?)\b/i);
  const concise = /\b(?:concise|brief|keep (?:it|the resume) short|one[- ]page)\b/i.test(prompt);
  const noSummary = /\b(?:omit|skip|remove|without|no)\s+(?:(?:the|a)\s+)?(?:(?:professional|resume)\s+)?summary\b/i.test(prompt);
  const focus = [...prompt.matchAll(/\b(?:focus on|emphasize|emphasise|highlight|prioritize|prioritise)\s+([^.!?;\n]+)/gi)]
    .map(match => match[1].trim()).join(', ');
  const limit = count ? Math.min(20, Math.max(1, Number(count[1]))) : concise ? 3 : null;
  const applied = [
    first && `${sectionNames[first]} before other background sections`,
    limit && `Up to ${limit} bullets per entry`,
    noSummary && 'Omit the professional summary',
    focus && `Prioritize existing evidence related to ${focus}`,
  ].filter(Boolean);
  return {first, limit, noSummary, focus, applied};
}

export function instructionRelevance(text, focus) {
  const terms = new Set(focus.toLowerCase().match(/[a-z0-9+#-]{2,}/g) ?? []);
  const words = new Set(text.toLowerCase().match(/[a-z0-9+#-]{2,}/g) ?? []);
  for (const filler of ['and', 'the', 'with', 'my', 'in', 'for', 'of', 'to', 'experience', 'skills', 'keep', 'it', 'short']) terms.delete(filler);
  return [...terms].filter(term => words.has(term)).length / (terms.size || 1);
}
