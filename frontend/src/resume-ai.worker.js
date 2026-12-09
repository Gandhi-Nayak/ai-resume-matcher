import { env, pipeline } from '@huggingface/transformers';
import { buildResume, organizeFacts, resumeChatEvidence, reviseResumeFromPrompt } from './resume-draft.js';
import { readInstructions } from './resume-instructions.js';
import { portfolioBriefTexts, recommendProjects } from './portfolio-plans.js';

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;

let extractor;
self.onmessage = async ({ data: input }) => {
  try {
    const portfolio = input.mode === 'portfolio';
    const chat = input.mode === 'revise';
    const focus = portfolio ? '' : readInstructions(input.prompt).focus;
    const sections = portfolio || chat ? null : organizeFacts(input);
    const lines = portfolio ? portfolioBriefTexts
      : chat ? (focus ? resumeChatEvidence(input.draft).slice(0, 240) : [])
        : [...new Set([...sections.experience, ...sections.projects, ...sections.additional])];
    const relevance = new Map();
    if (lines.length > 1) {
      self.postMessage({ status: 'Loading AI model…' });
      extractor ??= pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
        revision: '751bff37182d3f1213fa05d7196b954e230abad9',
        dtype: 'q8',
        device: 'wasm',
        progress_callback: event => {
          if (event.status === 'progress' && event.file?.endsWith('.onnx')) {
            self.postMessage({status: `Downloading AI model… ${Math.round(event.progress)}%`});
          }
        },
      });
      const embed = await extractor;
      self.postMessage({ status: portfolio ? 'Matching project briefs to the job…' : chat ? 'Reviewing the draft…' : 'Tailoring your resume to the job…' });

      const jobParts = input.jd.match(/[\s\S]{1,900}/g)?.slice(0, 22) ?? [];
      const target = await embed([input.role || input.jd.slice(0, 900) || focus || input.facts?.slice(0, 900), ...jobParts, ...(focus ? [focus] : [])], { pooling: 'mean', normalize: true });
      const roleVector = target[0].data;
      const jobVector = new Float32Array(roleVector.length);
      for (let index = 0; index < jobParts.length; index++) {
        target[index + 1].data.forEach((value, dim) => { jobVector[dim] += value / jobParts.length; });
      }
      const focusVector = focus ? target[jobParts.length + 1].data : null;
      for (let offset = 0; offset < lines.length; offset += 8) {
        const batch = lines.slice(offset, offset + 8);
        const vectors = await embed(batch, { pooling: 'mean', normalize: true });
        batch.forEach((line, index) => {
          const score = vectors[index].data.reduce((sum, value, dim) =>
            sum + value * (jobParts.length ? 0.4 * roleVector[dim] + 0.6 * jobVector[dim] : roleVector[dim]), 0);
          const instructionScore = focusVector ? vectors[index].data.reduce((sum, value, dim) => sum + value * focusVector[dim], 0) : 0;
          relevance.set(line, score + 0.6 * instructionScore);
        });
      }
    }
    if (portfolio) self.postMessage({ideas: recommendProjects(input, relevance)});
    else if (chat) self.postMessage({revision: reviseResumeFromPrompt(input, relevance)});
    else self.postMessage(buildResume(input, sections, relevance));
  } catch {
    extractor = undefined;
    self.postMessage({ error: 'Could not run the local AI model. Check your connection and retry in a current browser.' });
  }
};
