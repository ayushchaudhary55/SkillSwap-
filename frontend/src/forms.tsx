import { useState, type FormEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { api, errorMessage, type Card, type Profile, type Skill } from './api'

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
        skill: data.get('skill'),
        introduction: data.get('introduction'),
        preferred_time: data.get('preferred_time')
          ? new Date(String(data.get('preferred_time'))).toISOString()
          : null,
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
      <p>Plan a lesson with {card.name}.</p>
      <label>
        Skill you want to learn
        <select name="skill" defaultValue={skill.name}>
          {card.offers.map((offer, index) => (
            <option key={index}>{offer.name}</option>
          ))}
        </select>
      </label>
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
      <label>
        Preferred date and time{' '}
        <input type="datetime-local" name="preferred_time" />
      </label>
      <label>
        Introduce yourself{' '}
        <textarea
          name="introduction"
          maxLength={500}
          placeholder="Tell your partner what you’d like to learn."
        />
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
