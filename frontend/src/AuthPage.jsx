import React, {useRef, useState} from 'react';
import {ArrowLeft, ArrowRight, BriefcaseBusiness, Check, FileText, ScanSearch, ShieldCheck} from 'lucide-react';
import PasswordField from './PasswordField.jsx';
import './auth-page.css';

const rememberedEmailKey = 'resumeiq_remembered_email';
const views = {
  login: {title: 'Welcome back', subtitle: 'Sign in to pick up where you left off.', action: 'Sign in'},
  register: {title: 'Create your account', subtitle: 'Build, tailor and save a resume for each role.', action: 'Create account'},
  recover: {title: 'Choose a new password', subtitle: 'Enter the one-time recovery code you saved from your profile.', action: 'Reset password'},
};

function rememberedEmail() {
  try {return localStorage.getItem(rememberedEmailKey) || ''} catch {return ''}
}

function rememberEmail(value) {
  try {
    if (value) localStorage.setItem(rememberedEmailKey, value);
    else localStorage.removeItem(rememberedEmailKey);
  } catch {
    // Authentication still works with browser storage restricted.
  }
}

export default function AuthPage({post, onAuthenticated}) {
  const [email, setEmail] = useState(rememberedEmail);
  const [remember, setRemember] = useState(() => Boolean(rememberedEmail()));
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [mode, setMode] = useState('login');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const view = views[mode];

  function changeMode(next) {
    setMode(next);
    setPassword('');
    setCode('');
    setError('');
    setNotice('');
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const credentials = {email: email.trim(), password};
      if (mode === 'recover') {
        await post('/auth/reset-password', {...credentials, recovery_code: code.trim()});
        changeMode('login');
        setNotice('Password reset. Sign in with your new password.');
      } else {
        const account = await post(`/auth/${mode}`, mode === 'register'
          ? {...credentials, display_name: name.trim()} : credentials);
        rememberEmail(remember ? account.email : '');
        onAuthenticated(account);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <main className="auth-screen">
    <section className="auth-showcase" aria-label="About ResumeIQ">
      <div className="auth-brand"><span><FileText size={23} aria-hidden="true"/></span>ResumeIQ</div>
      <div className="auth-showcase-content">
        <h2>A resume for<br/>your next move.</h2>
        <p>Match your experience to a job, refine the evidence, and keep a resume version for every application.</p>
        <div className="auth-document" aria-hidden="true">
          <div className="auth-document-heading"><div><strong>Tailored resume</strong><small>Data Analyst</small></div><span><FileText size={18}/></span></div>
          <div className="auth-document-row"><span><ScanSearch size={16}/></span><div><b>Job match</b><small>Review the skills you can demonstrate</small></div><Check size={15}/></div>
          <div className="auth-document-row"><span><BriefcaseBusiness size={16}/></span><div><b>Application</b><small>Save your draft for the role</small></div></div>
          <div className="auth-document-lines"><i/><i/><i/></div>
        </div>
      </div>
      <div className="auth-showcase-note"><ShieldCheck size={17} aria-hidden="true"/> You review changes before exporting.</div>
    </section>
    <section className="auth-form-section" aria-labelledby="auth-title">
      <div className="auth-form-card">
        <div className="auth-brand auth-mobile-brand"><span><FileText size={23} aria-hidden="true"/></span>ResumeIQ</div>
        <h1 id="auth-title">{view.title}</h1>
        <p className="auth-description">{view.subtitle}</p>
        {notice&&<p className="auth-notice" role="status"><Check size={16} aria-hidden="true"/>{notice}</p>}
        {error&&<p className="auth-error" role="alert">{error}</p>}
        <form onSubmit={submit} aria-busy={busy}>
          <fieldset disabled={busy}>
            {mode==='register'&&<div className="auth-input"><label htmlFor="signup-name">Name</label><input id="signup-name" autoComplete="name" required maxLength={100} value={name} onChange={event=>setName(event.target.value)}/></div>}
            <div className="auth-input"><label htmlFor="account-email">Email</label><input id="account-email" type="email" autoComplete="username" required value={email} onChange={event=>setEmail(event.target.value)} placeholder="you@example.com"/></div>
            {mode==='recover'&&<div className="auth-input"><label htmlFor="auth-recovery-code">Recovery code</label><input id="auth-recovery-code" autoComplete="off" spellCheck="false" required minLength={30} maxLength={100} value={code} onChange={event=>setCode(event.target.value)}/></div>}
            <PasswordField key={mode} label={mode==='recover'?'New password':'Password'}
              autoComplete={mode==='login'?'current-password':'new-password'} value={password} onChange={event=>setPassword(event.target.value)}/>
            {mode!=='recover'&&<div className="auth-form-tools">
              <label className="auth-remember"><input type="checkbox" checked={remember} onChange={event=>{
                setRemember(event.target.checked);
                if (!event.target.checked) rememberEmail('');
              }}/> Remember my email on this device</label>
              {mode==='login'&&<button className="auth-link" type="button" onClick={()=>changeMode('recover')}>Use a recovery code</button>}
            </div>}
            <button className="auth-submit" disabled={busy||(mode==='register'&&!name.trim())}>
              {busy?'Please wait…':view.action}<ArrowRight size={17} aria-hidden="true"/>
            </button>
          </fieldset>
        </form>
        <div className="auth-switch">
          {mode==='login'&&<span>New to ResumeIQ?</span>}
          <button disabled={busy} type="button" className="auth-link" onClick={()=>changeMode(mode==='login'?'register':'login')}>
            {mode==='login'?'Create an account':<><ArrowLeft size={16} aria-hidden="true"/> Back to sign in</>}
          </button>
        </div>
      </div>
    </section>
  </main>;
}
