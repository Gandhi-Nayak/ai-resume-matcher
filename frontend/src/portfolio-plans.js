import { candidateSkills, detectedSkills, skillName } from './resume-draft.js';

const briefs = [
  {
    title: 'Payroll reconciliation and exception tracker',
    source: 'https://docs.gusto.com/embedded-payroll/docs/complete-a-regular-payroll',
    sourceLabel: 'Gusto regular payroll workflow',
    topic: /payroll|pay period|timesheet|compensation|deduction|reconciliation|human resources|hris/i,
    skills: ['sql', 'python', 'excel', 'power bi', 'data analysis', 'rest api', 'unit testing'],
    core: 'Build a reconciliation report for one synthetic pay period. Compare expected and calculated gross pay, deductions and net pay, and flag discrepancies for review.',
    extension: 'Cover multiple pay periods, add automated checks and document how exceptions are resolved.',
    output: 'Synthetic inputs, reconciliation report, and an exception log.',
  },
  {
    title: 'Sales and inventory performance dashboard',
    source: 'https://learn.microsoft.com/en-us/sql/samples/adventureworks-install-configure',
    sourceLabel: 'Microsoft AdventureWorks sample databases',
    topic: /retail|sales|operations|inventory|analyt|reporting|dashboard|business intelligence/i,
    skills: ['sql', 'python', 'excel', 'power bi', 'tableau', 'data visualization', 'data analysis'],
    core: 'Use the AdventureWorks sample schema to answer a business question. Query sales and inventory trends, define meaningful measures, and present the results.',
    extension: 'Add comparisons between time periods, data-quality checks, and a written recommendation.',
    output: 'Queries, a dashboard or report, and a short findings note.',
  },
  {
    title: 'E-commerce funnel and conversion analysis',
    source: 'https://developers.google.com/analytics/bigquery/web-ecommerce-demo-dataset',
    sourceLabel: 'Google Analytics sample e-commerce dataset',
    topic: /marketing|growth|conversion|e.commerce|data|analyt|customer|funnel/i,
    skills: ['sql', 'python', 'tableau', 'excel', 'data analysis', 'data visualization', 'statistics'],
    core: 'Use the public dataset schema to define a funnel and compare conversion between segments. Run your analysis on public sample data or a small synthetic set locally.',
    extension: 'Add cohort comparisons and explain data limitations and what you would test next.',
    output: 'Analysis notebook or SQL queries, funnel chart, and findings.',
  },
  {
    title: 'Accessible web workflow audit',
    source: 'https://github.com/GoogleChrome/lighthouse',
    sourceLabel: 'Google Chrome Lighthouse',
    topic: /front.end|accessibility|accessib|ux|user experience|web design|performance|frontend/i,
    skills: ['javascript', 'typescript', 'react', 'html', 'css', 'accessibility', 'figma', 'unit testing'],
    core: 'Build or audit a small workflow you own. Record accessibility and performance findings, address the highest-priority issues, and compare before and after results.',
    extension: 'Add keyboard and screen-reader checks, responsive screenshots, and a repeatable audit.',
    output: 'Working page, audit results, and a short write-up of fixes.',
  },
  {
    title: 'Order intake and validation service',
    source: 'https://github.com/aws-samples/aws-serverless-workshops',
    sourceLabel: 'AWS Serverless Workshops',
    topic: /software|backend|full.stack|developer|engineer|devops|platform|cloud|\bapi\b|automation/i,
    skills: ['python', 'javascript', 'typescript', 'node.js', 'fastapi', 'rest api', 'unit testing', 'docker', 'aws', 'sql'],
    core: 'Build a local API that accepts synthetic orders, validates fields and records processing errors. Use the public workshop as an architecture reference.',
    extension: 'Add an asynchronous worker, retries, and tests for duplicate or malformed requests.',
    output: 'Source code, test results, and instructions for running it locally.',
  },
];

export const portfolioBriefTexts = briefs.map(brief => `${brief.title}. ${brief.core} ${brief.skills.join(', ')}`);

export function recommendProjects({ role, jd, facts, weeks }, semantic) {
  const target = `${role}\n${jd}`;
  const required = detectedSkills(target);
  const confirmed = candidateSkills(facts);
  return briefs.map((brief, index) => {
    const jobSkills = required.filter(skill => brief.skills.includes(skill));
    const known = brief.skills.filter(skill => confirmed.includes(skill));
    return {
      title: brief.title, source: brief.source, sourceLabel: brief.sourceLabel, core: brief.core, output: brief.output, weeks,
      score: (brief.topic.test(role) ? 5 : 0) + (brief.topic.test(jd) ? 3 : 0) +
        jobSkills.length * 2 + known.length + (semantic.get(portfolioBriefTexts[index]) ?? 0) * 4,
      known: [...known].sort((a, b) => Number(jobSkills.includes(b)) - Number(jobSkills.includes(a))).slice(0, 4).map(skillName),
      practice: jobSkills.filter(skill => !confirmed.includes(skill)).slice(0, 3).map(skillName),
      scope: weeks === 1 ? 'One core workflow and a short write-up.'
        : weeks === 2 ? 'One week to build the baseline and one week to test and document it.'
          : brief.extension,
    };
  }).sort((a, b) => b.score - a.score).slice(0, 3);
}
