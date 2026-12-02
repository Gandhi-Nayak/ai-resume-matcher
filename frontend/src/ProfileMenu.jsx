import React, {useEffect, useRef, useState} from 'react';
import {ChevronDown, KeyRound, LogOut, Settings, UserRound} from 'lucide-react';

export default function ProfileMenu({email, displayName, onSave, onSignOut, onRecovery}) {
  const menu = useRef(null);
  const trigger = useRef(null);
  const nameInput = useRef(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryError, setRecoveryError] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  async function createCode(event) {
    event.preventDefault();
    setRecoveryBusy(true);
    setRecoveryError('');
    try {
      const data = await onRecovery(recoveryPassword);
      if (menu.current?.open) setRecoveryCode(data.recovery_code);
      setRecoveryPassword('');
    } catch (err) {
      setRecoveryError(err.message);
    } finally {
      setRecoveryBusy(false);
    }
  }
  const initials = displayName.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0] ?? '').join('').toUpperCase();

  useEffect(() => {
    function closeOutside(event) {
      if (menu.current?.open && !menu.current.contains(event.target)) menu.current.open = false;
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);

  useEffect(() => {
    if (editing) nameInput.current?.focus();
  }, [editing]);

  async function save(event) {
    event.preventDefault();
    if (saving || !name.trim()) return;
    setSaving(true);
    setError('');
    try {
      await onSave(name.trim());
      setEditing(false);
      setFeedback('Display name saved.');
      trigger.current?.focus();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return <details className="profile-menu" ref={menu} onToggle={event=>{
    if (!event.currentTarget.open) {
      setRecoveryOpen(false);
      setRecoveryPassword('');
      setRecoveryCode('');
      setRecoveryError('');
    }
  }} onKeyDown={event => {
    if (event.key === 'Escape' && menu.current.open) {
      menu.current.open = false;
      trigger.current.focus();
    }
  }}>
    <summary className="profile-trigger" ref={trigger} aria-label={displayName ? `Account menu for ${displayName}` : 'Account menu'}>
      <span className="profile-avatar" aria-hidden="true">{initials || <UserRound size={17}/>}</span>
      <span className="profile-trigger-name">{displayName || 'My account'}</span>
      <ChevronDown aria-hidden="true" size={16}/>
    </summary>
    <div className="profile-popover">
      <div className="profile-details">
        <strong>{displayName || 'Your profile'}</strong>
        <span>{email}</span>
      </div>
      {editing ? <form className="profile-form" onSubmit={save}>
        <label htmlFor="profile-display-name">Display name</label>
        <input id="profile-display-name" ref={nameInput} autoComplete="name" maxLength={100} required value={name} onChange={event => setName(event.target.value)}/>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="submit" className="primary" disabled={saving || !name.trim()}>{saving ? 'Saving…' : 'Save name'}</button>
          <button type="button" className="secondary" disabled={saving} onClick={() => {setEditing(false); trigger.current?.focus();}}>Cancel</button>
        </div>
      </form> : <button type="button" className="profile-action" onClick={() => {
        setName(displayName);
        setError('');
        setFeedback('');
        setEditing(true);
      }}><Settings size={16}/> {displayName ? 'Edit display name' : 'Set display name'}</button>}
      {feedback && <small role="status">{feedback}</small>}
      <button type="button" className="profile-action" onClick={()=>setRecoveryOpen(current=>!current)}><KeyRound size={16}/> Recovery code</button>
      {recoveryOpen&&(recoveryCode ? <div className="profile-form">
        <p>Save this one-time code somewhere private. A new code replaces the previous one.</p>
        <label>Recovery code<input readOnly value={recoveryCode} onFocus={event=>event.target.select()}/></label>
      </div> : <form className="profile-form" onSubmit={createCode}>
        <label>Current password<input type="password" autoComplete="current-password" required minLength={12} maxLength={128}
          value={recoveryPassword} onChange={event=>setRecoveryPassword(event.target.value)}/></label>
        {recoveryError&&<p role="alert" className="error">{recoveryError}</p>}
        <button type="submit" className="secondary" disabled={recoveryBusy}>Generate recovery code</button>
      </form>)}
      <button type="button" className="profile-action" onClick={onSignOut}><LogOut size={16}/> Sign out</button>
    </div>
  </details>;
}
