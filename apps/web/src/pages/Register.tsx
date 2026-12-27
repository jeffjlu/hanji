import React, { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { PASSWORD_MIN_LENGTH, registerRequestSchema } from '@hanji/schemas';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError } from '@/lib/api/errors';
import { focusFirstError } from '@/lib/forms/focusFirstError';
import { useRegister } from '@/lib/queries/auth';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

type RegisterField = 'email' | 'password' | 'inviteCode';

const FIELD_ORDER = ['email', 'password', 'inviteCode'] as const;
const linkClass =
  'rounded-sm text-foreground underline underline-offset-4 outline-none hover:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50';

export default function RegisterPage() {
  useDocumentTitle('Create an account | Hanji');
  const register = useRegister();
  const navigate = useNavigate();

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const inviteCodeRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [inviteCode, setInviteCode] = useState('');

  const [fieldErrors, setFieldErrors] = useState<Partial<Record<RegisterField, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const refs = { email: emailRef, password: passwordRef, inviteCode: inviteCodeRef };

  async function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);
    const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const result = registerRequestSchema.safeParse({
      email,
      password,
      inviteCode,
      timeZone: deviceTimeZone,
    });

    if (!result.success) {
      const errors: Partial<Record<RegisterField, string>> = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if (
          (field === 'email' || field === 'password' || field === 'inviteCode') &&
          !errors[field]
        ) {
          errors[field] = issue.message;
        }
      }
      setFieldErrors(errors);
      focusFirstError(FIELD_ORDER, errors, refs);
      return;
    }

    try {
      await register.mutateAsync(result.data);
      navigate('/app', { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 403) {
          setFieldErrors({
            inviteCode: error.fieldErrors?.['inviteCode']?.[0] ?? 'Incorrect invite code.',
          });
          inviteCodeRef.current?.focus();
          return;
        }
        if (error.status === 409) {
          setFieldErrors({
            email:
              error.fieldErrors?.['email']?.[0] ?? 'An account with this email already exists.',
          });
          emailRef.current?.focus();
          return;
        }
        if (error.status === 429) {
          setFormError('Too many registration attempts. Please wait before trying again.');
          return;
        }
        if (error.status === 400 && error.fieldErrors) {
          const errors = {
            email: error.fieldErrors['email']?.[0],
            password: error.fieldErrors['password']?.[0],
            inviteCode: error.fieldErrors['inviteCode']?.[0],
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
      title="Create an account"
      subtitle="Use your invite code to get started."
      footer={
        <p>
          Already have an account?{' '}
          <Link to="/login" className={linkClass}>
            Sign in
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
          <Label htmlFor="password">Password</Label>
          <div className="relative">
            <Input
              ref={passwordRef}
              id="password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              autoComplete="new-password"
              className="h-11 pr-16"
              onChange={(event) => {
                setPassword(event.target.value);
                setFieldErrors((prev) => ({ ...prev, password: undefined }));
                setFormError(null);
              }}
              aria-invalid={!!fieldErrors.password}
              aria-describedby={
                fieldErrors.password ? 'password-hint password-error' : 'password-hint'
              }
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
          <p id="password-hint" className="text-xs text-muted-foreground">
            At least {PASSWORD_MIN_LENGTH} characters.
          </p>
          {fieldErrors.password && (
            <p id="password-error" role="alert" className="text-sm text-destructive">
              {fieldErrors.password}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="invite-code">Invite code</Label>
          <Input
            ref={inviteCodeRef}
            id="invite-code"
            type="text"
            value={inviteCode}
            autoComplete="off"
            className="h-11"
            onChange={(event) => {
              setInviteCode(event.target.value);
              setFieldErrors((prev) => ({ ...prev, inviteCode: undefined }));
              setFormError(null);
            }}
            aria-invalid={!!fieldErrors.inviteCode}
            aria-describedby={fieldErrors.inviteCode ? 'invite-code-error' : undefined}
          />
          {fieldErrors.inviteCode && (
            <p id="invite-code-error" role="alert" className="text-sm text-destructive">
              {fieldErrors.inviteCode}
            </p>
          )}
        </div>

        {formError && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          >
            {formError}
          </p>
        )}

        <Button
          type="submit"
          size="xl"
          className="mt-2 min-h-12 w-full"
          disabled={register.isPending}
        >
          {register.isPending ? 'Creating account…' : 'Create an account'}
        </Button>
      </form>
    </AuthShell>
  );
}
