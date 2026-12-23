import {readInstructions} from './resume-instructions.js';
import React,{useEffect,useId,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {FileText,ScanSearch,Users,CalendarClock,Download,Upload,ShieldCheck,Sparkles,LayoutGrid,Menu,FolderOpen,BriefcaseBusiness} from 'lucide-react';
import './style.css';
import './workspace-theme.css';
import Dashboard from './Dashboard.jsx';
import ResumeChat from './ResumeChat.jsx';
import ResumeEditor, {TemplateGallery} from './ResumeEditor.jsx';
import ProjectSkillForm from './ProjectSkillForm.jsx';
import PortfolioProjects from './PortfolioProjects.jsx';
import PortfolioWorkspace from './PortfolioWorkspace.jsx';
import ProfileMenu from './ProfileMenu.jsx';
import AuthPage from './AuthPage.jsx';
import {MatchComparison, ResumeWorkspace, SaveResume} from './ResumeWorkspace.jsx';
import {candidateSkills, addConfirmedSkill, inferTargetTitle, buildResume, organizeFacts, detectedSkills, appendCompletedProject, appendPlannedProject, carryPlannedProjects, resumeTemplateRows, resumeTemplateText, retitleResume, tailorResumeIntroduction, tailorExistingResume} from './resume-draft.js';
const sampleResume = 'Casey Example\n\nEXPERIENCE\nData Analyst Intern\n• Built weekly sales dashboards with SQL.\n• Automated a recurring report with Python.\n\nSKILLS\nSQL, Python, Excel';
const sampleJob = 'Junior Data Analyst\nBuild dashboards and recurring reports with SQL and Python. Use Tableau to present sales trends to stakeholders.';
const API=import.meta.env.VITE_API_URL?`${import.meta.env.VITE_API_URL.replace(/\/$/,'')}/api`:'/api';
const authHeaders=()=>({'Authorization':'Bearer '+(sessionStorage.getItem('resumeiq_token')||'')});
async function request(path, method='GET', data) {
  const response = await fetch(API+path,{method,headers:{...authHeaders(),...(data!==undefined&&{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data)});
  if (response.status===204) return null;
  const value = await response.json().catch(()=>null);
  if (!response.ok) throw new Error(typeof value?.detail==='string'?value.detail:'Request failed. Please try again.');
  return value;
}
async function post(path,data){return request(path,'POST',data);}
function trackPortfolio(idea){return post('/portfolio',{title:idea.title,objective:idea.core});}
async function parseFile(file) {
  const body = new FormData();
  body.append('file',file);
  const response = await fetch(API+'/parse',{method:'POST',headers:authHeaders(),body});
  const result = await response.json().catch(()=>null);
  if (response.status === 413) throw new Error('This file exceeds the hosted upload limit. Use a smaller file or paste the text.');
  if (!response.ok) throw new Error(result?.detail || 'Could not read the file.');
  return result.text;
}

function FileField({label,value,onChange}) {
  const id = useId();
  const [status,setStatus] = useState('');
  const [error,setError] = useState('');
  const [scan,setScan] = useState(null);
  const active = useRef(true);
  useEffect(()=>()=>{active.current=false},[]);
  const [dragging,setDragging] = useState(false);
  const transferBusy = useRef(false);
  async function upload(file) {
    if (!file || transferBusy.current) return;
    setError('');
    setScan(null);
    const isPdf = /\.pdf$/i.test(file.name);
    const host = new URL(API, window.location.href).hostname;
    if (host.endsWith('.vercel.app') && file.size > 4 * 1024 * 1024) {
      if (isPdf) setScan(file);
      setError(isPdf ? 'This PDF is too large for a hosted upload. Recognize the text on this device or paste it into the text box.'
        : 'This file is too large for a hosted upload. Use a smaller file or paste the text.');
      return;
    }
    transferBusy.current = true;
    setStatus('Reading file…');
    try {
      const text = await parseFile(file);
      if (!active.current) return;
      onChange(text);
      if (isPdf && /[■□\uFFFD]/.test(text)) {
        setScan(file);
        setError('Some PDF characters could not be read. Try text recognition on this device or correct the text below.');
      }
    } catch (err) {
      if (!active.current) return;
      if (isPdf && (/no selectable text|hosted upload limit/i.test(err.message) || err instanceof TypeError)) {
        setScan(file);
        setError('Try local text recognition for this PDF, or paste the text.');
      } else setError(err.message);
    } finally {
      transferBusy.current = false;
      if (active.current) setStatus('');
    }
  }
  async function recognize() {
    if (transferBusy.current) return;
    transferBusy.current = true;
    setError('');
    setStatus('Loading text recognition…');
    try {
      const {readScannedPdf} = await import('./pdf-ocr.js');
      const text = await readScannedPdf(scan, progress=>{if(active.current)setStatus(progress)});
      if (!active.current) return;
      onChange(text);
      setScan(null);
    } catch (err) {if(active.current)setError(err.message);}
    finally {transferBusy.current=false;if(active.current)setStatus('');}
  }
  return <div className="field">
    <div className="field-top"><label htmlFor={id}>{label}</label>
      <label className={`upload file-drop${dragging ? ' is-dragging' : ''}`}
        onDragOver={event=>{if (event.dataTransfer.types.includes('Files')) {event.preventDefault();setDragging(true)}}}
        onDragLeave={()=>setDragging(false)}
        onDrop={event=>{event.preventDefault();setDragging(false);upload(event.dataTransfer.files[0])}}>
        <Upload size={15}/>{status||'Browse or drop PDF / DOCX / TXT'}
        <input type="file" accept=".pdf,.docx,.txt" disabled={Boolean(status)}
          onChange={event=>{const file=event.target.files[0];event.target.value='';upload(file)}}/>
      </label>
    </div>
    <textarea id={id} placeholder={'Paste '+label.toLowerCase()+' here, or upload a file...'} value={value} onChange={event=>onChange(event.target.value)} rows={9}/>
    <small>{value.length.toLocaleString()} characters</small>
    {status&&<small role="status">{status}</small>}
    {error&&<small role="alert" className="error">{error}</small>}
    {scan&&<button type="button" className="secondary" disabled={Boolean(status)} onClick={recognize}>Recognize text on this device</button>}
  </div>;
}
function Score({data}){if(!data)return null;return <div className="results"><div className="score-row"><div className="score-ring" style={{'--score':data.score+'%'}}><strong>{data.score}%</strong></div><div><h3>Job relevance indicator</h3><p>{data.score_label}</p><p>Detected skill coverage: <b>{data.skill_coverage===null?'Not measurable':data.skill_coverage+'%'}</b> · Text similarity: <b>{data.text_similarity}%</b></p></div></div><div className="two-col"><section><h3>Matched skills ({data.matched_skills.length})</h3>{data.matched_skills.length?data.matched_skills.map(x=><div className="skill-evidence" key={x.skill}><span className="pill good">{x.skill}</span><small> {x.status==='demonstrated'?'Demonstrated':'Listed'}</small><p>{x.evidence||'Mentioned in resume'}</p></div>):<p className="muted">No recognized overlapping skills.</p>}</section><section><h3>Missing or unverified skills ({data.missing_skills.length})</h3><div className="pills">{data.missing_skills.map(s=><span className="pill warn" key={s}>{s}</span>)}</div><p className="muted">Not found in the uploaded resume; absence of evidence is not proof of no experience.</p></section></div><section><h3>Improvement suggestions</h3>{data.suggestions.map((s,i)=><p key={i} className="suggestion">{s}</p>)}</section><details><summary>How the score is calculated</summary><p>{data.methodology}</p></details></div>}
function ResumePreview({text, template = 'classic'}) {
  if (!text.trim()) return null;
  const rows = resumeTemplateRows(resumeTemplateText(text,template));
  return <article className={`resume-paper resume-paper--${template}`} aria-label="Formatted resume preview">
    {rows.map(({kind, line}, index) => {
      if (kind === 'section') return <h4 className="resume-paper-section" key={index}>{line}</h4>;
      if (kind === 'space') return <div aria-hidden="true" className="resume-paper-space" key={index}/>;
      if (kind === 'bullet') return <p className="resume-paper-bullet" key={index}><span aria-hidden="true">•</span>{line}</p>;
      return <p className={`resume-paper-${kind}`} key={index}>{line}</p>;
    })}
  </article>;
}

function Generator({onUse}) {
  const [role, setRole] = useState('');
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [skills, setSkills] = useState('');
  const [projects, setProjects] = useState('');
  const [education, setEducation] = useState('');
  const [facts, setFacts] = useState('');
  const [jd, setJd] = useState('');
  const [layout, setLayout] = useState('full');
  const [prompt, setPrompt] = useState('');
  const applied = readInstructions(prompt).applied;
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [draftJob, setDraftJob] = useState('');
  const [draftRole, setDraftRole] = useState('');
  const [missingSkills, setMissingSkills] = useState([]);
  const [approved, setApproved] = useState(false);
  const worker = useRef(null);
  const cancelGeneration = useRef(null);

  useEffect(() => () => worker.current?.terminate(), []);

  function generate(event) {
    event.preventDefault();
    setApproved(false);
    setDraft('');
    setMissingSkills([]);
    setError('');
    setStatus('Loading AI model…');
    setDraftJob(jd.trim());
    setDraftRole(role.trim());
    const input = {role:role.trim(), facts:facts.trim(), jd:jd.trim(), layout, prompt:prompt.trim(),
      name:name.trim(), contact:contact.trim(), skills:skills.trim(), projects:projects.trim(), education:education.trim()};
    const fallback = () => {
      worker.current?.terminate();
      worker.current = null;
      const sections = organizeFacts(input);
      const required = detectedSkills(`${input.role} ${input.jd}`);
      const rank = new Map(Object.values(sections).flat().map(line=>[line,detectedSkills(line).filter(skill=>required.includes(skill)).length]));
      const result = buildResume(input, sections, rank);
      setDraft(carryPlannedProjects(draft,result.draft));
      setMissingSkills(result.missingSkills);
      setStatus('');
      setError('This draft used keyword matching instead of the downloaded model.');
    };
    cancelGeneration.current = fallback;
    try {
      worker.current ??= new Worker(new URL('./resume-ai.worker.js', import.meta.url), {type: 'module'});
      worker.current.onerror = fallback;
      worker.current.onmessage = ({data}) => {
        if (data.error) {
          fallback();
        } else if (data.draft) {
          setDraft(carryPlannedProjects(draft, data.draft));
          setMissingSkills(data.missingSkills);
          setStatus('');
        } else {
          setStatus(data.status);
        }
      };
      worker.current.postMessage(input);
    } catch {
      fallback();
    }
  }

  return <section className="panel">
    <form onSubmit={generate}>
      <fieldset disabled={Boolean(status)} style={{border: 0, margin: 0, padding: 0, minWidth: 0}}>
        <div className="field">
          <label htmlFor="ai-role">Target job role</label>
          <input id="ai-role" required maxLength={200} value={role} onChange={e => setRole(e.target.value)}/>
          <label htmlFor="ai-jd">Job description (optional)</label>
          <textarea id="ai-jd" rows={6} maxLength={20000} value={jd} onChange={e => setJd(e.target.value)}/>
          <div className="two-col">
            <div className="field">
              <label htmlFor="ai-name">Name (optional)</label>
              <input id="ai-name" maxLength={120} value={name} onChange={e => setName(e.target.value)}/>
            </div>
            <div className="field">
              <label htmlFor="ai-contact">Contact information (optional)</label>
              <input id="ai-contact" maxLength={300} value={contact} onChange={e => setContact(e.target.value)} placeholder="City, email, portfolio"/>
            </div>
          </div>
          <label htmlFor="ai-facts">Experience and accomplishments</label>
          <textarea id="ai-facts" rows={7} maxLength={16000} value={facts} onChange={e => setFacts(e.target.value)} placeholder="Use Role | Employer | Dates on one line, then add duties and results on separate lines."/>
          <label htmlFor="ai-skills">Skills you can demonstrate</label>
          <textarea id="ai-skills" rows={2} maxLength={2000} value={skills} onChange={e => setSkills(e.target.value)} placeholder="Separate skills with commas or line breaks"/>
          <label htmlFor="ai-projects">Completed projects</label>
          <textarea id="ai-projects" rows={4} maxLength={8000} value={projects} onChange={e => setProjects(e.target.value)} placeholder="Start with Project title: what you built. Add tools and results on the following lines."/>
          <label htmlFor="ai-education">Education and certifications</label>
          <textarea id="ai-education" rows={3} maxLength={4000} value={education} onChange={e => setEducation(e.target.value)}/>
          <label htmlFor="ai-instructions">Instructions for the AI (optional)</label>
          <textarea id="ai-instructions" rows={3} maxLength={1000} value={prompt} onChange={e=>setPrompt(e.target.value)}
            aria-describedby="ai-instructions-help" placeholder="Emphasize SQL reporting. Put projects first. Use 2 bullets per project."/>
          <small id="ai-instructions-help">Guide the focus, section order, bullet count or summary. Enter your actual experience in the fields above.</small>
          {prompt.trim() && <div className="note" aria-live="polite">
            {applied.length ? <ul>{applied.map(instruction=><li key={instruction}>{instruction}</li>)}</ul>
              : 'Try an instruction such as “Highlight testing”, “Put education first”, or “Skip the summary”.'}
          </div>}
          <label htmlFor="ai-layout">Draft length</label>
          <select id="ai-layout" value={layout} onChange={e => setLayout(e.target.value)}>
            <option value="full">All details</option>
            <option value="short">Concise</option>
          </select>
        </div>
        <p className="muted">The builder rewrites and organizes your details for the target job. Relevance ranking runs on this device and may download a model on first use. Your entries stay in this browser while the draft is built.</p>
        <button className="primary" disabled={!role.trim() || ![facts, skills, projects, education].some(value => value.trim())}>Generate AI resume</button>
      </fieldset>
    </form>
    {status && <div className="actions"><p role="status">{status}</p><button type="button" className="secondary" onClick={()=>cancelGeneration.current?.()}>Use keyword matching</button></div>}
    {error && <p className="error" role="alert">{error}</p>}
    {missingSkills.length > 0 && <div className="field">
      <h3>Job skills to verify</h3>
      <p className="muted">Add a skill only if you already have it and can explain where you used it.</p>
      <div className="chips">{missingSkills.map(skill =>
        <button className="secondary" key={skill} type="button" onClick={() => {
          setDraft(current => addConfirmedSkill(current, skill));
          setMissingSkills(current => current.filter(item => item !== skill));
          setApproved(false);
        }}>Confirm and add {skill}</button>
      )}</div>
    </div>}
    {draft && <PortfolioProjects onTrack={trackPortfolio} key={draftJob} role={draftRole} jd={draftJob} facts={draft}
      onAddPlan={idea => {
        setDraft(current => appendPlannedProject(current, idea));
        setApproved(false);
      }}
      onAdd={(projectTitle, details, month) => {
        setDraft(current => appendCompletedProject(current, projectTitle, details, month));
        const label = month ? `${projectTitle} (${month})` : projectTitle;
        setProjects(current => [current, `${label}: ${details}`].filter(Boolean).join('\n'));
        setApproved(false);
      }}/>}
    {draft && <div className="field">
      <div className="resume-editor-layout">
        <div className="field"><label htmlFor="ai-draft">Review generated draft</label>
          <textarea id="ai-draft" rows={22} value={draft} onChange={e => {setDraft(e.target.value); setApproved(false)}}/>
        </div>
        <ResumePreview text={draft}/>
      </div>
      <label><input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)}/> I have verified the factual claims in this draft.</label>
      <button className="primary" disabled={!approved} onClick={() => onUse(draft, draftJob)}>Open in optimizer and export</button>
    </div>}
  </section>;
}

function KeywordCoverage({draft, jd}) {
  const keywords = detectedSkills(jd);
  if (!keywords.length) return null;
  const covered = candidateSkills(draft);
  const count = keywords.filter(skill=>covered.includes(skill)).length;
  return <p className="resume-keyword-count">{count} of {keywords.length} JD skill keywords matched</p>;
}

function TailoringReview({tailoring, onConfirm, onOpen}) {
  if (!tailoring) return null;
  return <section className="panel">
    <h3>Automatically tailored resume</h3>
    <KeywordCoverage draft={tailoring.draft} jd={tailoring.jd}/>
    <h4>Skills added to the Skills section</h4>
    {tailoring.addedSkills.length ? <ul>{tailoring.addedSkills.map(({skill, evidence}) =>
      <li key={skill}><strong>{skill}</strong><br/><small>{evidence || 'Confirmed by you'}</small></li>
    )}</ul> : <p>No skills were added.</p>}
    {tailoring.supportedInProjects?.length > 0 && <>
      <h4>Skills demonstrated in Projects</h4>
      <ul>{tailoring.supportedInProjects.map(({skill,project,evidence})=>
        <li key={skill}><strong>{skill}{project ? ` · ${project}` : ''}</strong><br/><small>{evidence}</small></li>
      )}</ul>
    </>}
    {tailoring.missingSkills.length > 0 && <>
      <h4>Skills without evidence in this draft</h4>
      <p>{tailoring.missingSkills.join(', ')}</p>
      <details><summary>Add skills you can demonstrate</summary>
        <div className="actions">{tailoring.missingSkills.map(skill =>
          <button key={skill} type="button" className="secondary" onClick={() => onConfirm(skill)}>Confirm and add {skill}</button>
        )}</div>
      </details>
    </>}
    {onOpen && <>
      <ResumePreview text={tailoring.draft}/>
      <button type="button" className="primary" onClick={onOpen}>Review and export in optimizer</button>
    </>}
  </section>;
}

function App(){const [account,setAccount]=useState(sessionStorage.getItem('resumeiq_email')||''),[rewrites,setRewrites]=useState([]);const [tab,setTab]=useState('overview'),[resume,setResume]=useState(''),[jd,setJd]=useState(''),[other,setOther]=useState(''),[result,setResult]=useState(null),[comparison,setComparison]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[draft,setDraft]=useState(''),[roles,setRoles]=useState([{title:'Previous role',start:'2021-01',end:'2022-12'},{title:'Next role',start:'2023-04',end:''}]),[gaps,setGaps]=useState(null);
const [displayName, setDisplayName] = useState(sessionStorage.getItem('resumeiq_name') || '');
const profileVersion = useRef(0);

function storeDisplayName(value) {
  const name = value ?? '';
  profileVersion.current++;
  sessionStorage.setItem('resumeiq_name', name);
  setDisplayName(name);
}

useEffect(() => {
  if (!account || !sessionStorage.getItem('resumeiq_token')) return;
  const controller = new AbortController();
  const version = profileVersion.current;
  fetch(API + '/auth/me', {headers: authHeaders(), signal: controller.signal})
    .then(response => response.ok ? response.json() : null)
    .then(profile => {
      if (profile && !controller.signal.aborted && profile.email === account && version === profileVersion.current) {
        storeDisplayName(profile.display_name);
      }
    }).catch(() => {});
  return () => controller.abort();
}, [account]);

async function saveDisplayName(name) {
  const profile = await post('/auth/profile', {display_name: name});
  storeDisplayName(profile.display_name);
}

function signOut() {
  sessionStorage.removeItem('resumeiq_token');
  sessionStorage.removeItem('resumeiq_email');
  sessionStorage.removeItem('resumeiq_name');
  window.location.reload();
}

const [tailoring, setTailoring] = useState(null);
const [tailoringPrompt, setTailoringPrompt] = useState('');
const tailoringInstructions = readInstructions(tailoringPrompt);
const [titleOverride, setTitleOverride] = useState(null);
const targetTitle = titleOverride ?? inferTargetTitle(jd);
function changeJobDescription(value) {setJd(value);setTitleOverride(null)}
function changeTailoringJob(value) {
  changeJobDescription(value);
  setDraft(current=>{
    const source = current.trim() ? current : tab === 'optimize' ? resume : '';
    if (!source.trim()) return current;
    return tailorExistingResume(source,value,inferTargetTitle(value)).draft;
  });
  setRewrites([]);
}
function changeTargetTitle(value) {
  setTitleOverride(value);
  if (value.trim()) {
    setDraft(current=>retitleResume(current,value));
    setRewrites([]);
  }
}

const [savedResumeId, setSavedResumeId] = useState(null);
const mobileNavigation = useRef(null);
const [draftMatch, setDraftMatch] = useState(null);
const [template, setTemplate] = useState('classic');
const [importReview, setImportReview] = useState(false);
const [printPreview, setPrintPreview] = useState('');
const previewRequest = useRef(null);
useEffect(()=>()=>{if(printPreview)URL.revokeObjectURL(printPreview)},[printPreview]);
useEffect(()=>{previewRequest.current=null;setPrintPreview('')},[draft,template,tab]);
const matchTailoring = tailoring?.resume === resume && tailoring?.jd === jd && tailoring?.targetTitle === targetTitle && tailoring?.prompt === tailoringPrompt ? tailoring : null;
const currentBaseline = result?.inputResume === resume && result?.inputJd === jd ? result : null;
useEffect(() => {
  if (tab !== 'match' || resume.trim().length < 20 || jd.trim().length < 20) return;
  setTailoring(current => {
    if (current?.resume === resume && current.jd === jd && current.targetTitle === targetTitle && current.prompt === tailoringPrompt) return current;
    return {...tailorExistingResume(resume,jd,targetTitle,tailoringPrompt),resume,jd,targetTitle,prompt:tailoringPrompt};
  });
}, [tab,resume,jd,targetTitle,tailoringPrompt]);

function analyzeAndTailor() {
  run(async () => {
    const isSample = resume === sampleResume && jd === sampleJob;
    const match = await post(isSample ? '/match/preview' : '/match', {resume, jd});
    const next = matchTailoring ?? tailorExistingResume(resume, jd, targetTitle, tailoringPrompt);
    setResult({...match, inputResume: resume, inputJd: jd});
    setTailoring({...next, resume, jd, targetTitle, prompt:tailoringPrompt});
    setDraftMatch(null);
    await compareDraft(next.draft);
  });
}
async function compareDraft(text) {
  const comparison = await post('/match/preview', {resume:text,jd});
  setDraftMatch({comparison, text, jd});
}
function restoreResume(version, id) {
  setSavedResumeId(id);
  setResume(version.text);
  setDraft(version.text);
  changeJobDescription(version.job_description);
  setResult(null);
  setDraftMatch(null);
  setTailoring(null);
  setRewrites([]);
  setTab('optimize');
}
function confirmTailoredSkill(skill) {
  const next = {
    ...tailoring,
    draft: addConfirmedSkill(tab === 'optimize' ? draft : tailoring.draft, skill),
    addedSkills: [...tailoring.addedSkills, {skill}],
    missingSkills: tailoring.missingSkills.filter(item => item !== skill),
  };
  setTailoring(next);
  if (tab === 'optimize') {
    setDraft(next.draft);
    setRewrites([]);
  }
}
function optimizeCurrentDraft() {
  const source = draft.trim() ? draft : resume;
  const next = tailorExistingResume(source, jd, targetTitle);
  setDraft(next.draft);
  setRewrites([]);
  const retained = matchTailoring?.addedSkills.filter(({skill}) => !next.addedSkills.some(item => item.skill === skill) && addConfirmedSkill(next.draft, skill) === next.draft) ?? [];
  setTailoring({...next, addedSkills: [...retained, ...next.addedSkills], resume, jd, targetTitle, prompt:tailoringPrompt});
  return next.draft;
}
function acceptAccount(account) {
  sessionStorage.setItem('resumeiq_token',account.access_token);
  sessionStorage.setItem('resumeiq_email',account.email);
  storeDisplayName(account.display_name);
  setAccount(account.email);
}

const approveRewrite=(item)=>{const lines=draft.split('\n');const i=item.line-1;if(lines[i]?.trim()===item.original){lines[i]=item.suggested;setDraft(lines.join('\n'));setRewrites(rewrites.filter(x=>x.line!==item.line));}else setError('Resume editor has changed. Regenerate suggestions before applying.');};
const run=async fn=>{setError('');setBusy(true);try{await fn()}catch(e){setError(e.message)}finally{setBusy(false)}};
async function exportAs(format, preview = null) {
  setError('');
  try {
    const response = await fetch(API+'/export',{
      method:'POST',headers:{'Content-Type':'application/json',...authHeaders()},
      body:JSON.stringify({text:resumeTemplateText(draft,template),format,template}),
    });
    if (!response.ok) {
      const issue = await response.json().catch(()=>null);
      throw new Error(issue?.detail || 'Export failed.');
    }
    const url = URL.createObjectURL(await response.blob());
    if (preview) {
      if (previewRequest.current !== preview) URL.revokeObjectURL(url);
      else setPrintPreview(url);
      return;
    }
    const link = document.createElement('a');
    link.href = url;
    link.download = 'optimized-resume.'+format;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  } catch (err) {setError(err.message);}
}
const tabs=[['overview',LayoutGrid,'Overview'],['generate',Sparkles,'AI Resume Builder'],['match',ScanSearch,'JD Matching'],['compare',Users,'Compare Candidates'],['optimize',Sparkles,'Resume Optimizer'],['gaps',CalendarClock,'Career Gaps'],['library',FolderOpen,'My Resumes'],['applications',BriefcaseBusiness,'Applications'],['portfolio',FolderOpen,'Portfolio Workspace']];
if (!account) return <AuthPage post={post} onAuthenticated={acceptAccount}/>;
const navigationGroups = [
  ['Workspace', ['overview','match','generate','optimize']],
  ['Career tools', ['library','applications','portfolio','compare','gaps']],
];
const selectedTab = tabs.find(([key])=>key===tab);
const subtitles = {
  overview:'Your resumes, matches and applications in one place.',
  match:'See how your experience aligns with a target job.',
  generate:'Build a resume from your confirmed experience.',
  compare:'Compare two candidates against the same job description.',
  optimize:'Review changes, choose a template and export your draft.',
  gaps:'Identify gaps and document genuine activities.',
  library:'Reopen and compare your saved resume versions.',
  applications:'Track applications and upcoming interviews.',
  portfolio:'Track project milestones and record your results.',
};
function navigate(key) {
  if (key === 'optimize' && !draft.trim() && resume.trim()) {
    setDraft(tailorExistingResume(resume,jd,targetTitle).draft);
  }
  setTab(key);
  setError('');
  window.scrollTo({top:0});
}
function renderNavigation(close) {
  return navigationGroups.map(([group, keys])=><div className="workspace-nav-group" key={group}>
    <p className="nav-label">{group}</p>
    {keys.map(key=>{
      const [, Icon, label] = tabs.find(item=>item[0]===key);
      return <button type="button" key={key} className={tab===key?'active':''} aria-current={tab===key?'page':undefined}
        onClick={()=>{navigate(key);close?.()}}><Icon size={18} aria-hidden="true"/><span>{label}</span></button>;
    })}
  </div>);
}
return <div className="app workspace-shell"><aside className="sidebar">
  <div className="brand"><div className="brand-icon"><FileText size={23}/></div><div><b>ResumeIQ</b><small>Matcher & Optimizer</small></div></div>
  <nav className="desktop-nav" aria-label="Workspace navigation">{renderNavigation()}</nav>
  <details className="mobile-nav" ref={mobileNavigation} onKeyDown={event=>{
    if (event.key==='Escape') {
      mobileNavigation.current.open=false;
      mobileNavigation.current.querySelector('summary').focus();
    }
  }}>
    <summary><Menu size={20} aria-hidden="true"/> <span>Workspace menu</span></summary>
    <nav aria-label="Mobile workspace navigation">{renderNavigation(()=>mobileNavigation.current?.removeAttribute('open'))}</nav>
  </details>
  <div className="sidebar-bottom"><ShieldCheck size={19}/><div><b>Evidence-first AI</b><p>You review changes before exporting.</p></div></div>
</aside><main>
<header className="workspace-header"><div><h1>{selectedTab[2]}</h1><p className="subtitle">{subtitles[tab]}</p></div>
  <ProfileMenu email={account} displayName={displayName} onSave={saveDisplayName} onSignOut={signOut} onRecovery={password=>post('/auth/recovery-code',{password})}/>
</header>
{error&&<div className="error" role="alert">{error}</div>}
{tab==='overview'&&<Dashboard request={request} onNavigate={navigate} onRestore={restoreResume} hasDraft={Boolean(draft.trim())}/>}
{tab==='generate'&&<Generator onUse={(text,target)=>{setSavedResumeId(null);setResume(text);setDraft(text);changeJobDescription(target);setRewrites([]);setResult(null);setTailoring(null);setTab('optimize')}}/>}{tab==='match'&&<>{!resume.trim()&&!jd.trim()&&<div className="match-start"><p>Use a sample to try matching before uploading your own documents.</p><button className="secondary" type="button" onClick={()=>{
  setResume(sampleResume);
  changeJobDescription(sampleJob);
}}>Try sample resume and job</button></div>}<div className="two-col"><FileField label="Candidate resume" value={resume} onChange={setResume}/><FileField label="Job description" value={jd} onChange={changeTailoringJob}/></div><div className="field">
  <label htmlFor="tailoring-instructions">Tailoring instructions (optional)</label>
  <textarea id="tailoring-instructions" rows={2} maxLength={1000} value={tailoringPrompt}
    onChange={event=>setTailoringPrompt(event.target.value)} placeholder="Highlight reporting, put projects first, or use up to 2 bullets per entry"/>
  {tailoringInstructions.applied.length>0 && <small>{tailoringInstructions.applied.join(' · ')}</small>}
</div><div className="field"><label htmlFor="tailoring-target-title">Target job title</label><input id="tailoring-target-title" maxLength={120} placeholder="Example: Data Analyst" value={targetTitle} onChange={event=>changeTargetTitle(event.target.value)}/></div>{resume.trim()&&<details className="panel workspace-panel" open={importReview} onToggle={event=>setImportReview(event.currentTarget.open)}><summary>Review detected resume sections</summary><p>Edit the candidate resume above to correct headings or misplaced text before matching. The preview uses the detected job title.</p><ResumePreview text={tailorResumeIntroduction(resume,jd,targetTitle)}/></details>}<button className="primary" disabled={busy||!resume.trim()||!jd.trim()} onClick={analyzeAndTailor}>{busy?'Analyzing...':'Analyze and tailor resume'} <ScanSearch size={17}/></button><Score data={result?.inputResume === resume && result?.inputJd === jd ? result : null}/><TailoringReview tailoring={matchTailoring} onConfirm={confirmTailoredSkill} onOpen={()=>{setSavedResumeId(null);setDraft(matchTailoring.draft);setRewrites([]);setTab('optimize')}}/>{matchTailoring&&<PortfolioProjects onTrack={trackPortfolio} key={jd} jd={jd} facts={matchTailoring.draft} onAddPlan={idea=>setTailoring(current=>({...current,draft:appendPlannedProject(current.draft,idea)}))} onAdd={(title, details, month)=>setTailoring(current=>({...current,draft:appendCompletedProject(current.draft,title,details,month)}))}/>}</>}
{tab==='match'&&matchTailoring&&<ProjectSkillForm draft={matchTailoring.draft} suggestedSkills={matchTailoring.missingSkills} onApply={(text,skill)=>setTailoring(current=>({
  ...current,draft:text,missingSkills:current.missingSkills.filter(item=>item.toLowerCase()!==skill.toLowerCase()),
  addedSkills:current.addedSkills.some(item=>item.skill.toLowerCase()===skill.toLowerCase())?current.addedSkills:[...current.addedSkills,{skill,evidence:'Project contribution supplied by you'}],
}))}/>}
{tab==='match'&&matchTailoring&&<MatchComparison before={currentBaseline} comparison={draftMatch?.text===matchTailoring.draft&&draftMatch.jd===jd?draftMatch.comparison:null} busy={busy} onCompare={()=>run(()=>compareDraft(matchTailoring.draft))}/>}
{(tab==='library'||tab==='applications')&&<ResumeWorkspace key={tab} mode={tab} request={request} onRestore={restoreResume}/>}
{tab==='portfolio'&&<PortfolioWorkspace request={request} onComplete={project=>{
  const details = [project.results.trim(), project.evidence_url && `Project link: ${project.evidence_url}`].filter(Boolean).join('\n');
  setDraft(current=>appendCompletedProject(current||resume,project.title,details,''));
  setRewrites([]);
  setTab('optimize');
}}/>}
{tab==='compare'&&<><div className="two-col"><FileField label="Candidate A resume" value={resume} onChange={setResume}/><FileField label="Candidate B resume" value={other} onChange={setOther}/></div><FileField label="Shared job description" value={jd} onChange={changeJobDescription}/><button className="primary" disabled={busy||!resume.trim()||!other.trim()||!jd.trim()} onClick={()=>run(async()=>setComparison(await post('/compare',{candidate_a:resume,candidate_b:other,jd})))}>{busy?'Comparing...':'Compare candidates'} <Users size={17}/></button>{comparison&&<><p className="note">{comparison.disclaimer}</p><div className="two-col"><div><h2>Candidate A</h2><Score data={comparison.candidate_a}/></div><div><h2>Candidate B</h2><Score data={comparison.candidate_b}/></div></div></>}</>}
{tab==='optimize'&&<><div className="two-col"><FileField label="Original resume" value={resume} onChange={v=>{setResume(v);if(!draft)setDraft(jd.trim().length>=20?tailorExistingResume(v,jd,targetTitle).draft:tailorResumeIntroduction(v,jd,targetTitle))}}/><FileField label="Target job description (optional for editing)" value={jd} onChange={changeTailoringJob}/></div><div className="field"><label htmlFor="tailoring-target-title">Target job title</label><input id="tailoring-target-title" maxLength={120} placeholder="Example: Data Analyst" value={targetTitle} onChange={event=>changeTargetTitle(event.target.value)}/></div><button className="secondary" onClick={()=>{setDraft(tailorExistingResume(resume, '', targetTitle).draft);setTailoring(null);setRewrites([]);setError('')}} disabled={!resume.trim()}>Load resume into editor</button>{(draft.trim()||resume.trim())&&<button className="primary" disabled={busy} onClick={optimizeCurrentDraft}>Structure and tailor current draft</button>}{jd.trim()&&resume.trim()&&<button className="secondary" disabled={busy} onClick={()=>run(async()=>{const text=optimizeCurrentDraft();setRewrites((await post('/rewrite',{resume:text,jd})).suggestions)})}>Generate AI-assisted rewrites</button>}{rewrites.length>0&&<section className="tips"><h3>Review suggested line edits</h3>{rewrites.map((item,i)=><div className="suggestion" key={i}><p><b>Original (line {item.line}):</b> {item.original}</p><p><b>Suggested:</b> {item.suggested}</p><small>JD overlap: {item.matched_requirements.join(', ')}</small><div><button className="secondary" onClick={()=>approveRewrite(item)}>Approve and apply</button><button className="secondary" onClick={()=>setRewrites(rewrites.filter(x=>x!==item))}>Reject</button></div></div>)}</section>}{jd.trim()&&resume.trim()&&<button className="secondary" onClick={()=>run(async()=>setResult({...await post('/match',{resume,jd}),inputResume:resume,inputJd:jd}))}>Get evidence-based suggestions</button>}{result&&<section className="tips"><h3>Suggested improvements</h3>{result.suggestions.map((x,i)=><p key={i}>{x}</p>)}</section>}<TailoringReview tailoring={matchTailoring} onConfirm={confirmTailoredSkill}/>{draft.trim()&&<PortfolioProjects onTrack={trackPortfolio} key={jd} jd={jd} facts={draft} onAddPlan={idea=>{setDraft(current=>appendPlannedProject(current,idea));setRewrites([])}} onAdd={(title, details, month)=>{setDraft(current=>appendCompletedProject(current,title,details,month));setRewrites([])}}/>}{draft.trim()&&<KeywordCoverage draft={draft} jd={jd}/>}<TemplateGallery value={template} onChange={setTemplate}/><div className="resume-editor-layout"><ResumeEditor draft={draft} onChange={text=>{setDraft(text);setRewrites([])}}/>{draft.trim()&&<ResumePreview text={draft} template={template}/>}</div>{draft.trim()&&<ResumeChat key={savedResumeId??'unsaved'} draft={draft} jd={jd} onApply={text=>{setDraft(text);setRewrites([])}}/>}<p className="note">Review your skills and experience before exporting. PDF and DOCX use your selected template.</p><div className="actions"><button className="primary" disabled={!draft.trim()} onClick={()=>exportAs('docx')}><Download size={17}/> Export DOCX</button><button className="secondary" disabled={!draft.trim()} onClick={()=>exportAs('pdf')}><Download size={17}/> Export PDF</button><button className="secondary" disabled={!draft.trim()} onClick={()=>{
  const requestId = Symbol();
  previewRequest.current = requestId;
  exportAs('pdf',requestId);
}}>Preview PDF page breaks</button></div></>}
{tab==='optimize'&&printPreview&&<section className="panel workspace-panel">
  <div className="actions"><a href={printPreview} target="_blank" rel="noreferrer">Open PDF preview</a><button className="secondary" onClick={()=>{previewRequest.current=null;setPrintPreview('')}}>Close preview</button></div>
  <iframe title="PDF page preview" src={printPreview} className="print-preview"/>
</section>}
{tab==='optimize'&&draft.trim()&&<ProjectSkillForm draft={draft} suggestedSkills={matchTailoring?.missingSkills} onApply={(text,skill)=>{
  setDraft(text);
  setRewrites([]);
  if (matchTailoring) setTailoring(current=>({...current,draft:text,missingSkills:current.missingSkills.filter(item=>item.toLowerCase()!==skill.toLowerCase())}));
}}/>}
{tab==='optimize'&&draft.trim()&&<SaveResume text={draft} jd={jd} request={request} activeId={savedResumeId} onSaved={setSavedResumeId}/>}
{tab==='optimize'&&draft.trim()&&jd.trim()&&result&&<MatchComparison before={currentBaseline} comparison={draftMatch?.text===draft&&draftMatch.jd===jd?draftMatch.comparison:null} busy={busy} onCompare={()=>run(()=>compareDraft(draft))}/>}
{tab==='gaps'&&<><div className="panel"><h3>Employment timeline</h3><p className="muted">Enter genuine employment dates (YYYY-MM). Blank end date means currently employed.</p>{roles.map((r,i)=><div className="role" key={i}><input aria-label={'Role '+(i+1)} placeholder="Role title" value={r.title} onChange={e=>setRoles(roles.map((x,j)=>i===j?{...x,title:e.target.value}:x))}/><input aria-label="Start month" type="month" value={r.start} onChange={e=>setRoles(roles.map((x,j)=>i===j?{...x,start:e.target.value}:x))}/><input aria-label="End month" type="month" value={r.end} onChange={e=>setRoles(roles.map((x,j)=>i===j?{...x,end:e.target.value}:x))}/><button className="remove" aria-label="Remove role" onClick={()=>setRoles(roles.filter((_,j)=>i!==j))}>×</button></div>)}<button className="secondary" onClick={()=>setRoles([...roles,{title:'',start:'',end:''}])}>+ Add role</button> <button className="primary" disabled={busy} onClick={()=>run(async()=>setGaps((await post('/gaps',{roles})).gaps))}>Check timeline</button></div>{gaps&&<div className="panel"><h3>{gaps.length?'Periods to clarify':'No gaps found between these roles'}</h3>{gaps.map((g,i)=><div className="gap" key={i}><b>{g.start} to {g.end} · {g.months} month(s)</b><p>{g.prompt}</p><textarea rows={3} placeholder="Enter your truthful explanation for your own records..."/></div>)}</div>}</>}
<footer>Privacy: analysis summaries and versions you explicitly save are stored in your account. Use only with consent. Scores are estimates, not hiring decisions.</footer></main></div>}
createRoot(document.getElementById('root')).render(<App/>);
