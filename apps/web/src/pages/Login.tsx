import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { loginRequestSchema } from '@hanji/schemas';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { ApiError } from '@/lib/api/errors';
import { focusFirstError } from '@/lib/forms/focusFirstError';
import { useLogin } from '@/lib/queries/auth';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

type LoginField = 'email' | 'password';

const FIELD_ORDER = ['email', 'password'] as const;
const linkClass =
  'rounded-sm text-foreground underline underline-offset-4 outline-none hover:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50';

export default function LoginPage() {
  useDocumentTitle('Sign in | Hanji');
  const login = useLogin();
  const navigate = useNavigate();

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<LoginField, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const refs = { email: emailRef, password: passwordRef };

  async function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);
    const result = loginRequestSchema.safeParse({ email, password, rememberMe });

    if (!result.success) {
      const errors: Partial<Record<LoginField, string>> = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if ((field === 'email' || field === 'password') && !errors[field]) {
          errors[field] = issue.message;
        }
      }
      setFieldErrors(errors);
      focusFirstError(FIELD_ORDER, errors, refs);
      return;
    }

    try {
      await login.mutateAsync(result.data);
      navigate('/app', { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          emailRef.current?.focus();
          setFormError('Invalid email or password.');
          return;
        }
        if (error.status === 429) {
          emailRef.current?.focus();
          setFormError('Too many login attempts. Please wait before trying again.');
          return;
        }
        if (error.status === 400 && error.fieldErrors) {
          const errors = {
            email: error.fieldErrors['email']?.[0],
            password: error.fieldErrors['password']?.[0],
          };
          setFieldErrors(errors);
          focusFirstError(FIELD_ORDER, errors, refs);
          return;
        }
      }
      setFormError('Something went wrong. Please try again.');
    }
  }

  return (
    <AuthShell
      title="Sign in"
      subtitle="Pick up where you left off."
      footer={
        <p>
          Don’t have an account?{' '}
          <Link to="/register" className={linkClass}>
            Create an account
          </Link>
        </p>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
            ref={emailRef}
            id="email"
            type="email"
            value={email}
            autoComplete="email"
            className="h-11"
            onChange={(event) => {
              setEmail(event.target.value);
              setFieldErrors((prev) => ({ ...prev, email: undefined }));
              setFormError(null);
            }}
            aria-invalid={!!fieldErrors.email}
            aria-describedby={fieldErrors.email ? 'email-error' : undefined}
          />
          {fieldErrors.email && (
            <p id="email-error" role="alert" className="text-sm text-destructive">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="password">Password</Label>
            <button
              type="button"
              aria-expanded={showForgotHelp}
              aria-controls="forgot-password-help"
              onClick={() => setShowForgotHelp((open) => !open)}
              className="rounded-sm text-xs text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              Forgot password?
            </button>
          </div>
          <div className="relative">
            <Input
              ref={passwordRef}
              id="password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              autoComplete="current-password"
              className="h-11 pr-16"
              onChange={(event) => {
                setPassword(event.target.value);
                setFieldErrors((prev) => ({ ...prev, password: undefined }));
                setFormError(null);
              }}
              aria-invalid={!!fieldErrors.password}
              aria-describedby={fieldErrors.password ? 'password-error' : undefined}
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((visible) => !visible)}
              className="absolute inset-y-0 right-0 flex min-w-[44px] items-center justify-center rounded-sm px-3 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          {fieldErrors.password && (
            <p id="password-error" role="alert" className="text-sm text-destructive">
              {fieldErrors.password}
            </p>
          )}
          {showForgotHelp && (
            <div
              id="forgot-password-help"
              role="region"
              aria-label="Password reset help"
              className="mt-1 rounded-lg border bg-muted/50 px-4 py-3 text-sm leading-relaxed text-muted-foreground"
            >
              Password reset isn’t available yet. Ask the person who gave you your invite code for
              help, or create a new account below.
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="remember-me"
            className="flex min-h-11 w-fit cursor-pointer items-center gap-2.5 text-sm select-none"
          >
            <input
              id="remember-me"
              type="checkbox"
              checked={rememberMe}
              onChange={(event) => setRememberMe(event.target.checked)}
              aria-describedby="remember-me-hint"
              className="size-4 shrink-0 rounded border border-input accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <span>Remember me</span>
          </label>
          <p id="remember-me-hint" className="text-xs text-muted-foreground">
            {rememberMe
              ? 'Stay signed in for 30 days on this device.'
              : 'You’ll be signed out when you close this browser.'}
          </p>
        </div>

        {formError && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          >
            {formError}
          </p>
        )}

        <Button type="submit" size="xl" className="mt-2 min-h-12 w-full" disabled={login.isPending}>
          {login.isPending ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </AuthShell>
  );
}
