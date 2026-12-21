import React, {useId, useState} from 'react';
import {addProjectSkill, candidateSkills, completedProjectHeadings, skillName} from './resume-draft.js';

export default function ProjectSkillForm({draft, suggestedSkills = [], onApply}) {
  const id = useId();
  const [skill, setSkill] = useState('');
  const [project, setProject] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [contribution, setContribution] = useState('');
  const [status, setStatus] = useState('');
  const headings = completedProjectHeadings(draft);
  const destination = headings.length ? project : 'new';
  const skills = [...new Set([...suggestedSkills, ...candidateSkills(draft).map(skillName)])];

  function submit(event) {
    event.preventDefault();
    if (!skill.trim() || !contribution.trim() || !destination) return;
    const text = addProjectSkill(draft,{skill,project:destination,newTitle,contribution});
    if (text === draft) {
      setStatus('This contribution is already listed, or the selected project could not be found.');
      return;
    }
    onApply(text,skill.trim());
    setContribution('');
    setStatus('Skill and hands-on evidence added to the draft.');
  }

  return <details className="panel workspace-panel">
    <summary>Show a skill in a project</summary>
    <p>Choose a completed project and describe what you built or did with the skill.</p>
    <form onSubmit={submit} className="field">
      <label htmlFor={`${id}-skill`}>Skill used</label>
      <input id={`${id}-skill`} list={`${id}-skills`} value={skill} required maxLength={80} onChange={event=>setSkill(event.target.value)}/>
      <datalist id={`${id}-skills`}>{skills.map(name=><option key={name} value={name}/>)}</datalist>
      {headings.length>0&&<><label htmlFor={`${id}-project`}>Completed project</label>
        <select id={`${id}-project`} required value={project} onChange={event=>setProject(event.target.value)}>
          <option value="">Choose a project</option>
          {headings.map(({index,title})=><option key={index} value={index}>{title}</option>)}
          <option value="new">Add a completed project</option>
        </select></>}
      {destination==='new'&&<><label htmlFor={`${id}-title`}>Completed project name</label>
        <input id={`${id}-title`} value={newTitle} required maxLength={120} onChange={event=>setNewTitle(event.target.value)}/></>}
      <label htmlFor={`${id}-contribution`}>What did you do with this skill?</label>
      <textarea id={`${id}-contribution`} value={contribution} required rows={3} maxLength={475} onChange={event=>setContribution(event.target.value)} placeholder="Example: Automated deployment checks for a staging environment."/>
      {status&&<p role="status">{status}</p>}
      <button className="primary" type="submit">Add project evidence</button>
    </form>
  </details>;
}
