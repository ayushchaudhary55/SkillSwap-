import { useState, type FormEvent, type ReactNode } from 'react'
import { Plus, X } from 'lucide-react'
import {
  api,
  categories,
  errorMessage,
  type Card,
  type Profile,
  type Skill,
} from './api'

export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  return (
    <div
      className="overlay"
      onMouseDown={(event) => event.target === event.currentTarget && close()}
    >
      <dialog
        ref={(node) => {
          if (node && !node.open) node.showModal()
        }}
        onCancel={(event) => {
          event.preventDefault()
          close()
        }}
        aria-label={title}
      >
        <div className="dialog-heading">
          <h2>{title}</h2>
          <button className="icon-button" onClick={close} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        {children}
      </dialog>
    </div>
  )
}

export function AuthForm({
  demo,
  complete,
}: {
  demo: boolean
  complete: (token: string) => void
}) {
  const [register, setRegister] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  async function send(email: string, password: string, create = false) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await api<{
        access_token: string | null
        confirmation_required: boolean
      }>(create ? '/auth/register' : '/auth/login', '', 'POST', {
        email,
        password,
      })
      if (result.access_token) complete(result.access_token)
      else {
        setNotice('Check your email to confirm your account, then sign in.')
        setRegister(false)
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void send(String(data.get('email')), String(data.get('password')), register)
  }

  return (
    <form onSubmit={submit} className="stack">
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          autoComplete={register ? 'new-password' : 'current-password'}
          minLength={register ? 10 : 1}
          maxLength={128}
          required
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <button className="button primary" disabled={busy}>
        {busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}
      </button>
      <button
        className="text-button"
        type="button"
        onClick={() => setRegister(!register)}
      >
        {register
          ? 'Already a member? Sign in'
          : 'New to SkillSwap? Create an account'}
      </button>
      {demo && (
        <div className="demo-actions">
          <span>Explore with a demo account</span>
          <div className="actions">
            {['Alex', 'Maya', 'Priya'].map((name) => (
              <button
                className="button small"
                key={name}
                type="button"
                disabled={busy}
                onClick={() =>
                  void send(
                    name.toLowerCase() + '@example.com',
                    'LearnTogether26!',
                  )
                }
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      )}
    </form>
  )
}

const blankSkill: Skill = {
  name: '',
  category: 'Technology',
  level: 'Beginner',
}

export function ProfileForm({
  profile,
  token,
  complete,
}: {
  profile: Profile | null
  token: string
  complete: () => void
}) {
  const [offers, setOffers] = useState(profile?.offers ?? [{ ...blankSkill }])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function change(index: number, skill: Skill) {
    setOffers((current) =>
      current.map((entry, position) => (index === position ? skill : entry)),
    )
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const wants = String(data.get('wants'))
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)
    setBusy(true)
    setError('')
    try {
      await api('/me', token, 'PUT', {
        name: data.get('name'),
        bio: data.get('bio'),
        availability: data.get('availability'),
        offers,
        wants,
      })
      complete()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="stack">
      <label>
        Display name
        <input
          name="name"
          maxLength={80}
          defaultValue={profile?.name}
          required
        />
      </label>
      <label>
        Bio
        <textarea
          name="bio"
          maxLength={500}
          defaultValue={profile?.bio}
          placeholder="What would you like to share about yourself?"
        />
      </label>
      <label>
        Availability and time zone
        <input
          name="availability"
          maxLength={160}
          defaultValue={profile?.availability}
          placeholder="Saturday mornings, UTC+05:30"
        />
      </label>
      <fieldset className="stack">
        <legend>Skills you offer</legend>
        {offers.map((skill, index) => (
          <div className="skill-edit" key={index}>
            <input
              aria-label="Skill name"
              value={skill.name}
              required
              maxLength={80}
              onChange={(event) =>
                change(index, { ...skill, name: event.target.value })
              }
            />
            <select
              aria-label="Category"
              value={skill.category}
              onChange={(event) =>
                change(index, {
                  ...skill,
                  category: event.target.value as Skill['category'],
                })
              }
            >
              {categories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
            <select
              aria-label="Proficiency"
              value={skill.level}
              onChange={(event) =>
                change(index, {
                  ...skill,
                  level: event.target.value as Skill['level'],
                })
              }
            >
              {['Beginner', 'Intermediate', 'Advanced'].map((level) => (
                <option key={level}>{level}</option>
              ))}
            </select>
            <button
              className="icon-button"
              type="button"
              aria-label="Remove skill"
              onClick={() =>
                setOffers(offers.filter((_, position) => position !== index))
              }
            >
              <X size={16} />
            </button>
          </div>
        ))}
        {offers.length < 12 && (
          <button
            className="button small self-start"
            type="button"
            onClick={() => setOffers([...offers, { ...blankSkill }])}
          >
            <Plus size={15} /> Add skill
          </button>
        )}
      </fieldset>
      <label>
        Skills you want to learn <small>Separate skills with commas.</small>
        <input
          name="wants"
          defaultValue={profile?.wants.join(', ')}
          placeholder="Figma, Photography"
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="button primary" disabled={busy}>
        {busy ? 'Saving…' : 'Save profile'}
      </button>
    </form>
  )
}

export function RequestForm({
  card,
  skill,
  profile,
  token,
  complete,
}: {
  card: Card
  skill: Skill
  profile: Profile
  token: string
  complete: () => void
}) {
  const [mode, setMode] = useState(profile.offers.length ? 'mutual' : 'credit')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await api('/exchanges', token, 'POST', {
        recipient: card.id,
        skill: skill.name,
        mode,
        return_skill: data.get('return_skill') ?? '',
        minutes: Number(data.get('minutes')),
      })
      complete()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <p>
        Learn <strong>{skill.name}</strong> with {card.name}.
      </p>
      <label>
        Exchange type
        <select value={mode} onChange={(event) => setMode(event.target.value)}>
          {profile.offers.length > 0 && (
            <option value="mutual">Mutual skill swap</option>
          )}
          <option value="credit">Pay with time credits</option>
        </select>
      </label>
      {mode === 'mutual' && (
        <label>
          Skill you’ll teach
          <select name="return_skill" required>
            {profile.offers.map((offer, index) => (
              <option key={index}>{offer.name}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        {mode === 'mutual' ? 'Minutes per lesson' : 'Lesson duration'}
        <select name="minutes" defaultValue={30}>
          {[15, 30, 45, 60, 75, 90, 105, 120].map((minutes) => (
            <option value={minutes} key={minutes}>
              {minutes} minutes
            </option>
          ))}
        </select>
      </label>
      <p className="muted">
        {mode === 'mutual'
          ? 'Each person teaches one lesson of the same length in a single shared appointment.'
          : 'Credits are reserved when the teacher accepts. One credit equals one minute.'}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="button primary" disabled={busy}>
        {busy ? 'Sending…' : 'Send request'}
      </button>
    </form>
  )
}
