import React, {useEffect, useState} from 'react';
import {skillName} from './resume-draft.js';

const statuses = ['draft', 'applied', 'interviewing', 'offer', 'closed'];
const initialApplication = {title: '', company: '', role: '', status: 'draft', interview_date: ''};
const applicationPayload = data => ({
  title: data.title.trim(), company: data.company.trim(), role: data.role.trim(),
  status: data.status, interview_date: data.interview_date || null,
});

function ApplicationFields({data, onChange}) {
  function field(key) {
    return {value: data[key] ?? '', onChange: event => onChange({...data, [key]: event.target.value})};
  }
  return <div className="two-col">
    <label>Resume title<input required maxLength={120} {...field('title')}/></label>
    <label>Company<input maxLength={120} {...field('company')}/></label>
    <label>Target role<input maxLength={120} {...field('role')}/></label>
    <label>Application status<select {...field('status')}>{statuses.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
    <label>Interview date<input type="date" {...field('interview_date')}/></label>
  </div>;
}

export function SaveResume({text, jd, request, activeId, onSaved}) {
  const [open, setOpen] = useState(false);
  const [folders, setFolders] = useState([]);
  const [folder, setFolder] = useState('');
  const [details, setDetails] = useState(initialApplication);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function show() {
    setOpen(true);
    setMessage('');
    setError('');
    try {
      const saved = await request('/resumes');
      setFolders(saved);
      setFolder(saved.some(item => item.id === activeId) ? String(activeId) : '');
    } catch (err) {
      setError(err.message);
    }
  }
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (folder) {
        await request(`/resumes/${folder}/versions`, 'POST', {text, job_description: jd});
        onSaved(Number(folder));
      } else {
        const saved = await request('/resumes', 'POST', {...applicationPayload(details), text, job_description: jd});
        onSaved(saved.id);
      }
      setOpen(false);
      setMessage('Resume version saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <section className="panel workspace-panel">
    {!open && <button className="secondary" disabled={!text.trim()} type="button" onClick={show}>Save resume version</button>}
    {message && <p role="status">{message}</p>}
    {open && <form className="field" onSubmit={save}>
      <label>Save to<select value={folder} onChange={event => setFolder(event.target.value)}>
        <option value="">New resume or job application</option>
        {folders.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select></label>
      {!folder && <ApplicationFields data={details} onChange={setDetails}/>}
      <p className="muted">Saving stores this version and its job description in your account.</p>
      <div className="actions"><button className="primary" disabled={busy||!text.trim()}>Save version</button>
        <button type="button" className="secondary" onClick={()=>setOpen(false)}>Cancel</button></div>
    </form>}
    {error && <p role="alert" className="error">{error}</p>}
  </section>;
}

export function ResumeWorkspace({request, onRestore, mode}) {
  const [folders, setFolders] = useState([]);
  const [history, setHistory] = useState([]);
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState('');
  const [selected, setSelected] = useState(null);
  const [versions, setVersions] = useState([]);
  const [compared, setCompared] = useState([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.all([request('/resumes'), request('/history')]).then(([saved, scores]) => {
      if (active) {setFolders(saved); setHistory(scores);}
    }).catch(err => {if (active) setError(err.message)});
    return () => {active = false};
  }, []);
  async function run(action) {
    setBusy(true);
    setError('');
    setMessage('');
    try {await action()} catch (err) {setError(err.message)} finally {setBusy(false)}
  }
  function open(folder) {
    run(async () => {
      const data = await request(`/resumes/${folder.id}/versions`);
      setSelected(folder);
      setVersions(data);
      setCompared([]);
    });
  }
  function update(event) {
    event.preventDefault();
    run(async () => {
      const updated = await request(`/resumes/${selected.id}/application`, 'POST', applicationPayload(selected));
      setFolders(current => current.map(item => item.id === updated.id ? {...item, ...updated} : item));
      setSelected(updated);
      setMessage('Application details saved.');
    });
  }
  function remove(folder) {
    if (!window.confirm(`Delete “${folder.title}” and all its versions?`)) return;
    run(async () => {
      await request(`/resumes/${folder.id}`, 'DELETE');
      setFolders(current => current.filter(item => item.id !== folder.id));
      if (selected?.id === folder.id) {setSelected(null); setVersions([]); setCompared([])}
    });
  }
  const shown = folders.filter(item => (!stage || item.status===stage) &&
    [item.title,item.company,item.role].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    {error && <p role="alert" className="error">{error}</p>}
    {message && <p role="status">{message}</p>}
    <section className="panel">
      {folders.length > 0 && <div className="workspace-filters">
        <label>Search {mode==='applications'?'applications':'resumes'}<input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Title, company or role"/></label>
        {mode==='applications'&&<label>Filter by status<select value={stage} onChange={event=>setStage(event.target.value)}><option value="">All statuses</option>{statuses.map(item=><option key={item}>{item}</option>)}</select></label>}
      </div>}
      {shown.length ? <ul className="workspace-list">{shown.map(folder => <li key={folder.id}>
        <div><strong>{folder.title}</strong><p>{[folder.company, folder.role, mode === 'applications' ? folder.status : `${folder.version_count} version(s)`, folder.interview_date && `Interview ${folder.interview_date}`].filter(Boolean).join(' · ')}</p></div>
        <div className="actions">
          <button className="secondary" disabled={busy} onClick={()=>open(folder)}>{mode === 'applications' ? 'Manage application' : 'View versions'}</button>
          <button className="secondary" disabled={busy} onClick={()=>remove(folder)}>Delete</button>
        </div>
      </li>)}</ul> : <p>{folders.length?'No results match these filters.':'Save a resume version from the optimizer to start your workspace.'}</p>}
    </section>
    {selected && <section className="panel workspace-panel">
      <h3>{selected.title}</h3>
      {mode === 'applications' && <form className="field" onSubmit={update}>
        <ApplicationFields data={selected} onChange={setSelected}/>
        <button className="primary" disabled={busy}>Save application details</button>
      </form>}
      <h4>Resume versions</h4>
      {versions.length > 1 && <p>Select two versions to compare.</p>}
      <ul className="workspace-list">{versions.map(version => <li key={version.id}>
        <label><input type="checkbox" checked={compared.includes(version.id)} disabled={compared.length===2&&!compared.includes(version.id)} onChange={event=>setCompared(current=>event.target.checked?[...current,version.id]:current.filter(id=>id!==version.id))}/> {new Date(version.created_at).toLocaleString()}</label>
        <button className="secondary" onClick={()=>onRestore(version, selected.id)}>Open in optimizer</button>
      </li>)}</ul>
      {compared.length === 2 && <div className="two-col">{compared.map((id,index)=>
        <label key={id}>Version {index+1}<textarea rows={12} readOnly value={versions.find(item=>item.id===id)?.text??''}/></label>)}</div>}
    </section>}
    {mode === 'library' && <section className="panel workspace-panel"><h3>Match history</h3>
      {history.length ? <ul className="workspace-list">{history.map(item => <li key={item.id}>
        <span>{item.score}% match · {new Date(item.created_at).toLocaleString()}</span>
        <button className="secondary" disabled={busy} onClick={()=>{
          if (!window.confirm('Delete this match from your history?')) return;
          run(async()=>{await request(`/history/${item.id}`,'DELETE');setHistory(current=>current.filter(row=>row.id!==item.id));});
        }}>Delete match</button>
      </li>)}</ul> : <p>No saved match results yet.</p>}
    </section>}
  </>;
}

export function MatchComparison({comparison, before, onCompare, busy}) {
  if (!before) return null;
  return <section className="panel workspace-panel">
    <div className="actions"><h3>Before and after</h3><button className="secondary" disabled={busy} onClick={onCompare}>Recalculate draft match</button></div>
    {comparison ? <>
      <p><strong>Original {before.score}%</strong> · <strong>Current draft {comparison.score}%</strong></p>
      <ul className="workspace-list">{comparison.requirement_evidence.map(row => {
        const status = before.requirement_evidence.find(item => item.requirement===row.requirement)?.status;
        const original = before.requirement_evidence.find(item=>item.requirement===row.requirement)?.resume_excerpt;
        const nextStep = row.status==='listed' ? 'Add an example of where you used it.'
          : row.status==='missing' ? 'Confirm it if you have experience, or leave it as a gap.' : 'Review the supporting line.';
        return <li key={row.requirement}>
          <div><strong>{skillName(row.requirement)}</strong> · <span>{status || 'missing'} → {row.status}</span><p>{nextStep}</p>
            {(original||row.resume_excerpt)&&<details><summary>Compare evidence</summary>
              <p><strong>Original</strong> · {original||'No evidence'}</p>
              <p><strong>Draft</strong> · {row.resume_excerpt||'No evidence'}</p>
            </details>}
          </div>
        </li>;
      })}</ul>
    </> : <p>Compare the draft with the original analysis using the same job description.</p>}
  </section>;
}
