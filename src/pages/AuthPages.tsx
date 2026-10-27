import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox, TextField } from '@/components/ui/Field';
import { Icon, LogoMark, Wordmark } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/States';
import { useAuth } from '@/hooks/useAuth';

function Brand() {
  return (
    <div className="hidden flex-1 flex-col justify-between border-r border-line p-12 lg:flex">
      <div className="flex items-center gap-3">
        <LogoMark size={32} />
        <Wordmark className="text-lg" />
      </div>
      <div className="flex max-w-lg flex-col gap-4">
        <h1 className="text-[32px] font-semibold leading-tight">The IoT DDoS testbed's run log</h1>
        <p className="text-[15px] text-ink-3">The benign activity schedule, the run log, the daily checklist and the device tracker — the team's two spreadsheets, kept with a history of every change.</p>
      </div>
      <div className="flex items-center gap-2 text-[13px] text-muted">
        <Icon name="lock" size={14} /> Private workspace for the GCET IoT lab team
      </div>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <Brand />
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="flex w-full max-w-[400px] flex-col gap-7">
          <div className="flex items-center gap-3 lg:hidden">
            <LogoMark size={36} />
            <Wordmark className="text-xl" />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

export function LoginPage() {
  const { signIn, sessionExpired, sendPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim()) return setError('Enter your email address.');
    if (resetMode) {
      setBusy(true);
      const err = await sendPasswordReset(email);
      setBusy(false);
      if (err) setError(err);
      else setResetSent(true);
      return;
    }
    if (!password) return setError('Enter your password.');
    setBusy(true);
    const err = await signIn(email, password, remember);
    setBusy(false);
    if (err) setError(err);
  };

  return (
    <Shell>
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <div>
          <h2 className="text-[22px] font-semibold">{resetMode ? 'Reset password' : 'Sign in'}</h2>
          <p className="mt-1 text-sm text-ink-3">{resetMode ? 'We will email a reset link if the address belongs to a team account.' : 'Use the account your lab admin created for you.'}</p>
        </div>
        {sessionExpired && !resetMode && <Notice tone="warning" title="Session ended">Your session expired or you were signed out. Please sign in again.</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        {resetSent && <Notice tone="success">If that address has an account, a reset link is on its way.</Notice>}
        <TextField label="Email" type="email" autoComplete="username" placeholder="name@college.edu" value={email} onChange={(e) => setEmail(e.target.value)} />
        {!resetMode && (
          <TextField label="Password" type="password" autoComplete="current-password" placeholder="••••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
        )}
        {!resetMode && <Checkbox label="Keep me signed in on this device" checked={remember} onChange={setRemember} help="Leave unticked on shared lab computers." />}
        <Button type="submit" variant="primary" loading={busy}>
          {resetMode ? 'Send reset link' : 'Sign in'} <Icon name="arrowRight" size={18} strokeWidth={2.2} />
        </Button>
        <button type="button" className="self-start text-[13px] text-accent hover:underline" onClick={() => { setResetMode(!resetMode); setError(null); setResetSent(false); }}>
          {resetMode ? '← Back to sign in' : 'Forgot password?'}
        </button>
        <p className="text-xs text-muted">There is no public sign-up. Accounts are created by the lab admin.</p>
      </form>
    </Shell>
  );
}

export function ResetPasswordPage() {
  const { updatePassword } = useAuth();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Shell>
      <form
        className="flex flex-col gap-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (pw.length < 12) return setError('Use at least 12 characters.');
          if (pw !== pw2) return setError('The passwords do not match.');
          setBusy(true);
          const err = await updatePassword(pw);
          setBusy(false);
          if (err) setError(err);
          else setDone(true);
        }}
      >
        <h2 className="text-[22px] font-semibold">Choose a new password</h2>
        {error && <Notice tone="error">{error}</Notice>}
        {done ? (
          <Notice tone="success">
            Password updated. <a href="/">Continue to the app</a>.
          </Notice>
        ) : (
          <>
            <TextField label="New password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
            <TextField label="Repeat new password" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            <Button type="submit" variant="primary" loading={busy}>
              Update password
            </Button>
          </>
        )}
      </form>
    </Shell>
  );
}

export function StatusScreen({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Shell>
      <div className="flex flex-col gap-4">
        <h2 className="text-[22px] font-semibold">{title}</h2>
        <div className="text-sm text-ink-2">{children}</div>
        {action}
      </div>
    </Shell>
  );
}

export function NotAuthorizedPage() {
  const { signOut, session } = useAuth();
  return (
    <StatusScreen
      title="Not authorised"
      action={
        <Button onClick={() => signOut()} icon="logout">
          Sign out
        </Button>
      }
    >
      You are signed in as <b>{session?.user.email}</b>, but this account is not one of the three authorised team members, so no research records are available. Ask the
      research lead if you think this is a mistake.
    </StatusScreen>
  );
}
