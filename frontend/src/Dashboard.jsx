import React, {useEffect, useState} from 'react';
import {ArrowRight, ArrowUpRight, BriefcaseBusiness, CalendarClock, ChartNoAxesColumnIncreasing, FileText, FolderOpen, ScanSearch, Sparkles} from 'lucide-react';

const dateLabel = date => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {month:'short',day:'numeric',year:'numeric'});
const localDay = () => new Date().toLocaleDateString('sv-SE');

export default function Dashboard({request, onNavigate, onRestore, hasDraft}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([request('/resumes'), request('/history'), request('/portfolio')])
      .then(([resumes, matches, projects]) => {if (active) setData({resumes, matches, projects})})
      .catch(() => {if (active) setError('Your saved workspace could not be loaded.')});
    return () => {active = false};
  }, [request, retry]);

  async function openResume(resume) {
    setOpening(resume.id);
    setError('');
    try {
      const [latest] = await request(`/resumes/${resume.id}/versions`);
      if (!latest) throw new Error('This resume has no saved versions.');
      onRestore(latest, resume.id);
    } catch (err) {setError(err.message)} finally {setOpening(null)}
  }

  const applications = data?.resumes.filter(resume => !['draft','closed'].includes(resume.status));
  const interviews = applications?.filter(item => item.interview_date && item.interview_date >= localDay())
    .sort((a,b)=>a.interview_date.localeCompare(b.interview_date)).slice(0,3);
  const metrics = [
    {label:'Saved resumes', value:data?.resumes.length, icon:FileText, page:'library'},
    {label:'Active applications', value:applications?.length, icon:BriefcaseBusiness, page:'applications'},
    {label:'Latest match', value:data?.matches[0] ? `${data.matches[0].score}%` : undefined, icon:ChartNoAxesColumnIncreasing},
    {label:'Portfolio projects', value:data?.projects.length, icon:FolderOpen, page:'portfolio'},
  ];

  return <div className="overview">
    <section className="overview-hero">
      <div className="overview-hero-content">
        <h2>Tailor your next resume</h2>
        <p>See how your experience fits a job, then turn the match results into a draft you can review and export.</p>
        <div className="overview-hero-actions">
          <button className="primary" onClick={()=>onNavigate('match')}><ScanSearch size={18}/> Match a resume <ArrowRight size={16}/></button>
          <button className="overview-text-button" onClick={()=>onNavigate(hasDraft?'optimize':'generate')}>{hasDraft?'Continue editing':'Build a resume'} <ArrowUpRight size={16}/></button>
        </div>
      </div>
      <div className="overview-steps">
        <div><span><ScanSearch size={19}/></span><b>Check the fit</b><small>Resume + job description</small></div>
        <div><span><Sparkles size={19}/></span><b>Tailor your draft</b><small>Review evidence and edits</small></div>
        <div><span><FileText size={19}/></span><b>Save or export</b><small>Keep a version for each role</small></div>
      </div>
    </section>

    {error && <div className="error overview-error" role="alert"><span>{error}</span><button className="secondary" onClick={()=>{setError('');setRetry(current=>current+1)}}>Retry</button></div>}
    {!data && !error && <p className="muted overview-loading" role="status">Loading your workspace…</p>}
    <section className="overview-metrics" aria-label="Workspace activity">
      {metrics.map(({label,value,icon:Icon,page})=>{
        const Tag = page ? 'button' : 'div';
        return <Tag key={label} className="overview-metric" onClick={page?()=>onNavigate(page):undefined}>
          <span className="metric-icon"><Icon size={19}/></span>{page&&<ArrowUpRight size={15} className="metric-arrow" aria-hidden="true"/>}
          <strong>{value??'—'}</strong><span>{label}</span>
        </Tag>;
      })}
    </section>
    <div className="overview-columns">
      <section className="overview-card">
        <div className="overview-card-heading"><h2>Recently saved</h2><button className="overview-link" onClick={()=>onNavigate('library')}>View library <ArrowRight size={15}/></button></div>
        {data && (data.resumes.length ? <ul className="overview-list">
          {data.resumes.slice(0,4).map(item=><li key={item.id}>
            <span className="overview-item-icon"><FileText size={17}/></span><div><strong>{item.title}</strong><small>{[item.company,item.role,`${item.version_count} ${item.version_count===1?'version':'versions'}`].filter(Boolean).join(' · ')}</small></div>
            <button className="overview-link" disabled={opening!==null} onClick={()=>openResume(item)} aria-label={`Open latest version of ${item.title}`}>{opening===item.id?'Opening…':'Open'} <ArrowUpRight size={15}/></button>
          </li>)}
        </ul>:<p className="overview-empty">Save a resume version from the optimizer and it will appear here.</p>)}
      </section>
      <section className="overview-card">
        <div className="overview-card-heading"><h2>Upcoming interviews</h2><button className="overview-link" onClick={()=>onNavigate('applications')}>Applications <ArrowRight size={15}/></button></div>
        {data && (interviews.length ? <ul className="overview-list">
          {interviews.map(item=><li key={item.id}><span className="overview-item-icon"><CalendarClock size={17}/></span><div><strong>{item.role||item.title}</strong><small>{[item.company,dateLabel(item.interview_date)].filter(Boolean).join(' · ')}</small></div></li>)}
        </ul>:<p className="overview-empty">Add an interview date to an active application to see it here.</p>)}
      </section>
    </div>
  </div>;
}
