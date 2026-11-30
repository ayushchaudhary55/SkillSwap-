import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Camera,
  ChevronLeft,
  Download,
  Mic,
  MicOff,
  Paperclip,
  Phone,
  PhoneOff,
  Reply,
  Send,
  Video,
  VideoOff,
} from 'lucide-react'
import { api, base, errorMessage } from './api'
import { Avatar } from './people'
import { useCall } from './use-call'

export type Conversation = {
  id: string
  sender: string
  recipient: string
  sender_name: string
  recipient_name: string
  skill: string
  status: string
  unread: number
  latest?: { body: string; filename?: string; created_at: string }
  calls: Call[]
}
type ChatMessage = {
  id: string
  author: string
  body: string
  created_at: string
  reply_to?: string
  filename?: string
  mime?: string
  file_size?: number
}
export type Call = {
  id: string
  caller: string
  kind: 'audio' | 'video'
  status: 'ringing' | 'active' | 'rejected' | 'cancelled' | 'ended' | 'missed'
  created_at: string
  connected_at?: string
  ended_at?: string
}
type ChatData = {
  messages: ChatMessage[]
  writable: boolean
  peer?: { last_read: string; seen_at: string; typing_until: string }
  calls: Call[]
}
const empty: ChatData = { messages: [], writable: false, calls: [] }
const clock = (stamp: string) =>
  new Date(stamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export function Messages({
  threads,
  selected,
  select,
  token,
  owner,
  refresh,
}: {
  threads: Conversation[]
  selected?: string
  select: (value?: string) => void
  token: string
  owner: string
  refresh: () => void
}) {
  const current = threads.find((thread) => thread.id === selected)
  return (
    <section>
      <div className="page-heading">
        <div>
          <h1>Messages</h1>
          <p>Make plans and share material with your learning partners.</p>
        </div>
      </div>
      <div className={'inbox ' + (selected ? 'thread-open' : '')}>
        <aside className="threads" aria-label="Conversations">
          <h2>Conversations</h2>
          {!threads.length && (
            <p className="muted">
              A conversation opens after a request is accepted.
            </p>
          )}
          {threads.map((thread) => {
            const name =
              thread.sender === owner
                ? thread.recipient_name
                : thread.sender_name
            return (
              <button
                className="thread"
                key={thread.id}
                aria-current={selected === thread.id ? 'true' : undefined}
                onClick={() => select(thread.id)}
              >
                <Avatar name={name} />
                <span>
                  <strong>{name}</strong>
                  <small>
                    {thread.calls.length
                      ? 'Incoming call'
                      : thread.latest?.filename ||
                        thread.latest?.body ||
                        thread.skill}
                  </small>
                </span>
                {!!thread.unread && (
                  <b aria-label={thread.unread + ' unread messages'}>
                    {thread.unread}
                  </b>
                )}
              </button>
            )
          })}
        </aside>
        {selected ? (
          <Chat
            key={selected}
            exchange={selected}
            other={
              current
                ? current.sender === owner
                  ? current.recipient_name
                  : current.sender_name
                : 'Learning partner'
            }
            token={token}
            owner={owner}
            back={() => select()}
            refresh={refresh}
          />
        ) : (
          <div className="empty-chat">
            <h3>Select a conversation</h3>
            <p>Open a thread to pick up where you left off.</p>
          </div>
        )}
      </div>
    </section>
  )
}

function Chat({
  exchange,
  other,
  token,
  owner,
  back,
  refresh,
}: {
  exchange: string
  other: string
  token: string
  owner: string
  back: () => void
  refresh: () => void
}) {
  const [data, setData] = useState<ChatData>(empty)
  const [text, setText] = useState('')
  const [earlier, setEarlier] = useState<ChatMessage[]>([])
  const [historyEnd, setHistoryEnd] = useState(false)
  const [reply, setReply] = useState<ChatMessage>()
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<number>()
  const [issue, setIssue] = useState('')
  const [network, setNetwork] = useState('Connecting…')
  const [fresh, setFresh] = useState(false)
  const lastTyping = useRef(0)
  const lastRead = useRef('')
  const upload = useRef<XMLHttpRequest | null>(null)
  const thread = useRef<HTMLDivElement>(null)
  const path = '/conversations/' + encodeURIComponent(exchange)
  const visibleMessages = [
    ...new Map(
      [...earlier, ...data.messages].map((message) => [message.id, message]),
    ).values(),
  ]
  const newest = data.messages.at(-1)
  const chatCall = data.calls.find(
    (call) => call.status === 'active' || call.status === 'ringing',
  )
  const calling = useCall({
    path,
    token,
    owner,
    current: chatCall,
    writable: data.writable,
  })

  useEffect(() => {
    let active = true
    const abort = new AbortController()
    async function connect() {
      while (active) {
        try {
          const response = await fetch(base + path + '/stream', {
            headers: { Authorization: 'Bearer ' + token },
            signal: abort.signal,
          })
          if (!response.ok || !response.body) {
            if (response.status === 401 || response.status === 404) {
              setIssue('This conversation is unavailable.')
              setNetwork('Disconnected')
              return
            }
            throw Error('Connection interrupted')
          }
          const reader = response.body.getReader()
          const decode = new TextDecoder()
          let pending = ''
          setNetwork('')
          while (active) {
            const { done, value } = await reader.read()
            if (done) break
            pending += decode.decode(value, { stream: true })
            const events = pending.split('\n\n')
            pending = events.pop() || ''
            for (const event of events)
              if (event.startsWith('data:')) {
                setData(JSON.parse(event.slice(5)) as ChatData)
                setFresh(true)
              }
          }
        } catch {
          if (!active) return
          setNetwork('Reconnecting…')
        }
        if (active) await new Promise((resolve) => setTimeout(resolve, 750))
      }
    }
    void connect()
    return () => {
      active = false
      abort.abort()
      upload.current?.abort()
    }
  }, [path, token])

  useEffect(() => {
    function heartbeat() {
      if (document.visibilityState !== 'hidden')
        void api(path + '/activity', token, 'POST', { typing: false }).catch(
          () => {},
        )
    }
    heartbeat()
    const timer = window.setInterval(heartbeat, 12000)
    return () => clearInterval(timer)
  }, [path, token])
  useEffect(() => {
    function readVisible() {
      if (
        !newest?.id ||
        lastRead.current === newest.id ||
        document.visibilityState === 'hidden'
      )
        return
      lastRead.current = newest.id
      void api(path + '/activity', token, 'POST', { message_id: newest.id })
        .then(refresh)
        .catch(() => {
          lastRead.current = ''
        })
    }
    readVisible()
    document.addEventListener('visibilitychange', readVisible)
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight
    return () => document.removeEventListener('visibilitychange', readVisible)
  }, [newest?.id, path, token, refresh])
  async function earlierMessages() {
    const first = visibleMessages[0]
    if (!first) return
    try {
      const rows = await api<ChatMessage[]>(
        path + '/history?before=' + encodeURIComponent(first.id),
        token,
      )
      setEarlier((previous) => [...rows, ...previous])
      if (rows.length < 80) setHistoryEnd(true)
    } catch (failure) {
      setIssue(errorMessage(failure))
    }
  }
  function typing(value: string) {
    setText(value)
    if (Date.now() - lastTyping.current < 2500) return
    lastTyping.current = Date.now()
    void api(path + '/activity', token, 'POST', { typing: !!value }).catch(
      () => {},
    )
  }
  async function send(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setIssue('')
    try {
      await api(
        '/exchanges/' + encodeURIComponent(exchange) + '/messages',
        token,
        'POST',
        { body: text, reply_to: reply?.id },
      )
      setText('')
      setReply(undefined)
      refresh()
    } catch (failure) {
      setIssue(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }
  function uploadFile(file?: File) {
    if (!file) return
    setIssue('')
    if (file.size > 5 * 1024 * 1024) {
      setIssue('Files must be 5 MB or smaller.')
      return
    }
    const request = new XMLHttpRequest()
    upload.current = request
    request.open(
      'POST',
      base + path + '/attachments?filename=' + encodeURIComponent(file.name),
    )
    request.setRequestHeader('Authorization', 'Bearer ' + token)
    request.setRequestHeader('Content-Type', 'application/octet-stream')
    request.upload.onprogress = (event) => {
      if (event.lengthComputable)
        setProgress(Math.round((event.loaded / event.total) * 100))
    }
    request.onload = () => {
      if (request.status < 200 || request.status >= 300) {
        let message = 'Upload failed.'
        try {
          message = JSON.parse(request.responseText).detail || message
        } catch {
          /* retain fallback */
        }
        setIssue(typeof message === 'string' ? message : 'Upload failed.')
      } else refresh()
      setProgress(undefined)
    }
    request.onerror = () => {
      setIssue('Upload interrupted. Try again.')
      setProgress(undefined)
    }
    setProgress(0)
    request.send(file)
  }

  const peerTyping =
    !!data.peer && new Date(data.peer.typing_until).getTime() > Date.now()
  const online =
    !!data.peer && Date.now() - new Date(data.peer.seen_at).getTime() < 22000
  return (
    <section className="open-thread">
      <header className="chat-head">
        <button
          className="icon-button mobile-back"
          aria-label="Back to conversations"
          onClick={back}
        >
          <ChevronLeft size={20} />
        </button>
        <Avatar name={other} />
        <div>
          <h2>{other}</h2>
          <small>
            {network ||
              (peerTyping
                ? 'Typing…'
                : online
                  ? 'Active in this chat'
                  : 'Away from this chat')}
          </small>
        </div>
        <div className="actions chat-call-buttons">
          {data.writable && (
            <>
              <button
                className="icon-button"
                aria-label="Start audio call"
                disabled={!!chatCall || calling.busy}
                onClick={() => void calling.start('audio')}
              >
                <Phone size={19} />
              </button>
              <button
                className="icon-button"
                aria-label="Start video call"
                disabled={!!chatCall || calling.busy}
                onClick={() => void calling.start('video')}
              >
                <Video size={19} />
              </button>
            </>
          )}
        </div>
      </header>
      {chatCall && (
        <div className="call-panel stack">
          <strong>
            {chatCall.status === 'ringing'
              ? chatCall.caller === owner
                ? 'Calling…'
                : 'Incoming ' + chatCall.kind + ' call'
              : calling.connection + ' · ' + calling.duration}
          </strong>
          {chatCall.kind === 'video' && chatCall.status === 'active' && (
            <div className="videos">
              <video
                ref={calling.remoteVideo}
                autoPlay
                playsInline
                aria-label="Remote participant"
              />
              <video
                ref={calling.localVideo}
                autoPlay
                playsInline
                muted
                aria-label="Your camera"
              />
            </div>
          )}
          {chatCall.kind === 'audio' && (
            <audio ref={calling.remoteAudio} autoPlay />
          )}
          <div className="actions">
            {chatCall.status === 'ringing' ? (
              chatCall.caller === owner ? (
                <button
                  className="button small"
                  onClick={() => void calling.action(chatCall, 'cancel')}
                >
                  Cancel call
                </button>
              ) : (
                <>
                  <button
                    className="button primary small"
                    disabled={calling.busy || !data.writable}
                    onClick={() => void calling.accept(chatCall)}
                  >
                    Accept call
                  </button>
                  <button
                    className="button small"
                    onClick={() => void calling.action(chatCall, 'reject')}
                  >
                    Reject
                  </button>
                </>
              )
            ) : (
              <>
                <button
                  className="icon-button"
                  aria-label={
                    calling.mic ? 'Mute microphone' : 'Unmute microphone'
                  }
                  onClick={calling.toggleMic}
                >
                  {calling.mic ? <Mic size={18} /> : <MicOff size={18} />}
                </button>
                {chatCall.kind === 'video' && (
                  <button
                    className="icon-button"
                    aria-label={
                      calling.camera ? 'Turn camera off' : 'Turn camera on'
                    }
                    onClick={calling.toggleCamera}
                  >
                    {calling.camera ? (
                      <Camera size={18} />
                    ) : (
                      <VideoOff size={18} />
                    )}
                  </button>
                )}
                <button
                  className="button small"
                  onClick={() => void calling.action(chatCall, 'end')}
                >
                  <PhoneOff size={17} /> End call
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {calling.error && (
        <p className="error" role="alert">
          {calling.error}
        </p>
      )}
      <div
        className="message-log"
        ref={thread}
        aria-label="Message history"
        tabIndex={0}
      >
        {!fresh ? (
          <p className="muted">Loading conversation…</p>
        ) : (
          !data.messages.length && (
            <p className="muted">
              Break the ice by sharing what you’d like to learn.
            </p>
          )
        )}
        {data.calls
          .filter((call) => !['ringing', 'active'].includes(call.status))
          .slice(0, 4)
          .reverse()
          .map((call) => (
            <p className="call-log" key={call.id}>
              {call.kind} call · {call.status} · {clock(call.created_at)}
            </p>
          ))}
        {data.messages.length === 80 && !historyEnd && (
          <button
            className="text-button self-center"
            onClick={() => void earlierMessages()}
          >
            Load earlier messages
          </button>
        )}
        {visibleMessages.map((message) => {
          const own = message.author === owner
          const original = visibleMessages.find(
            (value) => value.id === message.reply_to,
          )
          return (
            <div
              className={'message-row ' + (own ? 'own' : '')}
              key={message.id}
            >
              <div className="bubble">
                {message.reply_to && (
                  <blockquote>
                    {original?.body || original?.filename || 'Earlier message'}
                  </blockquote>
                )}
                {!!message.body && <p>{message.body}</p>}
                {message.filename && (
                  <Attachment message={message} path={path} token={token} />
                )}
                <small>
                  {clock(message.created_at)}
                  {own &&
                  data.peer?.last_read &&
                  data.peer.last_read >= message.created_at
                    ? ' · Read'
                    : ''}
                </small>
              </div>
              {data.writable && (
                <button
                  className="icon-button reply-button"
                  aria-label="Reply to message"
                  onClick={() => setReply(message)}
                >
                  <Reply size={16} />
                </button>
              )}
            </div>
          )
        })}
      </div>
      {issue && (
        <p className="error" role="alert">
          {issue}
        </p>
      )}
      {progress !== undefined && (
        <div className="upload-progress">
          <progress max={100} value={progress} />
          <small>Uploading {progress}%</small>
        </div>
      )}
      {data.writable && (
        <form className="composer" onSubmit={send}>
          {reply && (
            <div className="reply-preview">
              <span>Replying to {reply.body || reply.filename}</span>
              <button
                type="button"
                className="text-button"
                onClick={() => setReply(undefined)}
              >
                Dismiss
              </button>
            </div>
          )}
          <label
            className="attach-label icon-button"
            aria-label="Attach a file"
          >
            <Paperclip size={20} />
            <input
              type="file"
              aria-label="Attach a file"
              disabled={progress !== undefined}
              accept=".jpg,.jpeg,.png,.webp,.pdf,.docx,.pptx,.txt,.md,.csv"
              onChange={(event) => {
                uploadFile(event.target.files?.[0])
                event.target.value = ''
              }}
            />
          </label>
          <input
            aria-label="Message"
            value={text}
            onChange={(event) => typing(event.target.value)}
            maxLength={1500}
            placeholder="Write a message…"
          />
          <button
            type="button"
            className="icon-button"
            aria-label="Add waving hand emoji"
            onClick={() => typing(text + ' 👋')}
          >
            ☺
          </button>
          <button
            className="button primary"
            aria-label="Send message"
            disabled={busy || !text.trim()}
          >
            <Send size={18} />
          </button>
        </form>
      )}
    </section>
  )
}

function Attachment({
  message,
  path,
  token,
}: {
  message: ChatMessage
  path: string
  token: string
}) {
  const [source, setSource] = useState('')
  const [error, setError] = useState('')
  const url = base + path + '/attachments/' + encodeURIComponent(message.id)
  useEffect(() => {
    if (!message.mime?.startsWith('image/')) return
    let asset = ''
    const abort = new AbortController()
    fetch(url + '?preview=true', {
      headers: { Authorization: 'Bearer ' + token },
      signal: abort.signal,
    })
      .then((response) => {
        if (!response.ok) throw Error('Image unavailable')
        return response.blob()
      })
      .then((blob) => {
        if (!abort.signal.aborted) {
          asset = URL.createObjectURL(blob)
          setSource(asset)
        }
      })
      .catch(() => {})
    return () => {
      abort.abort()
      if (asset) URL.revokeObjectURL(asset)
    }
  }, [url, token, message.mime])
  async function download() {
    setError('')
    try {
      const response = await fetch(url, {
        headers: { Authorization: 'Bearer ' + token },
      })
      if (!response.ok) throw Error('Download unavailable')
      const asset = URL.createObjectURL(await response.blob())
      const anchor = document.createElement('a')
      anchor.href = asset
      anchor.download = message.filename || 'attachment'
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(asset), 3000)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }
  return (
    <div className="attachment">
      {source && <img alt={message.filename} src={source} />}
      <button
        type="button"
        className="text-button"
        onClick={() => void download()}
      >
        <Download size={15} /> {message.filename} ·{' '}
        {Math.max(1, Math.round((message.file_size || 0) / 1024))} KB
      </button>
      {error && <small role="alert">{error}</small>}
    </div>
  )
}
