import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownUp,
  BookOpen,
  Camera,
  Clock3,
  Code2,
  Compass,
  Guitar,
  Languages,
  LayoutGrid,
  Palette,
  Search,
  Sparkles,
  Utensils,
  type LucideIcon,
} from 'lucide-react'
import {
  api,
  ApiError,
  categories,
  errorMessage,
  type Card,
  type Profile,
  type Skill,
} from './api'
import { AuthForm, Modal, ProfileForm, RequestForm } from './forms'
import { DashboardPage } from './dashboard'
import './style.css'

const glyphs: Record<string, LucideIcon> = {
  Technology: Code2,
  Design: Palette,
  Languages,
  Creative: Camera,
  Lifestyle: Utensils,
}
const tones: Record<string, string> = {
  Technology: 'blue',
  Design: 'purple',
  Languages: 'peach',
  Creative: 'mint',
  Lifestyle: 'peach',
}
type Account = { id: string; profile: Profile | null }
type PublicReview = { author: string; rating: number; body: string }
type Dialog = 'auth' | 'profile' | 'request' | 'reviews'

function App() {
  const [mode, setMode] = useState<string>()
  const [token, setToken] = useState(
    () => sessionStorage.getItem('skillswap-token') || '',
  )
  const [account, setAccount] = useState<Account>()
  const [accountError, setAccountError] = useState('')
  const [page, setPage] = useState<'explore' | 'dashboard'>('explore')
  const [dialog, setDialog] = useState<Dialog>()
  const queuedRequest = useRef(false)
  const [selection, setSelection] = useState<{ card: Card; skill: Skill }>()
  const [revision, setRevision] = useState(0)
  const [notice, setNotice] = useState('')

  function changeToken(value: string) {
    if (value) sessionStorage.setItem('skillswap-token', value)
    else sessionStorage.removeItem('skillswap-token')
    setAccount(undefined)
    setToken(value)
    setAccountError('')
    if (!value) {
      queuedRequest.current = false
      setPage('explore')
      setSelection(undefined)
      setDialog(undefined)
      setNotice('')
    }
  }

  async function signOut() {
    const previous = token
    changeToken('')
    try {
      await api('/auth/logout', previous, 'POST')
    } catch (failure) {
      if (!(failure instanceof ApiError && failure.status === 401)) {
        setNotice(
          'Signed out here. The server could not confirm the session ended.',
        )
      }
    }
  }

  useEffect(() => {
    api<{ mode: string }>('/health')
      .then((result) => setMode(result.mode))
      .catch(() => setMode(undefined))
  }, [])
  useEffect(() => {
    if (!token) return
    let active = true
    api<Account>('/me', token)
      .then((result) => {
        if (!active) return
        setAccount(result)
        setAccountError('')
        if (!result.profile) setDialog('profile')
        else if (queuedRequest.current) {
          queuedRequest.current = false
          setDialog('request')
        }
      })
      .catch((error) => {
        if (!active) return
        if (error instanceof ApiError && error.status === 401) {
          changeToken('')
          setDialog('auth')
        }
        setAccountError(errorMessage(error))
      })
    return () => {
      active = false
    }
  }, [token, revision])

  function dashboard() {
    if (!token) {
      setDialog('auth')
      return
    }
    setPage('dashboard')
    window.scrollTo(0, 0)
  }
  function explore() {
    setPage('explore')
    window.scrollTo(0, 0)
  }
  function request(card: Card, skill: Skill) {
    setSelection({ card, skill })
    queuedRequest.current = !account?.profile
    setDialog(!token ? 'auth' : account?.profile ? 'request' : 'profile')
  }

  return (
    <>
      <header className="topbar">
        <div className="shell header-inner">
          <button className="wordmark" onClick={explore}>
            <span className="logo">
              <ArrowDownUp size={20} />
            </span>
            Skill<span>Swap</span>
          </button>
          <nav aria-label="Main navigation">
            <button
              onClick={explore}
              aria-current={page === 'explore' ? 'page' : undefined}
            >
              <Compass size={17} /> Explore
            </button>
            <button
              onClick={dashboard}
              aria-current={page === 'dashboard' ? 'page' : undefined}
            >
              <LayoutGrid size={16} /> Dashboard
            </button>
          </nav>
          <div className="account-actions">
            {token ? (
              <>
                <button
                  className="button small"
                  onClick={() => setDialog('profile')}
                >
                  Profile
                </button>
                <button className="text-button" onClick={() => void signOut()}>
                  Sign out
                </button>
              </>
            ) : (
              <button
                className="button primary small"
                onClick={() => setDialog('auth')}
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>
      {mode === 'demo' && (
        <div className="demo-banner">
          <span className="demo-dot" /> Demo mode <span>·</span> Sample accounts
          and data. Use test details only.
        </div>
      )}
      {accountError && (
        <div className="shell global-state">
          <p className="error" role="alert">
            {accountError}
          </p>
          {token && (
            <button
              className="button small"
              onClick={() => setRevision((value) => value + 1)}
            >
              Retry account
            </button>
          )}
        </div>
      )}
      {notice && (
        <div className="shell global-state" role="status">
          {notice}
          <button className="text-button" onClick={() => setNotice('')}>
            Dismiss
          </button>
        </div>
      )}
      {page === 'dashboard' &&
        token &&
        (account ? (
          <DashboardPage key={account.id} token={token} owner={account.id} />
        ) : (
          <p className="shell global-state" role="status">
            Loading your account…
          </p>
        ))}
      {page === 'explore' && (
        <main>
          <section className="hero">
            <div className="shell hero-grid">
              <div className="hero-copy">
                <p className="eyebrow">
                  <Sparkles size={16} /> A community for curious people
                </p>
                <h1>
                  Learn by
                  <br /> <em>sharing.</em>
                </h1>
                <p>
                  Trade what you know for what you want to learn. Swap lessons
                  directly or earn time credits by teaching.
                </p>
                <div className="actions">
                  <a className="button primary" href="#discover">
                    Explore skills
                  </a>
                  <a className="button soft" href="#how">
                    How it works
                  </a>
                </div>
              </div>
              <div className="hero-art" aria-hidden="true">
                <div className="orbit orbit-one" />
                <div className="orbit orbit-two" />
                <Sparkles className="art-sparkle" size={34} />
                <div className="swap-tile teach">
                  <span className="tile-icon">
                    <Code2 size={27} />
                  </span>
                  <div>
                    <small>YOU TEACH</small>
                    <strong>Python</strong>
                  </div>
                </div>
                <div className="swap-icon">
                  <ArrowDownUp size={28} />
                </div>
                <div className="swap-tile learn">
                  <span className="tile-icon">
                    <Palette size={27} />
                  </span>
                  <div>
                    <small>YOU LEARN</small>
                    <strong>Figma</strong>
                  </div>
                </div>
              </div>
            </div>
          </section>
          <Marketplace
            token={token}
            profile={account?.profile}
            revision={revision}
            request={request}
            reviews={(card, skill) => {
              setSelection({ card, skill })
              setDialog('reviews')
            }}
          />
          <section className="how" id="how">
            <div className="shell">
              <div className="section-heading">
                <div>
                  <h2>How SkillSwap works</h2>
                  <p>Your next lesson starts with what you already know.</p>
                </div>
              </div>
              <div className="card-grid">
                <article className="panel">
                  <Search />
                  <h3>Find someone to learn from</h3>
                  <p>
                    Search the marketplace or see who teaches the skills on your
                    wishlist.
                  </p>
                </article>
                <article className="panel">
                  <ArrowDownUp />
                  <h3>Agree on an exchange</h3>
                  <p>
                    Offer a lesson in return or spend credits you’ve earned by
                    teaching.
                  </p>
                </article>
                <article className="panel">
                  <Clock3 />
                  <h3>Make time for it</h3>
                  <p>
                    Propose a session, confirm the time together and review
                    after the lesson.
                  </p>
                </article>
              </div>
            </div>
          </section>
        </main>
      )}
      <footer>
        <div className="shell">
          <span className="wordmark">
            <span className="logo">
              <ArrowDownUp size={16} />
            </span>
            Skill<span>Swap</span>
          </span>
          <span>Built for people who love to learn.</span>
        </div>
      </footer>
      {dialog === 'auth' && (
        <Modal
          title="Join the exchange"
          close={() => {
            queuedRequest.current = false
            setDialog(undefined)
          }}
        >
          <AuthForm
            demo={mode === 'demo'}
            complete={(value) => {
              changeToken(value)
              setDialog(undefined)
            }}
          />
        </Modal>
      )}
      {dialog === 'profile' && (
        <Modal
          title={account?.profile ? 'Edit your profile' : 'Set up your profile'}
          close={() => {
            queuedRequest.current = false
            setDialog(undefined)
          }}
        >
          {account ? (
            <ProfileForm
              profile={account.profile}
              token={token}
              complete={() => {
                setRevision((value) => value + 1)
                setDialog(undefined)
                setNotice('Profile saved.')
              }}
            />
          ) : (
            <p role="status">Loading your account…</p>
          )}
        </Modal>
      )}
      {dialog === 'request' && selection && account?.profile && (
        <Modal title="Request an exchange" close={() => setDialog(undefined)}>
          <RequestForm
            {...selection}
            profile={account.profile}
            token={token}
            complete={() => {
              setDialog(undefined)
              setNotice('Exchange request sent.')
              dashboard()
            }}
          />
        </Modal>
      )}
      {dialog === 'reviews' && selection && (
        <Modal
          title={'Reviews for ' + selection.card.name}
          close={() => setDialog(undefined)}
        >
          <Reviews id={selection.card.id} />
        </Modal>
      )}
    </>
  )
}

function Marketplace({
  token,
  profile,
  revision,
  request,
  reviews,
}: {
  token: string
  profile?: Profile | null
  revision: number
  request: (card: Card, skill: Skill) => void
  reviews: (card: Card, skill: Skill) => void
}) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [matches, setMatches] = useState(false)
  const [cards, setCards] = useState<Card[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({
        q: query.trim(),
        matches: String(matches && !!profile),
      })
      if (category) params.set('category', category)
      api<Card[]>('/discover?' + params, token)
        .then((result) => {
          if (active) setCards(result)
        })
        .catch((failure) => {
          if (active) setError(errorMessage(failure))
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    }, 180)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [token, query, category, matches, profile, retry, revision])

  const listings = cards.flatMap((card) =>
    card.offers
      .filter(
        (skill) =>
          (!category || skill.category === category) &&
          (skill.name + ' ' + card.name + ' ' + skill.category)
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
      )
      .map((skill, index) => ({ card, skill, index })),
  )

  return (
    <section className="shell discover" id="discover">
      <div className="section-heading">
        <div>
          <h2>Discover skills</h2>
          <p>Find your next lesson and meet the people who can teach it.</p>
        </div>
        {profile && (
          <button
            className={'button small ' + (matches ? 'selected' : '')}
            aria-pressed={matches}
            onClick={() => setMatches(!matches)}
          >
            <Sparkles size={16} /> Recommended matches
          </button>
        )}
      </div>
      <label className="search">
        <Search size={21} />
        <input
          type="search"
          aria-label="Search for a skill or member"
          placeholder="Search for a skill or member"
          value={query}
          maxLength={100}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="filters" aria-label="Skill categories">
        {['', ...categories].map((item) => (
          <button
            className={'button small ' + (item === category ? 'selected' : '')}
            key={item}
            aria-pressed={item === category}
            onClick={() => setCategory(item)}
          >
            {item || 'All skills'}
          </button>
        ))}
      </div>
      {loading ? (
        <div className="panel muted" role="status">
          Finding skills…
        </div>
      ) : error ? (
        <div className="panel stack">
          <p className="error" role="alert">
            {error}
          </p>
          <button
            className="button small self-start"
            onClick={() => setRetry((value) => value + 1)}
          >
            Try again
          </button>
        </div>
      ) : listings.length ? (
        <div className="card-grid">
          {listings.map(({ card, skill, index }) => {
            const Glyph =
              skill.name === 'Guitar'
                ? Guitar
                : (glyphs[skill.category] ?? BookOpen)
            return (
              <article className="listing" key={card.id + '-' + index}>
                <div className="listing-top">
                  <span className={'skill-icon ' + tones[skill.category]}>
                    <Glyph size={24} />
                  </span>
                  <span className="pill">{skill.category}</span>
                </div>
                <h3>{skill.name}</h3>
                <p className="member">
                  {card.name} <span>·</span> {skill.level}
                </p>
                <p className="bio">
                  {card.bio || 'This member hasn’t added a bio yet.'}
                </p>
                {card.availability && (
                  <p className="availability">
                    <Clock3 size={15} /> {card.availability}
                  </p>
                )}
                {card.match && card.match.score > 0 && (
                  <div className="match">
                    <strong>
                      <Sparkles size={14} />{' '}
                      {card.match.score === 2
                        ? 'Mutual match'
                        : 'Shared interests'}
                    </strong>
                    {!!card.match.learn.length && (
                      <span>You can learn {card.match.learn.join(', ')}.</span>
                    )}
                    {!!card.match.teach.length && (
                      <span>You can teach {card.match.teach.join(', ')}.</span>
                    )}
                  </div>
                )}
                <div className="card-actions">
                  <button
                    className="text-button"
                    onClick={() => reviews(card, skill)}
                  >
                    Reviews
                  </button>
                  <button
                    className="button small"
                    onClick={() => request(card, skill)}
                  >
                    Request a swap
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <p className="panel muted">
          {matches && profile
            ? 'No matching skills here. Try another filter or update the skills you offer and want.'
            : 'No skills found. Try a different search or category.'}
        </p>
      )}
    </section>
  )
}

function Reviews({ id }: { id: string }) {
  const [reviews, setReviews] = useState<PublicReview[]>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api<PublicReview[]>('/profiles/' + encodeURIComponent(id) + '/reviews')
      .then((result) => {
        if (active) setReviews(result)
      })
      .catch((failure) => {
        if (active) setError(errorMessage(failure))
      })
    return () => {
      active = false
    }
  }, [id])
  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    )
  if (!reviews) return <p role="status">Loading reviews…</p>
  if (!reviews.length) return <p className="muted">No reviews yet.</p>
  return (
    <div className="stack">
      {reviews.map((review, index) => (
        <article className="panel" key={index}>
          <strong>
            {review.author} · {review.rating}/5
          </strong>
          <p>{review.body}</p>
        </article>
      ))}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
