import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {FileText,ScanSearch,Users,CalendarClock,Download,Upload,ShieldCheck,Sparkles} from 'lucide-react';
import './style.css';
import PortfolioProjects from './PortfolioProjects.jsx';
import ProfileMenu from './ProfileMenu.jsx';
import {addConfirmedSkill, appendCompletedProject, appendPlannedProject, carryPlannedProjects, resumeTemplateRows, resumeTemplateText, tailorExistingResume} from './resume-draft.js';
const API=import.meta.env.VITE_API_URL?`${import.meta.env.VITE_API_URL.replace(/\/$/,'')}/api`:'/api';
const authHeaders=()=>({'Authorization':'Bearer '+(sessionStorage.getItem('resumeiq_token')||'')});
async function post(path,data){const r=await fetch(API+path,{method:'POST',headers:{'Content-Type':'application/json',...authHeaders()},body:JSON.stringify(data)});const j=await r.json();if(!r.ok)throw new Error(typeof j.detail==='string'?j.detail:'Request failed');return j;}
async function parseFile(file){const body=new FormData();body.append('file',file);const r=await fetch(API+'/parse',{method:'POST',headers:authHeaders(),body});const j=await r.json();if(!r.ok)throw new Error(j.detail||'Could not read file');return j.text;}
function FileField({label,value,onChange}){const [busy,setBusy]=useState(false);return <div className="field"><div className="field-top"><label>{label}</label><label className="upload"><Upload size={15}/>{busy?'Reading...':'Upload PDF / DOCX / TXT'}<input type="file" accept=".pdf,.docx,.txt" disabled={busy} onChange={async e=>{if(!e.target.files[0])return;setBusy(true);try{onChange(await parseFile(e.target.files[0]));}catch(err){alert(err.message)}finally{setBusy(false);e.target.value='';}}}/></label></div><textarea placeholder={'Paste '+label.toLowerCase()+' here, or upload a file...'} value={value} onChange={e=>onChange(e.target.value)} rows={9}/><small>{value.length.toLocaleString()} characters</small></div>}
function Score({data}){if(!data)return null;return <div className="results"><div className="score-row"><div className="score-ring" style={{'--score':data.score+'%'}}><strong>{data.score}%</strong></div><div><h3>Job relevance indicator</h3><p>{data.score_label}</p><p>Detected skill coverage: <b>{data.skill_coverage===null?'Not measurable':data.skill_coverage+'%'}</b> · Text similarity: <b>{data.text_similarity}%</b></p></div></div><div className="two-col"><section><h3>Matched skills ({data.matched_skills.length})</h3>{data.matched_skills.length?data.matched_skills.map(x=><div className="skill-evidence" key={x.skill}><span className="pill good">{x.skill}</span><p>{x.evidence||'Mentioned in resume'}</p></div>):<p className="muted">No recognized overlapping skills.</p>}</section><section><h3>Missing or unverified skills ({data.missing_skills.length})</h3><div className="pills">{data.missing_skills.map(s=><span className="pill warn" key={s}>{s}</span>)}</div><p className="muted">Not found in the uploaded resume; absence of evidence is not proof of no experience.</p></section></div><section><h3>Improvement suggestions</h3>{data.suggestions.map((s,i)=><p key={i} className="suggestion">{s}</p>)}</section><details><summary>How the score is calculated</summary><p>{data.methodology}</p></details></div>}
function ResumePreview({text}) {
  if (!text.trim()) return null;
  const rows = resumeTemplateRows(resumeTemplateText(text));
  return <article className="resume-paper" aria-label="Formatted resume preview">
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
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [draftJob, setDraftJob] = useState('');
  const [draftRole, setDraftRole] = useState('');
  const [missingSkills, setMissingSkills] = useState([]);
  const [approved, setApproved] = useState(false);
  const worker = useRef(null);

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
    const fail = (message) => {
      worker.current?.terminate();
      worker.current = null;
      setError(message);
      setStatus('');
    };
    try {
      worker.current ??= new Worker(new URL('./resume-ai.worker.js', import.meta.url), {type: 'module'});
      worker.current.onerror = () => fail('Could not start the local AI model. Try again in a current browser.');
      worker.current.onmessage = ({data}) => {
        if (data.error) {
          fail(data.error);
        } else if (data.draft) {
          setDraft(carryPlannedProjects(draft, data.draft));
          setMissingSkills(data.missingSkills);
          setStatus('');
        } else {
          setStatus(data.status);
        }
      };
      worker.current.postMessage({
        role: role.trim(), facts: facts.trim(), jd: jd.trim(), layout,
        name: name.trim(), contact: contact.trim(), skills: skills.trim(),
        projects: projects.trim(), education: education.trim(),
      });
    } catch {
      fail('This browser could not start the local AI model.');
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
    {status && <p role="status">{status}</p>}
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
    {draft && <PortfolioProjects key={draftJob} role={draftRole} jd={draftJob} facts={draft}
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

function TailoringReview({tailoring, onConfirm, onOpen}) {
  if (!tailoring) return null;
  return <section className="panel">
    <h3>Job-tailored resume</h3>
    <h4>Skills added to the Skills section</h4>
    {tailoring.addedSkills.length ? <ul>{tailoring.addedSkills.map(({skill, evidence}) =>
      <li key={skill}><strong>{skill}</strong><br/><small>{evidence || 'Confirmed by you'}</small></li>
    )}</ul> : <p>No skills were added.</p>}
    {tailoring.missingSkills.length > 0 && <>
      <h4>Job skills to confirm</h4>
      <p>Confirm a skill only if you can explain where you used it.</p>
      <div className="actions">{tailoring.missingSkills.map(skill =>
        <button key={skill} type="button" className="secondary" onClick={() => onConfirm(skill)}>Confirm and add {skill}</button>
      )}</div>
    </>}
    {onOpen && <>
      <ResumePreview text={tailoring.draft}/>
      <button type="button" className="primary" onClick={onOpen}>Review and export in optimizer</button>
    </>}
  </section>;
}

function App(){const [account,setAccount]=useState(sessionStorage.getItem('resumeiq_email')||''),[authEmail,setAuthEmail]=useState(''),[authPassword,setAuthPassword]=useState(''),[authMode,setAuthMode]=useState('login'),[rewrites,setRewrites]=useState([]);const [tab,setTab]=useState('match'),[resume,setResume]=useState(''),[jd,setJd]=useState(''),[other,setOther]=useState(''),[result,setResult]=useState(null),[comparison,setComparison]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[draft,setDraft]=useState(''),[roles,setRoles]=useState([{title:'Previous role',start:'2021-01',end:'2022-12'},{title:'Next role',start:'2023-04',end:''}]),[gaps,setGaps]=useState(null);
const [authName, setAuthName] = useState('');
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
const matchTailoring = tailoring?.resume === resume && tailoring?.jd === jd ? tailoring : null;
function analyzeAndTailor() {
  run(async () => {
    const match = await post('/match', {resume, jd});
    const next = tailorExistingResume(resume, jd);
    setResult({...match, inputResume: resume, inputJd: jd});
    setTailoring({...next, resume, jd});
  });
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
  const next = tailorExistingResume(source, jd);
  setDraft(next.draft);
  setRewrites([]);
  const retained = matchTailoring?.addedSkills.filter(({skill}) => !next.addedSkills.some(item => item.skill === skill) && addConfirmedSkill(next.draft, skill) === next.draft) ?? [];
  setTailoring({...next, addedSkills: [...retained, ...next.addedSkills], resume, jd});
  return next.draft;
}
const authenticate=async()=>{setError('');setBusy(true);try{const result=await post('/auth/'+authMode,{email:authEmail,password:authPassword,...(authMode==='register'&&{display_name:authName.trim()})});sessionStorage.setItem('resumeiq_token',result.access_token);sessionStorage.setItem('resumeiq_email',result.email);storeDisplayName(result.display_name);setAccount(result.email);setAuthPassword('');}catch(e){setError(e.message)}finally{setBusy(false)}};
const approveRewrite=(item)=>{const lines=draft.split('\n');const i=item.line-1;if(lines[i]?.trim()===item.original){lines[i]=item.suggested;setDraft(lines.join('\n'));setRewrites(rewrites.filter(x=>x.line!==item.line));}else setError('Resume editor has changed. Regenerate suggestions before applying.');};
const run=async fn=>{setError('');setBusy(true);try{await fn()}catch(e){setError(e.message)}finally{setBusy(false)}};
const exportAs=async format=>{setError('');try{const r=await fetch(API+'/export',{method:'POST',headers:{'Content-Type':'application/json',...authHeaders()},body:JSON.stringify({text:resumeTemplateText(draft),format})});if(!r.ok)throw new Error('Export failed');const url=URL.createObjectURL(await r.blob());const a=document.createElement('a');a.href=url;a.download='optimized-resume.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setError(e.message)}};
const tabs=[['generate',Sparkles,'AI Resume Builder'],['match',ScanSearch,'JD Matching'],['compare',Users,'Compare Candidates'],['optimize',Sparkles,'Resume Optimizer'],['gaps',CalendarClock,'Career Gaps']];
if(!account)return <div className="auth-page"><div className="auth-card"><h1>ResumeIQ 2.0</h1><p>Secure workspace · {authMode==='login'?'Sign in':'Create account'}</p>{error&&<p className="error">{error}</p>}<form onSubmit={e=>{e.preventDefault();authenticate()}}>{authMode==='register'&&<><label htmlFor="signup-name">Name</label><input id="signup-name" autoComplete="name" required maxLength={100} value={authName} onChange={e=>setAuthName(e.target.value)}/></>}<label htmlFor="account-email">Email</label><input id="account-email" type="email" autoComplete="email" required value={authEmail} onChange={e=>setAuthEmail(e.target.value)}/><label htmlFor="account-password">Password (12+ characters)</label><input id="account-password" autoComplete={authMode==='register'?'new-password':'current-password'} type="password" minLength={12} required value={authPassword} onChange={e=>setAuthPassword(e.target.value)}/><button className="primary" disabled={busy||(authMode==='register'&&!authName.trim())}>{busy?'Please wait...':authMode==='login'?'Sign in':'Create account'}</button></form><button className="secondary" onClick={()=>setAuthMode(authMode==='login'?'register':'login')}>{authMode==='login'?'Create an account':'Already registered? Sign in'}</button></div></div>;
return <div className="app"><aside className="sidebar"><div className="brand"><div className="brand-icon"><FileText size={24}/></div><div><b>ResumeIQ</b><small>Matcher & Optimizer 2.0</small></div></div><p className="nav-label">WORKSPACE</p><nav>{tabs.map(([key,Icon,label])=><button key={key} className={tab===key?'active':''} onClick={()=>{setTab(key);setError('')}}><Icon size={19}/>{label}</button>)}</nav><div className="sidebar-bottom"><ShieldCheck size={20}/><div><b>Evidence-first AI</b><p>No fabricated experience or skills. You approve every change.</p></div></div></aside><main><header><div><span className="eyebrow">AI RESUME INTELLIGENCE</span><h1>{tabs.find(t=>t[0]===tab)[2]}</h1><p className="subtitle">{tab==='generate'?'Create a resume from your confirmed details.':tab==='match'?'Understand how your resume aligns with a target job.':tab==='compare'?'Compare two candidates using the same job description.':tab==='optimize'?'Refine your resume while keeping every claim accurate.':'Identify unexplained periods and document genuine activities.'}</p></div><ProfileMenu email={account} displayName={displayName} onSave={saveDisplayName} onSignOut={signOut}/></header>{error&&<div className="error" role="alert">{error}</div>}
{tab==='generate'&&<Generator onUse={(text,target)=>{setResume(text);setDraft(text);setJd(target);setRewrites([]);setResult(null);setTailoring(null);setTab('optimize')}}/>}{tab==='match'&&<><div className="two-col"><FileField label="Candidate resume" value={resume} onChange={setResume}/><FileField label="Job description" value={jd} onChange={setJd}/></div><button className="primary" disabled={busy||!resume.trim()||!jd.trim()} onClick={analyzeAndTailor}>{busy?'Analyzing...':'Analyze and tailor resume'} <ScanSearch size={17}/></button><Score data={result?.inputResume === resume && result?.inputJd === jd ? result : null}/><TailoringReview tailoring={matchTailoring} onConfirm={confirmTailoredSkill} onOpen={()=>{setDraft(matchTailoring.draft);setRewrites([]);setTab('optimize')}}/>{matchTailoring&&<PortfolioProjects key={jd} jd={jd} facts={matchTailoring.draft} onAddPlan={idea=>setTailoring(current=>({...current,draft:appendPlannedProject(current.draft,idea)}))} onAdd={(title, details, month)=>setTailoring(current=>({...current,draft:appendCompletedProject(current.draft,title,details,month)}))}/>}</>}
{tab==='compare'&&<><div className="two-col"><FileField label="Candidate A resume" value={resume} onChange={setResume}/><FileField label="Candidate B resume" value={other} onChange={setOther}/></div><FileField label="Shared job description" value={jd} onChange={setJd}/><button className="primary" disabled={busy||!resume.trim()||!other.trim()||!jd.trim()} onClick={()=>run(async()=>setComparison(await post('/compare',{candidate_a:resume,candidate_b:other,jd})))}>{busy?'Comparing...':'Compare candidates'} <Users size={17}/></button>{comparison&&<><p className="note">{comparison.disclaimer}</p><div className="two-col"><div><h2>Candidate A</h2><Score data={comparison.candidate_a}/></div><div><h2>Candidate B</h2><Score data={comparison.candidate_b}/></div></div></>}</>}
{tab==='optimize'&&<><div className="two-col"><FileField label="Original resume" value={resume} onChange={v=>{setResume(v);if(!draft)setDraft(v)}}/><FileField label="Target job description (optional for editing)" value={jd} onChange={setJd}/></div><button className="secondary" onClick={()=>{setDraft(tailorExistingResume(resume, '').draft);setTailoring(null);setRewrites([]);setError('')}} disabled={!resume.trim()}>Load resume into editor</button>{(draft.trim()||resume.trim())&&<button className="primary" disabled={busy} onClick={optimizeCurrentDraft}>Structure and tailor current draft</button>}{jd.trim()&&resume.trim()&&<button className="secondary" disabled={busy} onClick={()=>run(async()=>{const text=optimizeCurrentDraft();setRewrites((await post('/rewrite',{resume:text,jd})).suggestions)})}>Generate AI-assisted rewrites</button>}{rewrites.length>0&&<section className="tips"><h3>Review suggested line edits</h3>{rewrites.map((item,i)=><div className="suggestion" key={i}><p><b>Original (line {item.line}):</b> {item.original}</p><p><b>Suggested:</b> {item.suggested}</p><small>JD overlap: {item.matched_requirements.join(', ')}</small><div><button className="secondary" onClick={()=>approveRewrite(item)}>Approve and apply</button><button className="secondary" onClick={()=>setRewrites(rewrites.filter(x=>x!==item))}>Reject</button></div></div>)}</section>}{jd.trim()&&resume.trim()&&<button className="secondary" onClick={()=>run(async()=>setResult(await post('/match',{resume,jd})))}>Get evidence-based suggestions</button>}{result&&<section className="tips"><h3>Suggested improvements</h3>{result.suggestions.map((x,i)=><p key={i}>{x}</p>)}</section>}<TailoringReview tailoring={matchTailoring} onConfirm={confirmTailoredSkill}/>{draft.trim()&&<PortfolioProjects key={jd} jd={jd} facts={draft} onAddPlan={idea=>{setDraft(current=>appendPlannedProject(current,idea));setRewrites([])}} onAdd={(title, details, month)=>{setDraft(current=>appendCompletedProject(current,title,details,month));setRewrites([])}}/>}<div className="resume-editor-layout"><div className="field"><label htmlFor="optimized-resume">Editable resume — review and approve all changes</label><textarea id="optimized-resume" rows={17} value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Load your resume, then edit the content here..."/></div>{draft.trim()&&<ResumePreview text={draft}/>}</div><p className="note">Review your skills and experience before exporting. Both downloads use the classic single-column layout.</p><div className="actions"><button className="primary" disabled={!draft.trim()} onClick={()=>exportAs('docx')}><Download size={17}/> Export DOCX</button><button className="secondary" disabled={!draft.trim()} onClick={()=>exportAs('pdf')}><Download size={17}/> Export PDF</button></div></>}
{tab==='gaps'&&<><div className="panel"><h3>Employment timeline</h3><p className="muted">Enter genuine employment dates (YYYY-MM). Blank end date means currently employed.</p>{roles.map((r,i)=><div className="role" key={i}><input aria-label={'Role '+(i+1)} placeholder="Role title" value={r.title} onChange={e=>setRoles(roles.map((x,j)=>i===j?{...x,title:e.target.value}:x))}/><input aria-label="Start month" type="month" value={r.start} onChange={e=>setRoles(roles.map((x,j)=>i===j?{...x,start:e.target.value}:x))}/><input aria-label="End month" type="month" value={r.end} onChange={e=>setRoles(roles.map((x,j)=>i===j?{...x,end:e.target.value}:x))}/><button className="remove" aria-label="Remove role" onClick={()=>setRoles(roles.filter((_,j)=>i!==j))}>×</button></div>)}<button className="secondary" onClick={()=>setRoles([...roles,{title:'',start:'',end:''}])}>+ Add role</button> <button className="primary" disabled={busy} onClick={()=>run(async()=>setGaps((await post('/gaps',{roles})).gaps))}>Check timeline</button></div>{gaps&&<div className="panel"><h3>{gaps.length?'Periods to clarify':'No gaps found between these roles'}</h3>{gaps.map((g,i)=><div className="gap" key={i}><b>{g.start} to {g.end} · {g.months} month(s)</b><p>{g.prompt}</p><textarea rows={3} placeholder="Enter your truthful explanation for your own records..."/></div>)}</div>}</>}
<footer>Privacy: raw documents are processed in memory; analysis summaries are stored in your account. Use only with consent. Scores are estimates, not hiring decisions.</footer></main></div>}
createRoot(document.getElementById('root')).render(<App/>);
