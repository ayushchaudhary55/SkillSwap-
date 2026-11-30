import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Bell,
  CalendarDays,
  ChevronRight,
  Compass,
  Handshake,
  House,
  LogOut,
  Menu,
  MessageCircle,
  Settings,
  UserRound,
  Wallet,
  X,
} from 'lucide-react'
import { createRoot } from 'react-dom/client'
import {
  api,
  ApiError,
  errorMessage,
  isDemo,
  type Dashboard,
  type Exchange,
  type Profile,
} from './api'
import {
  AuthPage,
  Logo,
  beginProvider,
  sessionKey,
  type Providers,
  type Session,
} from './auth-v2'
import { Avatar, Onboarding, People, completion } from './people'
import { ExchangePanel } from './dashboard'
import { Messages, type Conversation } from './messages'
import './style.css'

type Account = { id: string; profile: Profile | null }
type Notice = {
  id: string
  exchange_id: string
  kind: string
  created_at: string
  read_at: string | null
  member: string
  skill: string
}
const navigation = [
  ['home', 'Home', House],
  ['people', 'Discover people', Compass],
  ['requests', 'Swap requests', Handshake],
  ['messages', 'Messages', MessageCircle],
  ['sessions', 'Learning sessions', CalendarDays],
  ['notifications', 'Notifications', Bell],
  ['profile', 'My profile', UserRound],
  ['settings', 'Settings', Settings],
] as const
type Page = (typeof navigation)[number][0]

const date = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

function storedSession(): Session | undefined {
  try {
    return (
      JSON.parse(
        localStorage.getItem(sessionKey) ||
          sessionStorage.getItem(sessionKey) ||
          'null',
      ) || undefined
    )
  } catch {
    return undefined
  }
}
const savedOAuth = window.location.search
if (
  new URLSearchParams(savedOAuth).has('code') ||
  new URLSearchParams(savedOAuth).has('error')
) {
  history.replaceState(null, '', window.location.pathname)
}

function App() {
  const [providers, setProviders] = useState<Providers>()
  const [session, setSession] = useState<Session | undefined>(storedSession)
  const [account, setAccount] = useState<Account>()
  const [page, setPage] = useState<Page>('home')
  const [thread, setThread] = useState<string>()
  const [dash, setDash] = useState<Dashboard>()
  const [threads, setThreads] = useState<Conversation[]>([])
  const [notices, setNotices] = useState<Notice[]>([])
  const [issue, setIssue] = useState('')
  const [callbackError, setCallbackError] = useState('')
  const [menu, setMenu] = useState(false)
  const [revision, setRevision] = useState(0)
  const [profileSaved, setProfileSaved] = useState(false)
  const refreshPending = useRef<Promise<Session> | undefined>(undefined)
  const signInVersion = useRef(0)
  const token = session?.access_token || ''

  const persist = useCallback(
    (next: Session, remember = localStorage.getItem(sessionKey) !== null) => {
      localStorage.removeItem(sessionKey)
      sessionStorage.removeItem(sessionKey)
      ;(remember && !isDemo ? localStorage : sessionStorage).setItem(
        sessionKey,
        JSON.stringify(next),
      )
      setSession(next)
    },
    [],
  )
  const begin = useCallback(
    (next: Session, remember = true) => {
      ++signInVersion.current
      setCallbackError('')
      setIssue('')
      setAccount(undefined)
      setPage('home')
      persist(next, remember)
    },
    [persist],
  )
  const end = useCallback(() => {
    ++signInVersion.current
    localStorage.removeItem(sessionKey)
    sessionStorage.removeItem(sessionKey)
    setSession(undefined)
    setAccount(undefined)
    setDash(undefined)
    setThreads([])
    setNotices([])
    setPage('home')
    setThread(undefined)
    setIssue('')
  }, [])

  const refreshSession = useCallback(
    async (current: Session) => {
      if (!current.refresh_token) throw new ApiError('Session expired', 401)
      const version = signInVersion.current
      if (!refreshPending.current) {
        let next: Promise<Session>
        const exchange = async () => {
          const latest = storedSession()
          if (
            latest?.refresh_token &&
            latest.refresh_token !== current.refresh_token
          )
            return latest
          const updated = await api<Session>('/auth/refresh', '', 'POST', {
            refresh_token: current.refresh_token,
          })
          if (signInVersion.current === version) persist(updated)
          return updated
        }
        const request = async (): Promise<Session> =>
          navigator.locks
            ? await navigator.locks.request('skillswap-auth-refresh', exchange)
            : await exchange()
        next = request()
          .then((updated) => {
            if (signInVersion.current === version) setSession(updated)
            return updated
          })
          .finally(() => {
            if (refreshPending.current === next)
              refreshPending.current = undefined
          })
        refreshPending.current = next
      }
      return refreshPending.current
    },
    [persist],
  )

  useEffect(() => {
    api<Providers>('/health')
      .then(setProviders)
      .catch((failure) => setCallbackError(errorMessage(failure)))
    if (isDemo) return
    const params = new URLSearchParams(savedOAuth)
    const code = params.get('code')
    if (params.has('error')) {
      sessionStorage.removeItem('skillswap-oauth')
      setCallbackError('Sign-in did not finish. Try again.')
      return
    }
    if (!code) return
    const record = sessionStorage.getItem('skillswap-oauth')
    sessionStorage.removeItem('skillswap-oauth')
    if (!record) {
      setCallbackError('Sign-in expired. Start again from this browser.')
      return
    }
    try {
      const { verifier, remember, expected_user } = JSON.parse(record) as {
        verifier: string
        remember: boolean
        expected_user?: string
      }
      api<Session>('/auth/callback', '', 'POST', {
        code,
        verifier,
        expected_user,
      })
        .then((value) => begin(value, remember))
        .catch((failure) => setCallbackError(errorMessage(failure)))
    } catch {
      setCallbackError('Sign-in expired. Try again.')
    }
  }, [begin])

  useEffect(() => {
    if (!session) return
    let active = true
    api<Account>('/me', session.access_token)
      .then((value) => {
        if (active) {
          setAccount(value)
          setIssue('')
        }
      })
      .catch(async (failure) => {
        if (!active) return
        if (failure instanceof ApiError && failure.status === 401) {
          try {
            await refreshSession(session)
          } catch (refreshError) {
            if (active) {
              end()
              setCallbackError(errorMessage(refreshError))
            }
          }
        } else setIssue(errorMessage(failure))
      })
    return () => {
      active = false
    }
  }, [session, revision, end, refreshSession])

  useEffect(() => {
    if (!session?.refresh_token) return
    let expires = 0
    try {
      const part = session.access_token.split('.')[1]
      expires =
        JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000
    } catch {
      return
    }
    const timer = window.setTimeout(
      () => void refreshSession(session).catch(() => {}),
      Math.max(5000, expires - Date.now() - 90000),
    )
    return () => clearTimeout(timer)
  }, [session, refreshSession])

  const reload = useCallback(async () => {
    if (!account?.profile || !token) return
    const version = signInVersion.current
    const results = await Promise.allSettled([
      api<Dashboard>('/dashboard', token),
      api<Conversation[]>('/conversations', token),
      api<Notice[]>('/notifications', token),
    ])
    if (version !== signInVersion.current) return
    if (results[0].status === 'fulfilled') setDash(results[0].value)
    if (results[1].status === 'fulfilled') setThreads(results[1].value)
    if (results[2].status === 'fulfilled') setNotices(results[2].value)
    const rejected = results.find((result) => result.status === 'rejected')
    if (rejected?.status === 'rejected') {
      if (
        rejected.reason instanceof ApiError &&
        rejected.reason.status === 401 &&
        session
      ) {
        try {
          await refreshSession(session)
        } catch {
          end()
          setCallbackError('Your session ended. Sign in again.')
        }
      } else setIssue(errorMessage(rejected.reason))
    } else setIssue('')
  }, [account?.profile, token, session, end, refreshSession])

  useEffect(() => {
    if (!account?.profile) return
    void reload()
    const timer = window.setInterval(() => void reload(), 3500)
    return () => clearInterval(timer)
  }, [account?.profile, reload])

  const refreshWorkspace = useCallback(() => {
    void reload()
  }, [reload])

  function go(next: Page) {
    setPage(next)
    setMenu(false)
    window.scrollTo(0, 0)
  }
  function chat(id: string) {
    setThread(id)
    go('messages')
  }
  async function logout() {
    end()
    try {
      await api('/auth/logout', token, 'POST')
    } catch (failure) {
      if (!(failure instanceof ApiError && failure.status === 401))
        setCallbackError(
          'Signed out here. The server did not confirm revocation.',
        )
    }
  }

  if (!session)
    return (
      <AuthPage
        providers={providers}
        complete={begin}
        callbackError={callbackError}
      />
    )
  if (!account)
    return (
      <main className="boot stack">
        <Logo />
        <p role={issue ? 'alert' : 'status'}>
          {issue || 'Opening your workspace…'}
        </p>
        {issue && (
          <button className="button" onClick={() => setRevision(revision + 1)}>
            Retry
          </button>
        )}
        <button className="text-button" onClick={() => void logout()}>
          Sign out
        </button>
      </main>
    )
  if (!account.profile)
    return (
      <main className="onboard-shell">
        <div className="onboard-top">
          <Logo />
          <button className="text-button" onClick={() => void logout()}>
            Sign out
          </button>
        </div>
        <Onboarding
          token={token}
          profile={null}
          done={() => {
            setRevision(revision + 1)
            go('home')
          }}
        />
      </main>
    )
  const profile = account.profile
  const swaps = dash?.exchanges || []
  const requestCount = swaps.filter(
    (item) => item.recipient === account.id && item.status === 'pending',
  ).length
  const unread = threads.reduce((sum, item) => sum + item.unread, 0)
  const unreadNotices = notices.filter((item) => !item.read_at).length
  const incoming = threads.find(
    (item) => item.calls.length && !(page === 'messages' && thread === item.id),
  )
  const countFor = (item: Page) =>
    item === 'requests'
      ? requestCount
      : item === 'messages'
        ? unread
        : item === 'notifications'
          ? unreadNotices
          : 0
  const panels = (items: Exchange[]) => (
    <div className="request-list">
      {items.map((item) => (
        <ExchangePanel
          key={item.id}
          exchange={item}
          owner={account.id}
          token={token}
          refresh={reload}
          openChat={chat}
        />
      ))}
    </div>
  )

  return (
    <div className="workspace">
      <a href="#workspace-content" className="skip">
        Skip to content
      </a>
      <header className="mobile-header">
        <Logo />
        <button
          className="icon-button"
          aria-label={menu ? 'Close menu' : 'Open menu'}
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          {menu ? <X size={21} /> : <Menu size={21} />}
        </button>
      </header>
      <aside className={'sidebar ' + (menu ? 'visible' : '')}>
        <button className="sidebar-brand" onClick={() => go('home')}>
          <Logo />
        </button>
        <nav aria-label="Workspace">
          {navigation.map(([id, label, Icon]) => (
            <button
              key={id}
              aria-current={page === id ? 'page' : undefined}
              onClick={() => go(id)}
            >
              <Icon size={19} />
              <span>{label}</span>
              {countFor(id) > 0 && <b>{countFor(id)}</b>}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <button className="sidebar-account" onClick={() => go('profile')}>
            <Avatar name={profile.name} photo={profile.details?.photo} />
            <span>
              <strong>{profile.name}</strong>
              <small>{isDemo ? 'Demo account' : 'View my profile'}</small>
            </span>
          </button>
          <button className="logout" onClick={() => void logout()}>
            <LogOut size={18} /> Logout
          </button>
        </div>
      </aside>
      <main className="workspace-content" id="workspace-content">
        {isDemo && (
          <p className="demo-note workspace-demo">
            Recruiter demo · Fictional members and synthetic data
          </p>
        )}
        {callbackError && (
          <p className="error" role="alert">
            {callbackError}
          </p>
        )}
        {issue && (
          <p className="error" role="alert">
            {issue}{' '}
            <button className="text-button" onClick={() => void reload()}>
              Retry
            </button>
          </p>
        )}
        {incoming && (
          <div className="incoming actions" role="status">
            <strong>Incoming {incoming.calls[0].kind} call</strong>
            <button className="button small" onClick={() => chat(incoming.id)}>
              Open chat
            </button>
          </div>
        )}
        {page === 'home' && (
          <>
            <div className="home-welcome">
              <div>
                <h1>Welcome, {profile.name.split(' ')[0]}.</h1>
                <p>Make time for what you want to learn next.</p>
                <button className="button primary" onClick={() => go('people')}>
                  Discover people <ChevronRight size={17} />
                </button>
              </div>
            </div>
            <div className="home-columns">
              <section className="panel stack">
                <h2>Pending requests</h2>
                <p>
                  {requestCount
                    ? requestCount + ' waiting for your response'
                    : 'You’re caught up on requests.'}
                </p>
                <button
                  className="text-button self-start"
                  onClick={() => go('requests')}
                >
                  View swap requests
                </button>
              </section>
              <section className="panel stack">
                <h2>Upcoming sessions</h2>
                {swaps
                  .filter(
                    (item) =>
                      item.starts_at &&
                      item.session_status === 'confirmed' &&
                      Date.parse(item.starts_at) > Date.now(),
                  )
                  .slice(0, 3)
                  .map((item) => (
                    <p key={item.id}>
                      {item.skill} · {date(item.starts_at!)}
                    </p>
                  ))}
                {!swaps.some(
                  (item) =>
                    item.session_status === 'confirmed' &&
                    item.starts_at &&
                    Date.parse(item.starts_at) > Date.now(),
                ) && <p>No upcoming sessions.</p>}
                <button
                  className="text-button self-start"
                  onClick={() => go('sessions')}
                >
                  View sessions
                </button>
              </section>
              <section className="panel stack">
                <h2>Recent conversations</h2>
                {threads.slice(0, 3).map((item) => (
                  <button
                    key={item.id}
                    className="text-button"
                    onClick={() => chat(item.id)}
                  >
                    {item.sender === account.id
                      ? item.recipient_name
                      : item.sender_name}
                  </button>
                ))}
                {!threads.length && (
                  <p>Your accepted swaps will appear here.</p>
                )}
              </section>
            </div>
            <div className="section-label">
              <h2>Recommended partners</h2>
              <button className="text-button" onClick={() => go('people')}>
                See all
              </button>
            </div>
            <People
              token={token}
              profile={profile}
              compact
              afterRequest={() => {
                void reload()
                go('requests')
              }}
            />
          </>
        )}
        {page === 'people' && (
          <People
            token={token}
            profile={profile}
            afterRequest={() => {
              void reload()
              go('requests')
            }}
          />
        )}
        {page === 'requests' && (
          <Requests
            items={swaps}
            owner={account.id}
            panels={panels}
            loading={!dash}
          />
        )}
        {page === 'messages' && (
          <Messages
            threads={threads}
            selected={thread}
            select={setThread}
            token={token}
            owner={account.id}
            refresh={refreshWorkspace}
          />
        )}
        {page === 'sessions' && (
          <Sessions items={swaps} panels={panels} loading={!dash} />
        )}
        {page === 'notifications' && (
          <Notifications
            notices={notices}
            read={async () => {
              await api('/notifications/read', token, 'POST')
              await reload()
            }}
            chat={chat}
            requests={() => go('requests')}
          />
        )}
        {page === 'profile' && (
          <>
            {profileSaved && (
              <p role="status" className="demo-note">
                Profile saved.
              </p>
            )}
            <Onboarding
              key={revision}
              token={token}
              profile={profile}
              done={() => {
                setRevision(revision + 1)
                setProfileSaved(true)
              }}
            />
          </>
        )}
        {page === 'settings' && (
          <SettingsPage
            token={token}
            profile={profile}
            dash={dash}
            providers={providers}
            logout={() => void logout()}
          />
        )}
      </main>
    </div>
  )
}

function Requests({
  items,
  owner,
  panels,
  loading,
}: {
  items: Exchange[]
  owner: string
  panels: (rows: Exchange[]) => React.ReactNode
  loading: boolean
}) {
  const [tab, setTab] = useState('Received')
  const labels = ['Received', 'Sent', 'Accepted', 'Declined', 'Completed']
  const visible = items.filter((item) =>
    tab === 'Received'
      ? item.status === 'pending' && item.recipient === owner
      : tab === 'Sent'
        ? item.status === 'pending' && item.sender === owner
        : item.status === tab.toLowerCase(),
  )
  return (
    <section>
      <div className="page-heading">
        <div>
          <h1>Swap requests</h1>
          <p>Manage the lessons you’ve offered and requested.</p>
        </div>
      </div>
      <div className="section-tabs" aria-label="Request status">
        {labels.map((label) => (
          <button
            key={label}
            aria-pressed={tab === label}
            onClick={() => setTab(label)}
          >
            {label === 'Completed'
              ? 'Completed exchanges'
              : label + ' requests'}
          </button>
        ))}
      </div>
      {loading ? (
        <p className="panel" role="status">
          Loading requests…
        </p>
      ) : visible.length ? (
        panels(visible)
      ) : (
        <p className="panel muted">No {tab.toLowerCase()} requests here yet.</p>
      )}
      {tab === 'Sent' && items.some((item) => item.status === 'cancelled') && (
        <details className="panel">
          <summary>Cancelled requests</summary>
          {panels(items.filter((item) => item.status === 'cancelled'))}
        </details>
      )}
    </section>
  )
}

function Sessions({
  items,
  panels,
  loading,
}: {
  items: Exchange[]
  panels: (rows: Exchange[]) => React.ReactNode
  loading: boolean
}) {
  const active = items.filter((item) => item.status === 'accepted')
  const done = items.filter((item) => item.status === 'completed')
  return (
    <section className="stack">
      <div className="page-heading">
        <div>
          <h1>Learning sessions</h1>
          <p>
            Agree on a time, meet in your private chat and confirm your lesson.
          </p>
        </div>
      </div>
      <h2>Upcoming and unscheduled</h2>
      {loading ? (
        <p role="status">Loading sessions…</p>
      ) : active.length ? (
        panels(active)
      ) : (
        <p className="panel muted">
          Accept a swap request to schedule a session.
        </p>
      )}
      <h2>Completed sessions</h2>
      {done.length ? (
        panels(done)
      ) : (
        <p className="panel muted">Completed sessions will appear here.</p>
      )}
    </section>
  )
}

const noticeText: Record<string, string> = {
  request: 'New swap request',
  accepted: 'Your swap request was accepted',
  declined: 'Your swap request was declined',
  cancelled: 'A swap was cancelled',
  completed: 'Your exchange was completed',
}
function Notifications({
  notices,
  read,
  chat,
  requests,
}: {
  notices: Notice[]
  read: () => Promise<void>
  chat: (id: string) => void
  requests: () => void
}) {
  const [error, setError] = useState('')
  return (
    <section>
      <div className="page-heading">
        <div>
          <h1>Notifications</h1>
          <p>Updates on the exchanges you’re part of.</p>
        </div>
        {notices.some((item) => !item.read_at) && (
          <button
            className="button"
            onClick={() =>
              void read().catch((failure) => setError(errorMessage(failure)))
            }
          >
            Mark all read
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="panel stack">
        {notices.length ? (
          notices.map((item) => (
            <article className="notification" key={item.id}>
              <Bell size={18} />
              <div>
                <strong>{noticeText[item.kind] || item.kind}</strong>
                <p>
                  {item.member} · {item.skill}
                </p>
                <small>
                  {date(item.created_at)}
                  {!item.read_at ? ' · Unread' : ''}
                </small>
              </div>
              <button
                className="button small"
                onClick={() =>
                  item.kind === 'accepted' ? chat(item.exchange_id) : requests()
                }
              >
                {item.kind === 'accepted' ? 'Open chat' : 'View requests'}
              </button>
            </article>
          ))
        ) : (
          <p className="muted">You have no notifications yet.</p>
        )}
      </div>
    </section>
  )
}

function SettingsPage({
  token,
  profile,
  dash,
  providers,
  logout,
}: {
  token: string
  profile: Profile
  dash?: Dashboard
  providers?: Providers
  logout: () => void
}) {
  const [blocks, setBlocks] = useState<{ id: string; name: string }[]>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let active = true
    api<{ id: string; name: string }[]>('/blocks', token)
      .then((result) => {
        if (active) setBlocks(result)
      })
      .catch((failure) => {
        if (active) setError(errorMessage(failure))
      })
    return () => {
      active = false
    }
  }, [token, revision])
  return (
    <section className="stack">
      <div className="page-heading">
        <div>
          <h1>Settings</h1>
          <p>Manage your account, privacy and time credits.</p>
        </div>
      </div>
      <div className="panel stack">
        <h2>Account</h2>
        <p>
          {profile.name} · Profile {completion(profile)}% complete
        </p>
        <button className="button self-start" onClick={logout}>
          Logout
        </button>
        {!isDemo && providers?.linking && (
          <div className="actions">
            {(['google', 'apple'] as const)
              .filter((provider) => providers[provider])
              .map((provider) => (
                <button
                  key={provider}
                  className="button small"
                  onClick={() =>
                    void beginProvider(
                      provider,
                      localStorage.getItem(sessionKey) !== null,
                      { token, owner: profile.id },
                    ).catch((failure) => setError(errorMessage(failure)))
                  }
                >
                  Link {provider === 'google' ? 'Google' : 'Apple'}
                </button>
              ))}
          </div>
        )}
      </div>
      <div className="panel stack">
        <h2>Blocked members</h2>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {blocks?.length ? (
          blocks.map((item) => (
            <div className="actions" key={item.id}>
              {item.name}
              <button
                className="button small"
                onClick={async () => {
                  try {
                    await api(
                      '/blocks/' + encodeURIComponent(item.id) + '/unblock',
                      token,
                      'POST',
                    )
                    setRevision(revision + 1)
                  } catch (failure) {
                    setError(errorMessage(failure))
                  }
                }}
              >
                Unblock
              </button>
            </div>
          ))
        ) : (
          <p className="muted">
            {blocks
              ? 'No blocked members.'
              : error
                ? ''
                : 'Loading blocked members…'}
          </p>
        )}
      </div>
      <div className="panel stack">
        <h2>
          <Wallet size={20} /> Time credits
        </h2>
        <p>
          {dash?.wallet.available ?? 0} available · {dash?.wallet.reserved ?? 0}{' '}
          reserved
        </p>
        {dash?.ledger.map((item) => (
          <div className="ledger-row" key={item.id}>
            <span className="capitalize">{item.kind}</span>
            <small>{date(item.created_at)}</small>
            <span>
              {item.available >= 0 ? '+' : ''}
              {item.available} available · {item.reserved >= 0 ? '+' : ''}
              {item.reserved} reserved
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
