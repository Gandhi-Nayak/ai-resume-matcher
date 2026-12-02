import React, {useEffect, useState} from 'react';

const milestones = ['Define the scope and inputs', 'Build and test the deliverable', 'Document actual results'];

export default function PortfolioWorkspace({request, onComplete}) {
  const [projects, setProjects] = useState([]);
  const [active, setActive] = useState(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    let mounted = true;
    request('/portfolio').then(items=>{if(mounted)setProjects(items)}).catch(err=>{if(mounted)setError(err.message)});
    return ()=>{mounted = false};
  }, []);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const saved = await request(`/portfolio/${active.id}`, 'POST', active);
      setProjects(current=>current.map(item=>item.id===saved.id?saved:item));
      setStatus('Project progress saved.');
    } catch (err) {setError(err.message)} finally {setBusy(false)}
  }
  async function remove() {
    if (!window.confirm('Delete this portfolio workspace?')) return;
    setBusy(true);
    setError('');
    try {
      await request(`/portfolio/${active.id}`, 'DELETE');
      setProjects(current=>current.filter(item=>item.id!==active.id));
      setActive(null);
    } catch (err) {setError(err.message)} finally {setBusy(false)}
  }
  return <section className="panel">
    {error&&<p role="alert" className="error">{error}</p>}
    {status&&<p role="status">{status}</p>}
    {projects.length ? <ul className="workspace-list">{projects.map(project=><li key={project.id}>
      <strong>{project.title}</strong><button className="secondary" disabled={busy} onClick={()=>{setActive(project);setConfirmed(false);setStatus('')}}>Open project</button>
    </li>)}</ul> : <p>Save a project idea from JD Matching, Resume Builder, or Resume Optimizer to start here.</p>}
    {active&&<form className="field" onSubmit={save}>
      <h3>{active.title}</h3><p>{active.objective}</p>
      {milestones.map((label,index)=><label key={label}><input type="checkbox" checked={Boolean(active.milestones_done&(1<<index))} onChange={()=>setActive({...active,milestones_done:active.milestones_done^(1<<index)})}/> {label}</label>)}
      <label htmlFor="project-evidence-url">Repository or demo link</label>
      <input id="project-evidence-url" type="url" maxLength={500} value={active.evidence_url} onChange={event=>setActive({...active,evidence_url:event.target.value})}/>
      <label htmlFor="project-evidence-results">Actual results</label>
      <textarea id="project-evidence-results" rows={5} maxLength={2400} value={active.results} onChange={event=>{setActive({...active,results:event.target.value});setConfirmed(false)}}/>
      <div className="actions"><button className="primary" disabled={busy}>Save progress</button><button type="button" className="secondary" disabled={busy} onClick={remove}>Delete workspace</button></div>
      <label><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/> I completed this work and can explain the results.</label>
      <button type="button" className="secondary" disabled={busy||!confirmed||!active.results.trim()||active.milestones_done!==7} onClick={()=>onComplete(active)}>Add completed project to optimizer</button>
    </form>}
  </section>;
}
