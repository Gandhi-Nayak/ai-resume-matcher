import React, {useEffect, useRef, useState} from 'react';
import {hasPlannedProject} from './resume-draft.js';
import {recommendProjects} from './portfolio-plans.js';

export default function PortfolioProjects({role = '', jd, facts, onAddPlan, onAdd, onTrack}) {
  const [weeks, setWeeks] = useState(2);
  const [ideas, setIdeas] = useState([]);
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState(null);
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [completedMonth, setCompletedMonth] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState('');
  const [tracking, setTracking] = useState('');
  const [tracked, setTracked] = useState([]);
  const worker = useRef(null);

  useEffect(() => () => worker.current?.terminate(), []);

  function generateIdeas() {
    setIdeas([]);
    setSelected(null);
    setMessage('');
    setStatus('Loading AI model…');
    const input = {mode: 'portfolio', role: role.trim(), jd: jd.trim(), facts, weeks};
    function fallback() {
      worker.current?.terminate();
      worker.current = null;
      setIdeas(recommendProjects(input, new Map()));
      setStatus('');
      setMessage('The local model was unavailable. These briefs were matched using role and skill keywords.');
    }
    try {
      worker.current ??= new Worker(new URL('./resume-ai.worker.js', import.meta.url), {type: 'module'});
      worker.current.onerror = fallback;
      worker.current.onmessage = ({data}) => {
        if (data.error) {
          fallback();
        } else if (data.ideas) {
          setIdeas(data.ideas);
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

  async function track(idea) {
    setTracking(idea.title);
    setMessage('');
    try {
      await onTrack(idea);
      setTracked(current=>[...current,idea.title]);
      setMessage('Project saved in Portfolio Workspace.');
    } catch (error) {setMessage(error.message)} finally {setTracking('')}
  }

  function choose(idea) {
    setSelected(idea.title);
    setTitle(idea.title);
    setDetails('');
    setCompletedMonth('');
    setConfirmed(false);
    setMessage('');
  }

  function addProject(event) {
    event.preventDefault();
    if (!confirmed || !title.trim() || !details.trim()) return;
    onAdd(title.trim(), details.trim(), completedMonth);
    setMessage('Completed project added to your resume draft.');
    setSelected(null);
  }

  const now = new Date();
  const latestMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  return <section className="panel portfolio-planner">
    <h3>Portfolio project ideas</h3>
    <p>Find projects you can build independently. Add a ready-to-use plan, or record work you have completed.</p>
    <div className="actions">
      <label htmlFor="portfolio-weeks">Time available</label>
      <select id="portfolio-weeks" value={weeks} disabled={Boolean(status)} onChange={event => {
        setWeeks(Number(event.target.value));
        setIdeas([]);
        setSelected(null);
        setMessage('');
      }}>
        <option value={1}>1 week</option>
        <option value={2}>2 weeks</option>
        <option value={4}>4 weeks</option>
      </select>
      <button type="button" className="primary" disabled={Boolean(status)} onClick={generateIdeas}>Find project ideas</button>
    </div>
    {status && <p role="status">{status}</p>}
    {message && <p role="status">{message}</p>}
    {ideas.length > 0 && <div className="portfolio-ideas">
      {ideas.map(idea => <article key={idea.title} className="suggestion">
        <h4>{idea.title}</h4>
        <p>{idea.core}</p>
        <p><strong>{weeks === 1 ? '1 week' : `${weeks} weeks`}</strong> · {idea.scope}</p>
        <p><strong>Deliverables</strong> · {idea.output}</p>
        {idea.known.length > 0 && <p><strong>Skills from your resume</strong> · {idea.known.join(', ')}</p>}
        {idea.practice.length > 0 && <p><strong>Job skills to practice</strong> · {idea.practice.join(', ')}</p>}
        <div className="actions">
          <a href={idea.source} target="_blank" rel="noreferrer">{idea.sourceLabel}</a>
          <button className="primary" type="button" disabled={hasPlannedProject(facts, idea.title)} onClick={() => {
            onAddPlan(idea);
            setMessage('Project plan added under Proposed Portfolio Projects.');
          }}>{hasPlannedProject(facts, idea.title) ? 'Plan added' : 'Add project plan to resume'}</button>
          <button className="secondary" type="button" onClick={() => choose(idea)}>Record completed project</button>
          {onTrack&&<button className="secondary" type="button" disabled={Boolean(tracking)||tracked.includes(idea.title)} onClick={()=>track(idea)}>{tracked.includes(idea.title)?'Project saved':'Track project'}</button>}
        </div>
        {selected === idea.title && <form onSubmit={addProject} className="field">
          <label htmlFor="portfolio-project-title">Project title</label>
          <input id="portfolio-project-title" maxLength={140} required value={title} onChange={event => setTitle(event.target.value)}/>
          <label htmlFor="portfolio-completed-month">Actual completion month (optional)</label>
          <input type="month" id="portfolio-completed-month" max={latestMonth} value={completedMonth} onChange={event => setCompletedMonth(event.target.value)}/>
          <label htmlFor="portfolio-project-details">What you built, tools used, and results</label>
          <textarea id="portfolio-project-details" required rows={4} maxLength={2400} value={details} onChange={event => setDetails(event.target.value)}/>
          <label><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/> I completed this work and can explain these results.</label>
          <button type="submit" className="primary" disabled={!confirmed || !title.trim() || !details.trim()}>Add completed project to resume</button>
        </form>}
      </article>)}
    </div>}
  </section>;
}
