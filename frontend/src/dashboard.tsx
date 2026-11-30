import { useState, type FormEvent } from 'react'
import { CalendarDays, MessageCircle } from 'lucide-react'
import { api, errorMessage, type Exchange } from './api'
import { Avatar } from './people'
const date = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

export function ExchangePanel({
  exchange,
  owner,
  token,
  refresh,
  openChat,
}: {
  exchange: Exchange
  owner: string
  token: string
  refresh: () => Promise<void>
  openChat: (id: string) => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const sender = exchange.sender === owner
  const other = sender ? exchange.recipient_name : exchange.sender_name
  const path = '/exchanges/' + encodeURIComponent(exchange.id)
  const accepted = exchange.status === 'accepted'
  const done = sender ? exchange.sender_done : exchange.recipient_done
  const duration = exchange.minutes * (exchange.mode === 'mutual' ? 2 : 1)
  const canComplete =
    exchange.starts_at &&
    Date.now() >= Date.parse(exchange.starts_at) + duration * 60000

  async function run(action: string, body?: unknown) {
    setBusy(true)
    setError('')
    try {
      await api(path + action, token, 'POST', body)
      await refresh()
      if (action === '/state/accept') openChat(exchange.id)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function propose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const time = new Date(String(data.get('time')))
    if (Number.isNaN(time.getTime())) {
      setError('Choose a valid date and time.')
      return
    }
    void run('/session', {
      starts_at: time.toISOString(),
      topic: data.get('topic'),
      notes: data.get('notes'),
    })
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void run('/reviews', {
      rating: Number(data.get('rating')),
      body: data.get('body'),
      teaching: Number(data.get('teaching')),
      communication: Number(data.get('communication')),
      reliability: Number(data.get('reliability')),
    })
  }

  const detailJson = sender
    ? exchange.recipient_details
    : exchange.sender_details
  const detail = detailJson ? JSON.parse(detailJson) : {}
  return (
    <article className="panel stack">
      <div className="flex justify-between gap-3">
        <h3>
          {exchange.skill}
          {exchange.return_skill && ' ↔ ' + exchange.return_skill}
        </h3>
        <span className="pill capitalize">
          {accepted && exchange.session_status === 'confirmed'
            ? 'In progress'
            : exchange.status}
        </span>
      </div>
      <div className="photo-edit">
        <Avatar name={other} photo={detail.photo} />
        <p className="muted">
          With {other}
          {detail.profession ? ' · ' + detail.profession : ''} · {duration} min
          · {exchange.mode === 'mutual' ? 'Mutual swap' : 'Time credits'}
        </p>
      </div>
      {exchange.created_at && (
        <small>Requested {date(exchange.created_at)}</small>
      )}
      {exchange.preferred_time && (
        <small>Preferred time {date(exchange.preferred_time)}</small>
      )}
      {exchange.introduction && <p>{exchange.introduction}</p>}
      {exchange.topic && (
        <p>
          <strong>{exchange.topic}</strong>
        </p>
      )}
      {exchange.notes && <p>{exchange.notes}</p>}
      {exchange.starts_at && (
        <p className="session-line">
          <CalendarDays size={16} /> {date(exchange.starts_at)} ·{' '}
          {exchange.session_status}
        </p>
      )}
      <div className="actions">
        {exchange.status === 'pending' && !sender && (
          <>
            <button
              className="button primary small"
              disabled={busy}
              onClick={() => void run('/state/accept')}
            >
              Accept
            </button>
            <button
              className="button small"
              disabled={busy}
              onClick={() => void run('/state/decline')}
            >
              Decline
            </button>
          </>
        )}
        {(accepted || (exchange.status === 'pending' && sender)) && (
          <button
            className="button small"
            disabled={busy}
            onClick={() => void run('/state/cancel')}
          >
            Cancel exchange
          </button>
        )}
        {accepted &&
          exchange.session_status === 'proposed' &&
          exchange.proposer !== owner && (
            <button
              className="button primary small"
              disabled={busy}
              onClick={() => void run('/session/confirm')}
            >
              Confirm time
            </button>
          )}
        {accepted && exchange.session_status === 'confirmed' && !done && (
          <button
            className="button primary small"
            disabled={busy || !canComplete}
            onClick={() => void run('/session/complete')}
          >
            Mark complete
          </button>
        )}
        {exchange.conversation_created_at && (
          <button
            className="button small"
            onClick={() => openChat(exchange.id)}
          >
            <MessageCircle size={15} /> Open chat
          </button>
        )}
        {accepted &&
          ['proposed', 'confirmed'].includes(exchange.session_status || '') &&
          !exchange.sender_done &&
          !exchange.recipient_done && (
            <button
              className="button small"
              disabled={busy}
              onClick={() => void run('/session/cancel')}
            >
              Cancel session
            </button>
          )}
      </div>
      {accepted && exchange.session_status === 'confirmed' && (
        <p className="muted">
          {done
            ? 'Waiting for your partner to confirm completion.'
            : 'Both members can mark completion after the appointment ends. Refresh to check availability.'}
        </p>
      )}
      {accepted && !exchange.sender_done && !exchange.recipient_done && (
        <form onSubmit={propose} className="stack">
          <div className="field-grid">
            <label>
              Topic
              <input
                name="topic"
                maxLength={120}
                defaultValue={exchange.topic || ''}
              />
            </label>
            <label>
              Notes
              <input
                name="notes"
                maxLength={800}
                defaultValue={exchange.notes || ''}
              />
            </label>
          </div>
          <label>
            Session time (your device’s time zone)
            <input type="datetime-local" name="time" required />
          </label>
          <button className="button small" disabled={busy}>
            {exchange.starts_at ? 'Propose another time' : 'Propose a time'}
          </button>
        </form>
      )}
      {exchange.status === 'completed' &&
        (exchange.my_rating ? (
          <p>Reviewed · {exchange.my_rating}/5</p>
        ) : (
          <form className="stack" onSubmit={review}>
            <label>
              Rating
              <select name="rating" defaultValue="5">
                {[5, 4, 3, 2, 1].map((rating) => (
                  <option key={rating}>{rating}</option>
                ))}
              </select>
            </label>
            <div className="field-grid">
              {['teaching', 'communication', 'reliability'].map((key) => (
                <label className="capitalize" key={key}>
                  {key}
                  <select name={key} defaultValue="5">
                    {[5, 4, 3, 2, 1].map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <label>
              Your public review
              <textarea name="body" required maxLength={500} />
            </label>
            <button className="button small self-start" disabled={busy}>
              Publish review
            </button>
          </form>
        ))}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </article>
  )
}
