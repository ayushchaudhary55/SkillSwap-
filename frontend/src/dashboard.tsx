import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  ArrowDownUp,
  CalendarDays,
  Clock3,
  MessageCircle,
  RefreshCw,
} from 'lucide-react'
import { api, errorMessage, type Dashboard, type Exchange } from './api'

const date = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

export function DashboardPage({
  token,
  owner,
}: {
  token: string
  owner: string
}) {
  const [data, setData] = useState<Dashboard>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      setData(await api<Dashboard>('/dashboard', token))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }, [token])
  useEffect(() => {
    void load()
  }, [load])
  return (
    <main className="shell dashboard">
      <div className="section-heading">
        <div>
          <h1>Your dashboard</h1>
          <p>Manage your exchanges, sessions and time credits.</p>
        </div>
        <button className="button" onClick={() => void load()} disabled={busy}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>
      {busy && !data && <p role="status">Loading dashboard…</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {data && (
        <>
          <div className="stats">
            <div>
              <ArrowDownUp />
              <span>Exchanges</span>
              <strong>{data.exchanges.length}</strong>
            </div>
            <div>
              <Clock3 />
              <span>Available credits</span>
              <strong>{data.wallet.available}</strong>
            </div>
            <div>
              <CalendarDays />
              <span>Reserved credits</span>
              <strong>{data.wallet.reserved}</strong>
            </div>
          </div>
          <div className="dashboard-grid">
            <section className="stack">
              <h2>Exchanges &amp; sessions</h2>
              {!data.exchanges.length && (
                <p className="panel muted">
                  No exchanges yet. Find a skill in Explore to send your first
                  request.
                </p>
              )}
              {data.exchanges.map((exchange) => (
                <ExchangePanel
                  key={exchange.id}
                  exchange={exchange}
                  owner={owner}
                  token={token}
                  refresh={load}
                />
              ))}
            </section>
            <section className="stack">
              <h2>Credit history</h2>
              <div className="panel">
                {!data.ledger.length && (
                  <p className="muted">Your transactions will appear here.</p>
                )}
                {data.ledger.map((item) => (
                  <div className="ledger-row" key={item.id}>
                    <div>
                      <strong className="capitalize">{item.kind}</strong>
                      <small>{date(item.created_at)}</small>
                    </div>
                    <div>
                      <strong>
                        {item.available > 0 ? '+' : ''}
                        {item.available} available
                      </strong>
                      {item.reserved !== 0 && (
                        <small>
                          {item.reserved > 0 ? '+' : ''}
                          {item.reserved} reserved
                        </small>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </main>
  )
}

function ExchangePanel({
  exchange,
  owner,
  token,
  refresh,
}: {
  exchange: Exchange
  owner: string
  token: string
  refresh: () => Promise<void>
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [chat, setChat] = useState(false)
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
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function propose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const time = new Date(String(new FormData(event.currentTarget).get('time')))
    if (Number.isNaN(time.getTime())) {
      setError('Choose a valid date and time.')
      return
    }
    void run('/session', { starts_at: time.toISOString() })
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void run('/reviews', {
      rating: Number(data.get('rating')),
      body: data.get('body'),
    })
  }

  return (
    <article className="panel stack">
      <div className="flex justify-between gap-3">
        <h3>
          {exchange.skill}
          {exchange.return_skill && ' ↔ ' + exchange.return_skill}
        </h3>
        <span className="pill capitalize">{exchange.status}</span>
      </div>
      <p className="muted">
        With {other} · {duration} min ·{' '}
        {exchange.mode === 'mutual' ? 'Mutual swap' : 'Time credits'}
      </p>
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
        {(accepted ||
          exchange.status === 'completed' ||
          exchange.status === 'cancelled') && (
          <button
            className="button small"
            onClick={() => setChat(!chat)}
            aria-expanded={chat}
          >
            <MessageCircle size={15} /> Messages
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
      {accepted &&
        (!exchange.session_status ||
          exchange.session_status === 'proposed') && (
          <form onSubmit={propose} className="inline-form">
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
            <label>
              Your public review
              <textarea name="body" required maxLength={500} />
            </label>
            <button className="button small self-start" disabled={busy}>
              Publish review
            </button>
          </form>
        ))}
      {chat && (
        <Chat
          path={path}
          token={token}
          owner={owner}
          other={other}
          writable={accepted}
        />
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </article>
  )
}

type ChatMessage = {
  id: string
  author: string
  body: string
  created_at: string
}
function Chat({
  path,
  token,
  owner,
  other,
  writable,
}: {
  path: string
  token: string
  owner: string
  other: string
  writable: boolean
}) {
  const [messages, setMessages] = useState<ChatMessage[]>()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    setError('')
    try {
      setMessages(await api<ChatMessage[]>(path + '/messages', token))
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }, [path, token])
  useEffect(() => {
    void load()
  }, [load])
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api(path + '/messages', token, 'POST', { body: text })
      setText('')
      await load()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="chat stack">
      <div className="flex justify-between">
        <strong>Conversation</strong>
        <button className="text-button" onClick={() => void load()}>
          Refresh
        </button>
      </div>
      {!messages && !error && <p role="status">Loading messages…</p>}
      {messages?.length === 0 && <p className="muted">No messages yet.</p>}
      <div className="chat-messages">
        {messages?.map((message) => (
          <div key={message.id} className="bubble">
            <small>
              {message.author === owner ? 'You' : other} ·{' '}
              {date(message.created_at)}
            </small>
            <p>{message.body}</p>
          </div>
        ))}
      </div>
      {writable && (
        <form className="inline-form" onSubmit={send}>
          <label>
            Message
            <input
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={1500}
              required
            />
          </label>
          <button
            className="button primary small"
            disabled={busy || !text.trim()}
          >
            Send
          </button>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
