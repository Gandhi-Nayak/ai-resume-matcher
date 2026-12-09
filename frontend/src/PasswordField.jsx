import React, {useId, useState} from 'react';
import {Eye, EyeOff} from 'lucide-react';

export default function PasswordField({label = 'Password', autoComplete, value, onChange}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const checkCapsLock = event => setCapsLock(event.getModifierState('CapsLock'));
  return <div className="password-field">
    <label htmlFor={id}>{label}</label>
    <div className="password-input">
      <input id={id} autoComplete={autoComplete} type={visible ? 'text' : 'password'}
        minLength={8} maxLength={128} required value={value} onChange={onChange}
        onKeyDown={checkCapsLock} onKeyUp={checkCapsLock}
        aria-describedby={capsLock?`${id}-caps`:undefined}/>
      <button type="button" aria-controls={id} aria-label={visible ? 'Hide password' : 'Show password'}
        onMouseDown={event => event.preventDefault()} onClick={() => setVisible(current => !current)}>
        {visible ? <EyeOff size={18} aria-hidden="true"/> : <Eye size={18} aria-hidden="true"/>}
      </button>
    </div>
    {capsLock&&<small id={`${id}-caps`} className="caps-lock-warning" role="status">Caps Lock is on.</small>}
  </div>;
}
