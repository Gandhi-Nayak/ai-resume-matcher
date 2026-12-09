import React, {useEffect, useRef, useState} from 'react';
import {MessageSquareText, Send, Sparkles} from 'lucide-react';
import {readInstructions} from './resume-instructions.js';
import {reviseResumeFromPrompt} from './resume-draft.js';

const examples = ['Put my skills first', 'Use 2 bullets per entry', 'Tailor the draft to the job description'];

export default function ResumeChat({draft, jd, onApply}) {
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState([]);
  const [proposal, setProposal] = useState(null);
  const [status, setStatus] = useState('');
  const worker = useRef(null);
  const field = useRef(null);
  const feed = useRef(null);
  const pending = useRef(null);
  const timeout = useRef(null);

  useEffect(() => () => {clearTimeout(timeout.current);worker.current?.terminate()}, []);
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [messages, status]);

  function respond(revision, input) {
    setStatus('');
    clearTimeout(timeout.current);
    pending.current = null;
    setMessages(current => [...current, {speaker:'Assistant', text:revision.message}]);
    if (revision.draft) setProposal({before:input.draft, after:revision.draft, jd:input.jd});
  }
  function useLocalRules() {
    const input = pending.current;
    if (!input) return;
    worker.current?.terminate();
    worker.current = null;
    respond(reviseResumeFromPrompt(input), input);
  }
  function send(event) {
    event.preventDefault();
    const instruction = prompt.trim();
    if (!instruction || pending.current) return;
    const input = {mode:'revise', prompt:instruction, draft, jd};
    pending.current = input;
    setProposal(null);
    setPrompt('');
    setMessages(current => [...current, {speaker:'You', text:instruction}]);
    if (!readInstructions(instruction).focus) {
      respond(reviseResumeFromPrompt(input), input);
      return;
    }
    setStatus('Reviewing your draft…');
    timeout.current = setTimeout(useLocalRules, 25000);
    try {
      worker.current ??= new Worker(new URL('./resume-ai.worker.js', import.meta.url), {type:'module'});
      worker.current.onerror = useLocalRules;
      worker.current.onmessage = ({data}) => {
        if (pending.current !== input) return;
        if (data.error) useLocalRules();
        else if (data.revision) respond(data.revision, input);
        else setStatus(data.status);
      };
      worker.current.postMessage(input);
    } catch {useLocalRules();}
  }
  const stale = proposal && (proposal.before !== draft || proposal.jd !== jd);

  return <section className="panel resume-chat" aria-labelledby="resume-chat-title">
    <div className="resume-chat-heading"><span><MessageSquareText size={20} aria-hidden="true"/></span><div>
      <h3 id="resume-chat-title">Resume assistant</h3>
      <p>Ask for a change to the current draft and review it before applying.</p>
    </div></div>
    <div className="resume-chat-feed" role="log" aria-label="Resume chat messages" ref={feed}>
      {messages.map(({speaker,text},index)=><div key={index} className={`resume-chat-message resume-chat-message--${speaker==='You'?'user':'assistant'}`}>
        <strong>{speaker}</strong><p>{text}</p>
      </div>)}
      {!messages.length && <p className="muted">Try moving a section, shortening bullets, or emphasizing a skill you already use.</p>}
    </div>
    {status&&<div className="resume-chat-status"><small role="status">{status}</small><button type="button" className="secondary" onClick={useLocalRules}>Continue without model</button></div>}
    {proposal&&<div className="resume-chat-proposal">
      <h4>Proposed changes</h4>
      <div className="two-col">
        <label>Current version<textarea rows={7} readOnly value={proposal.before}/></label>
        <label>Proposed version<textarea rows={7} readOnly value={proposal.after}/></label>
      </div>
      {stale&&<p role="status">The draft or job description changed since this proposal. Send the instruction again to review a fresh version.</p>}
      <div className="actions">
        <button type="button" className="primary" disabled={stale} onClick={()=>{
          onApply(proposal.after);
          setProposal(null);
          setMessages(current=>[...current,{speaker:'Assistant',text:'Changes applied to your draft.'}]);
        }}>Apply changes</button>
        <button type="button" className="secondary" onClick={()=>setProposal(null)}>Discard proposal</button>
      </div>
    </div>}
    <div className="resume-chat-suggestions">{examples.map(example=><button key={example} type="button" className="secondary" disabled={Boolean(status)} onClick={()=>{setPrompt(example);field.current?.focus()}}>{example}</button>)}</div>
    <form className="resume-chat-form" onSubmit={send}>
      <label htmlFor="resume-chat-prompt">Your instruction</label>
      <textarea id="resume-chat-prompt" ref={field} rows={2} maxLength={1000} value={prompt} onChange={event=>setPrompt(event.target.value)}
        placeholder="For example, emphasize SQL and put projects first."/>
      <button className="primary" disabled={!prompt.trim()||Boolean(status)}><Send size={16} aria-hidden="true"/> Send instruction</button>
      <small><Sparkles size={13} aria-hidden="true"/> Runs in your browser</small>
    </form>
  </section>;
}
