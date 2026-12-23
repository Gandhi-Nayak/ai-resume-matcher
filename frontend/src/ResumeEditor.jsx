import {useId, useState} from 'react';
import {editableResumeSections, updateResumeSection} from './resume-draft.js';

const standardSections = {
  header: 'Contact and headline',
  'PROFESSIONAL SUMMARY': 'Professional summary',
  SKILLS: 'Skills',
  EXPERIENCE: 'Experience',
  PROJECTS: 'Projects',
  EDUCATION: 'Education',
  CERTIFICATIONS: 'Certifications',
};

function SectionField({heading, label, content, onChange}) {
  const id = useId();
  const [editing, setEditing] = useState(null);
  return <details className="resume-section-field" open={heading === 'header' ? true : undefined}>
    <summary>{label}</summary>
    <label htmlFor={id}>{label} text</label>
    <textarea id={id} rows={heading === 'header' ? 4 : 5} value={editing ?? content}
      onFocus={()=>setEditing(content)} onBlur={()=>setEditing(null)}
      onChange={event=>{
        const value = event.target.value;
        setEditing(value);
        onChange(value);
      }}/>
  </details>;
}

export default function ResumeEditor({draft, onChange}) {
  const sections = new Map(editableResumeSections(draft));
  const headings = [...new Set([...Object.keys(standardSections), ...sections.keys()])];
  const changeSection = (heading, content) => onChange(updateResumeSection(draft, heading, content));
  return <div className="resume-section-editor">
    {draft.trim() && headings.map(heading=><SectionField key={heading} heading={heading}
      label={standardSections[heading] ?? heading} content={sections.get(heading) ?? ''}
      onChange={content=>changeSection(heading,content)}/>)}
    <details open={!draft.trim() ? true : undefined}>
      <summary>Edit full resume text</summary>
      <div className="field">
        <label htmlFor="optimized-resume">Editable resume</label>
        <textarea id="optimized-resume" rows={17} value={draft} onChange={event=>onChange(event.target.value)}
          placeholder="Load your resume, then edit the content here…"/>
      </div>
    </details>
  </div>;
}

const templates = [
  ['classic', 'Classic'], ['compact', 'Compact'], ['early-career', 'Early career'],
  ['editorial', 'Editorial serif'], ['slate', 'Slate sans'],
];

export function TemplateGallery({value, onChange}) {
  return <fieldset className="resume-template-gallery">
    <legend>Resume template</legend>
    {templates.map(([key,label])=><label key={key} className={`resume-template-option resume-template-option--${key}`}>
      <input type="radio" name="resume-template" value={key} checked={value === key} onChange={()=>onChange(key)}/>
      <span className="resume-template-swatch" aria-hidden="true"><b>Alex Morgan</b><i/><i/><i/></span>
      <span>{label}</span>
    </label>)}
  </fieldset>;
}
