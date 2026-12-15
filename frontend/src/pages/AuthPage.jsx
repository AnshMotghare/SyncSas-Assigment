import { useState } from 'react';
import { Link } from 'react-router';
import { validateCredentials } from '../auth';
import { useAuth } from '../context/AuthContext';

function StrengthHint({ password }) {
  let score = password.length >= 4 ? 1 : 0;
  if ([...password].length >= 8 && /[a-z]/i.test(password) && /\d/.test(password)) {
    score = [...password].length >= 10 && /[^a-z0-9]/i.test(password) ? 3 : 2;
  }
  const color = ['', 'bg-priority-high', 'bg-priority-medium', 'bg-primary'][score];
  return (
    <div id="strength" className="flex flex-col gap-xs pt-xs text-label-md text-on-surface-variant">
      <div aria-hidden="true" className="grid grid-cols-3 gap-xs">
        {[1, 2, 3].map(n => <span key={n} className={`h-1.5 rounded-full transition-colors ${n <= score ? color : 'bg-surface-container'}`} />)}
      </div>
      <span role="status">
        {!password ? 'Use 8+ characters with a mix of letters and numbers'
          : score <= 1 ? 'Strength: Weak — add more characters and numbers'
          : score === 2 ? 'Strength: Good — solid password' : 'Strength: Strong — great choice'}
      </span>
    </div>
  );
}

function Field({ name, label, error, type = 'text', autoComplete = name, ...props }) {
  const [visible, setVisible] = useState(false);
  const [password, setPassword] = useState('');
  const secret = type === 'password';
  const meter = name === 'password' && autoComplete === 'new-password';
  return (
    <div className="flex flex-col gap-xs">
      <label htmlFor={name} className="font-label text-label-md">{label}</label>
      <div className="relative flex items-center">
        <input {...props} id={name} name={name} required autoComplete={autoComplete}
          type={visible ? 'text' : type} aria-invalid={!!error}
          aria-describedby={[meter && 'strength', error && `${name}-error`].filter(Boolean).join(' ') || undefined}
          onChange={meter ? e => setPassword(e.target.value) : undefined}
          className={`w-full min-h-[44px] pl-md ${secret ? 'pr-2xl' : 'pr-md'} py-sm rounded-md bg-surface-container-lowest border border-outline-variant aria-invalid:border-error text-body-md placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors`} />
        {secret && (
          <button type="button" aria-label={`${visible ? 'Hide' : 'Show'} ${name === 'confirmPassword' ? 'password confirmation' : 'password'}`} onClick={() => setVisible(!visible)}
            className="absolute right-0 w-[44px] h-[44px] flex items-center justify-center rounded-md text-on-surface-variant hover:text-on-surface focus-visible:ring-2 focus-visible:ring-primary">
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">{visible ? 'visibility_off' : 'visibility'}</span>
          </button>
        )}
      </div>
      {meter && <StrengthHint password={password} />}
      {error && <span role="alert" id={`${name}-error`} className="text-label-md text-error flex items-center gap-xs">
        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">error</span>{error}
      </span>}
    </div>
  );
}

export default function AuthPage({ register, invitation }) {
  const { signIn, pending } = useAuth();
  const [errors, setErrors] = useState({});
  const action = register ? 'Create account' : 'Log in';
  const alternate = invitation ? (register ? '/join/login' : '/join/register') + invitation : register ? '/login' : '/register';

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const credentials = Object.fromEntries(new FormData(form));
    if (register) credentials.name = credentials.name.trim();
    credentials.email = credentials.email.trim().toLowerCase();
    const issues = validateCredentials(credentials);
    setErrors(issues);
    const first = Object.keys(issues)[0];
    if (first) {
      form.elements.namedItem(first).focus();
      return;
    }
    try {
      await signIn(credentials);
    } catch (err) {
      setErrors({ form: err.message });
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-md py-xl">
      <div className="w-full min-w-0 max-w-md flex flex-col gap-md sm:gap-lg [overflow-wrap:anywhere]">
        <header className="flex flex-col items-center text-center gap-sm">
          <div className="w-[48px] h-[48px] rounded-md bg-primary text-on-primary flex items-center justify-center shadow-sm">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">eco</span>
          </div>
          <h1 className="font-headline text-headline-lg text-balance">{register ? 'Create your Sprout account' : 'Welcome back to Sprout'}</h1>
          <p className="text-body-md text-on-surface-variant text-pretty">
            {invitation ? 'Use the invited email address to review your project invitation.'
              : register ? 'Plan calmly and turn big goals into clear, doable steps.' : 'Pick up right where you left off.'}
          </p>
        </header>
        <form noValidate method="post" aria-label={action} onSubmit={submit}
          onChange={e => setErrors({ ...errors, form: undefined,
            confirmPassword: e.target.name === 'password' ? undefined : errors.confirmPassword,
            [e.target.name]: undefined })}
          className="bg-surface-container-lowest border border-outline-variant rounded-md p-md sm:p-lg md:p-xl shadow-[0_4px_16px_-2px_rgba(20,33,26,0.06)]">
          <fieldset disabled={pending} className="flex flex-col gap-md min-w-0">
            {register && <Field label="Full name" name="name" placeholder="Maya Lin" error={errors.name} />}
            <Field label="Email address" name="email" type="email" placeholder="maya@sprout.app" error={errors.email} />
            <Field label="Password" name="password" type="password" error={errors.password}
              autoComplete={register ? 'new-password' : 'current-password'}
              placeholder={register ? 'At least 8 characters' : 'Enter your password'} />
            {register && <Field label="Confirm password" name="confirmPassword" type="password"
              autoComplete="new-password" placeholder="Re-enter your password" error={errors.confirmPassword} />}
            <button type="submit" className="mt-sm min-h-[44px] px-lg py-sm rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 transition-colors disabled:opacity-70">
              <span aria-live="polite">{pending ? (register ? 'Creating account…' : 'Logging in…') : action}</span>
            </button>
            {errors.form && <p role="alert" className="text-body-md text-error">{errors.form}</p>}
          </fieldset>
        </form>
        <p className="text-center text-body-md text-on-surface-variant">
          {register ? 'Already have an account?' : 'New to Sprout?'}{' '}
          <Link to={alternate} replace={!!invitation} aria-disabled={pending} onClick={e => { if (pending) e.preventDefault(); }}
            className="font-label text-label-lg text-primary hover:underline focus-visible:ring-2 focus-visible:ring-primary rounded-sm px-xs">
            {register ? 'Log in' : 'Create an account'}
          </Link>
        </p>
      </div>
    </main>
  );
}
