import { useState, type FormEvent } from 'react'
import { ArrowDownUp, Smartphone } from 'lucide-react'
import { api, errorMessage, isDemo } from './api'

export type Providers = {
  mode: 'demo' | 'live'
  google: boolean
  apple: boolean
  phone: boolean
  linking?: boolean
}
export type Session = { access_token: string; refresh_token?: string }
export const sessionKey = isDemo ? 'skillswap-demo-v2' : 'skillswap-session-v2'

export function Logo() {
  return (
    <span className="brand">
      <span>
        <ArrowDownUp size={18} />
      </span>
      SkillSwap
    </span>
  )
}

const dialCodes = [
  ['+91', 'India'],
  ['+1', 'United States / Canada'],
  ['+44', 'United Kingdom'],
  ['+61', 'Australia'],
  ['+49', 'Germany'],
  ['+33', 'France'],
  ['+971', 'United Arab Emirates'],
  ['+65', 'Singapore'],
  ['+81', 'Japan'],
  ['+234', 'Nigeria'],
  ['+27', 'South Africa'],
]

function GoogleIcon() {
  return (
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 48 48">
      <path
        fill="#4285F4"
        d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.7h11a9.4 9.4 0 0 1-4.1 6.2v5h6.7c3.9-3.6 6-8.8 6-14.8z"
      />
      <path
        fill="#34A853"
        d="M24 44c5.5 0 10.1-1.8 13.5-5l-6.6-5c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.9-3.6-11.5-8.4H5.7v5.2A20 20 0 0 0 24 44z"
      />
      <path
        fill="#FBBC05"
        d="M12.5 27.6a12 12 0 0 1 0-7.2v-5.2H5.7a20 20 0 0 0 0 17.6l6.8-5.2z"
      />
      <path
        fill="#EA4335"
        d="M24 12c3 0 5.6 1 7.7 3l5.8-5.7A19.2 19.2 0 0 0 24 4 20 20 0 0 0 5.7 15.2l6.8 5.2C14.1 15.6 18.7 12 24 12z"
      />
    </svg>
  )
}

function AppleIcon() {
  return (
    <svg
      aria-hidden="true"
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="currentColor"
    >
      <path d="M17.1 12.4c0-2 1.1-3.2 2.3-4a5 5 0 0 0-4-2.1c-1.6-.2-3.1.9-3.9.9-.8 0-2.1-.9-3.4-.9-1.8 0-3.4 1-4.3 2.5-1.8 3.2-.5 7.9 1.3 10.5.9 1.3 1.9 2.7 3.2 2.6 1.3-.1 1.8-.8 3.4-.8s2 .8 3.4.8 2.3-1.3 3.2-2.6a12 12 0 0 0 1.5-3.2 4.3 4.3 0 0 1-2.7-3.7zM14.4 4.7a4.4 4.4 0 0 0 1-3.2 4.6 4.6 0 0 0-3 1.5 4.1 4.1 0 0 0-1 3.1c1.1.1 2.2-.5 3-1.4z" />
    </svg>
  )
}

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

export async function beginProvider(
  provider: 'google' | 'apple',
  remember: boolean,
  link?: { token: string; owner: string },
) {
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)))
  const challenge = encode(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
    ),
  )
  sessionStorage.setItem(
    'skillswap-oauth',
    JSON.stringify({ verifier, remember, expected_user: link?.owner }),
  )
  try {
    const { url } = await api<{ url: string }>(
      '/auth/' +
        (link ? 'link/' : 'oauth/') +
        provider +
        '?challenge=' +
        challenge,
      link?.token,
    )
    window.location.assign(url)
  } catch (failure) {
    sessionStorage.removeItem('skillswap-oauth')
    throw failure
  }
}

export function AuthPage({
  providers,
  complete,
  callbackError,
}: {
  providers?: Providers
  complete: (value: Session, remember?: boolean) => void
  callbackError: string
}) {
  const [remember, setRemember] = useState(true)
  const [step, setStep] = useState<'choices' | 'phone' | 'code'>('choices')
  const [country, setCountry] = useState('+91')
  const [number, setNumber] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [resendAt, setResendAt] = useState(0)
  const phone = country + number.replace(/[\s()-]/g, '')
  const clear = () => {
    setError('')
    setInfo('')
  }

  async function oauth(provider: 'google' | 'apple') {
    clear()
    setBusy(true)
    try {
      await beginProvider(provider, remember)
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  async function sendCode() {
    if (Date.now() < resendAt) {
      setInfo('Wait 60 seconds before requesting another code.')
      return
    }
    if (!/^\+[1-9][0-9]{7,14}$/.test(phone)) {
      setError('Enter a valid phone number with its country code.')
      return
    }
    clear()
    setBusy(true)
    try {
      await api('/auth/phone', '', 'POST', { phone })
      setStep('code')
      setResendAt(Date.now() + 60000)
      setInfo('A verification code was sent to ' + phone + '.')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault()
    if (step === 'phone') {
      await sendCode()
      return
    }
    clear()
    setBusy(true)
    try {
      complete(
        await api<Session>('/auth/phone/verify', '', 'POST', {
          phone,
          token: code,
        }),
        remember,
      )
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function demo(account: string) {
    clear()
    setBusy(true)
    try {
      complete(await api<Session>('/auth/demo/' + account, '', 'POST'), false)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-photo">
        <img
          alt="Learners working together around a table"
          src="/images/learning-together.jpg"
        />
        <div className="photo-caption">
          <strong>
            Teach what you know.
            <br />
            Learn what you love.
          </strong>
        </div>
      </section>
      <section className="auth-content">
        <a className="brand-link" href="/">
          <Logo />
        </a>
        <div className="auth-form stack">
          <div>
            <h1>{isDemo ? 'Explore the demo' : 'Welcome to SkillSwap'}</h1>
            <p>
              {isDemo
                ? 'Choose a fictional member to try a swap. For a two-person walkthrough, open another browser profile and choose a different member.'
                : 'Join a community that trades lessons, shares experience and makes time to learn together.'}
            </p>
          </div>
          {isDemo ? (
            <>
              <p className="demo-note">
                Recruiter demo · Synthetic accounts and shared sample data. Use
                test details only.
              </p>
              {providers?.mode === 'demo' ? (
                ['Alex', 'Maya', 'Priya'].map((name) => (
                  <button
                    className="button auth-option"
                    key={name}
                    disabled={busy}
                    onClick={() => void demo(name.toLowerCase())}
                  >
                    Explore as {name}
                  </button>
                ))
              ) : (
                <p role="status">
                  {providers
                    ? 'The isolated demo API is not configured.'
                    : 'Checking demo availability…'}
                </p>
              )}
            </>
          ) : step === 'choices' ? (
            <>
              <button
                className="button auth-option"
                disabled={busy || !providers?.google}
                onClick={() => void oauth('google')}
              >
                <GoogleIcon /> Continue with Google
              </button>
              <button
                className="button auth-option"
                disabled={busy || !providers?.apple}
                onClick={() => void oauth('apple')}
              >
                <AppleIcon /> Continue with Apple
              </button>
              <button
                className="button auth-option"
                disabled={busy || !providers?.phone}
                onClick={() => {
                  clear()
                  setStep('phone')
                }}
              >
                <Smartphone size={19} /> Continue with Phone Number
              </button>
              {!providers && (
                <p role="status">Checking sign-in availability…</p>
              )}
              {providers &&
                !providers.google &&
                !providers.apple &&
                !providers.phone && (
                  <p className="muted">
                    Authentication providers are awaiting configuration.
                  </p>
                )}
            </>
          ) : (
            <form onSubmit={verify} className="stack">
              {step === 'phone' ? (
                <>
                  <label>
                    Country calling code
                    <select
                      value={country}
                      onChange={(event) => setCountry(event.target.value)}
                    >
                      {dialCodes.map(([dial, name]) => (
                        <option key={dial} value={dial}>
                          {name} ({dial})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Phone number
                    <input
                      value={number}
                      onChange={(event) => setNumber(event.target.value)}
                      type="tel"
                      autoComplete="tel-national"
                      required
                    />
                  </label>
                </>
              ) : (
                <label>
                  Verification code
                  <input
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                  />
                </label>
              )}
              <button className="button primary" disabled={busy}>
                {step === 'phone'
                  ? 'Send verification code'
                  : 'Verify and continue'}
              </button>
              {step === 'code' && (
                <button
                  className="text-button"
                  type="button"
                  disabled={busy}
                  onClick={() => void sendCode()}
                >
                  Resend code
                </button>
              )}
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  clear()
                  setStep(step === 'code' ? 'phone' : 'choices')
                }}
              >
                Back
              </button>
            </form>
          )}
          {!isDemo && (
            <label className="checkbox">
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
              />{' '}
              Keep me signed in
            </label>
          )}
          {busy && <p role="status">Working…</p>}
          {(error || callbackError) && (
            <p className="error" role="alert">
              {error || callbackError}
            </p>
          )}
          {info && <p role="status">{info}</p>}
        </div>
        <footer className="auth-footer">
          <a href={isDemo ? '/' : '/demo'}>
            {isDemo ? 'Back to sign-in' : 'Recruiter preview'}
          </a>
        </footer>
      </section>
    </main>
  )
}
