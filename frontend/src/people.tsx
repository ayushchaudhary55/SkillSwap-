import { useEffect, useState, type FormEvent } from 'react'
import { Camera, Plus, Search, Star, X } from 'lucide-react'
import {
  api,
  categories,
  errorMessage,
  isDemo,
  type Card,
  type Details,
  type Profile,
  type Skill,
} from './api'
import { Modal, RequestForm } from './forms'

const blank: Skill = { name: '', category: 'Technology', level: 'Beginner' }
const statuses = [
  'Student',
  'Working professional',
  'Freelancer',
  'Business owner',
  'Job seeker',
  'Other',
]

export function Avatar({
  name,
  photo,
  size = '',
}: {
  name: string
  photo?: string
  size?: string
}) {
  return (
    <span className={'avatar ' + size}>
      {photo ? (
        <img src={photo} alt="" />
      ) : (
        name
          .split(/\s+/)
          .slice(0, 2)
          .map((word) => word[0])
          .join('')
      )}
    </span>
  )
}

export function completion(profile: Profile | null) {
  if (!profile) return 0
  const detail = profile.details || {}
  const items = [
    profile.name,
    detail.profession,
    detail.headline,
    detail.country,
    detail.languages?.length,
    profile.bio,
    profile.offers.length,
    profile.wants.length,
    profile.availability,
    detail.learning_mode,
    detail.status,
  ]
  return Math.round((100 * items.filter(Boolean).length) / items.length)
}

function SkillList({
  items,
  change,
}: {
  items: Skill[]
  change: (value: Skill[]) => void
}) {
  const update = (index: number, item: Skill) =>
    change(items.map((value, i) => (i === index ? item : value)))
  return (
    <div className="stack">
      {items.map((item, i) => (
        <div key={i} className="skill-edit">
          <input
            aria-label="Skill name"
            maxLength={80}
            value={item.name}
            onChange={(event) =>
              update(i, { ...item, name: event.target.value })
            }
            placeholder="e.g. Python"
          />
          <select
            aria-label="Skill category"
            value={item.category}
            onChange={(event) =>
              update(i, {
                ...item,
                category: event.target.value as Skill['category'],
              })
            }
          >
            {categories.map((group) => (
              <option key={group}>{group}</option>
            ))}
          </select>
          <select
            aria-label="Proficiency"
            value={item.level}
            onChange={(event) =>
              update(i, {
                ...item,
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
            onClick={() => change(items.filter((_, index) => index !== i))}
          >
            <X size={17} />
          </button>
          <input
            className="skill-experience"
            aria-label="Relevant skill experience"
            maxLength={220}
            placeholder="Relevant experience (optional)"
            value={item.experience || ''}
            onChange={(event) =>
              update(i, { ...item, experience: event.target.value })
            }
          />
        </div>
      ))}
      {items.length < 12 && (
        <button
          className="button small self-start"
          type="button"
          onClick={() => change([...items, { ...blank }])}
        >
          <Plus size={17} /> Add skill
        </button>
      )}
    </div>
  )
}

export function Onboarding({
  token,
  profile,
  done,
}: {
  token: string
  profile: Profile | null
  done: () => void
}) {
  const [step, setStep] = useState(0)
  const [name, setName] = useState(profile?.name || '')
  const [bio, setBio] = useState(profile?.bio || '')
  const [availability, setAvailability] = useState(profile?.availability || '')
  const [detail, setDetail] = useState<Details>(profile?.details || {})
  const [languages, setLanguages] = useState(detail.languages?.join(', ') || '')
  const [offers, setOffers] = useState(profile?.offers || [{ ...blank }])
  const [learning, setLearning] = useState(
    detail.learning_skills ||
      profile?.wants.map((value) => ({ ...blank, name: value })) || [
        { ...blank },
      ],
  )
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  function field(
    key: keyof Details,
    label: string,
    limit = 80,
    required = false,
  ) {
    return (
      <label>
        {label}
        <input
          type={key === 'portfolio' || key === 'linkedin' ? 'url' : 'text'}
          required={required}
          maxLength={limit}
          value={String(detail[key] || '')}
          onChange={(event) =>
            setDetail({ ...detail, [key]: event.target.value })
          }
        />
      </label>
    )
  }
  async function photo(file?: File) {
    if (!file) return
    setError('')
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      setError('Choose a JPEG, PNG or WebP image up to 5 MB.')
      return
    }
    try {
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      const size = Math.min(bitmap.width, bitmap.height)
      canvas.width = canvas.height = 280
      canvas
        .getContext('2d')!
        .drawImage(
          bitmap,
          (bitmap.width - size) / 2,
          (bitmap.height - size) / 2,
          size,
          size,
          0,
          0,
          280,
          280,
        )
      bitmap.close()
      setDetail((previous) => ({
        ...previous,
        photo: canvas.toDataURL('image/jpeg', 0.82),
      }))
    } catch {
      setError('This image could not be opened.')
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (step < 2) {
      setStep(step + 1)
      return
    }
    setBusy(true)
    try {
      const selected = learning.filter((skill) => skill.name.trim())
      await api('/me', token, 'PUT', {
        name,
        bio,
        availability,
        offers: offers.filter((skill) => skill.name.trim()),
        wants: selected.map((skill) => skill.name),
        details: {
          ...detail,
          languages: languages
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean),
          learning_skills: selected,
        },
      })
      done()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="profile-wrap">
      <div className="page-heading">
        <div>
          <h1>{profile ? 'Your profile' : 'Create your profile'}</h1>
          <p>
            {profile
              ? completion(profile) + '% complete'
              : 'Introduce yourself to future learning partners.'}
          </p>
        </div>
      </div>
      <ol className="profile-steps">
        {['About you', 'Your skills', 'Availability & links'].map(
          (label, index) => (
            <li key={label} aria-current={step === index ? 'step' : undefined}>
              {label}
            </li>
          ),
        )}
      </ol>
      <form className="panel stack profile-form" onSubmit={submit}>
        {step === 0 && (
          <>
            <div className="photo-edit">
              <Avatar name={name || 'You'} photo={detail.photo} size="large" />
              <label>
                <span>
                  <Camera size={17} /> Profile photograph
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => void photo(event.target.files?.[0])}
                />
              </label>
            </div>
            <div className="field-grid">
              <label>
                Full name
                <input
                  required
                  maxLength={80}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              {field('profession', 'Current profession', 80, true)}
              {field('headline', 'Professional headline', 120, true)}
              <label>
                Current status
                <select
                  required
                  value={detail.status || ''}
                  onChange={(event) =>
                    setDetail({ ...detail, status: event.target.value })
                  }
                >
                  <option value="">Select a status</option>
                  {statuses.map((status) => (
                    <option key={status}>{status}</option>
                  ))}
                </select>
              </label>
              {field('organization', 'Organization or institution', 100)}
              <label>
                Years of experience
                <input
                  type="number"
                  min={0}
                  max={80}
                  value={detail.experience || 0}
                  onChange={(event) =>
                    setDetail({
                      ...detail,
                      experience: Number(event.target.value),
                    })
                  }
                />
              </label>
              {field('country', 'Country', 80, true)}
              {field('state', 'State or region')}
              {field('city', 'City')}
              <label>
                Languages spoken
                <input
                  value={languages}
                  onChange={(event) => setLanguages(event.target.value)}
                  placeholder="English, Hindi"
                />
              </label>
            </div>
            <label>
              Short bio{' '}
              <textarea
                maxLength={500}
                value={bio}
                onChange={(event) => setBio(event.target.value)}
              />
            </label>
          </>
        )}
        {step === 1 && (
          <>
            <fieldset>
              <legend>Skills you teach</legend>
              <SkillList items={offers} change={setOffers} />
            </fieldset>
            <fieldset>
              <legend>Skills you want to learn</legend>
              <SkillList items={learning} change={setLearning} />
            </fieldset>
          </>
        )}
        {step === 2 && (
          <>
            <label>
              Weekly availability and time zone
              <input
                maxLength={160}
                value={availability}
                onChange={(event) => setAvailability(event.target.value)}
                placeholder="Saturday mornings, UTC+05:30"
              />
            </label>
            <label>
              Preferred learning mode
              <select
                value={detail.learning_mode || ''}
                onChange={(event) =>
                  setDetail({ ...detail, learning_mode: event.target.value })
                }
              >
                <option value="">Choose a mode</option>
                {['Video', 'Audio', 'Text', 'Flexible'].map((mode) => (
                  <option key={mode}>{mode}</option>
                ))}
              </select>
            </label>
            <div className="field-grid">
              {field('portfolio', 'Portfolio URL', 300)}
              {field('linkedin', 'LinkedIn URL', 300)}
            </div>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          {step > 0 && (
            <button
              className="button"
              type="button"
              onClick={() => setStep(step - 1)}
            >
              Back
            </button>
          )}
          <button className="button primary" disabled={busy}>
            {busy ? 'Saving…' : step < 2 ? 'Continue' : 'Save profile'}
          </button>
        </div>
      </form>
    </div>
  )
}

type ReviewRow = {
  exchange_id: string
  author_id: string
  author: string
  rating: number
  body: string
  teaching?: number
  communication?: number
  reliability?: number
  created_at?: string
}

export function People({
  token,
  profile,
  afterRequest,
  compact = false,
}: {
  token: string
  profile: Profile
  afterRequest: () => void
  compact?: boolean
}) {
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [cards, setCards] = useState<Card[]>()
  const [selection, setSelection] = useState<Card>()
  const [requested, setRequested] = useState<Card>()
  const [failure, setFailure] = useState('')
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      setFailure('')
      setCards(undefined)
      const params = new URLSearchParams(
        Object.entries(filters).filter(([, value]) => value),
      )
      if (compact) params.set('matches', 'true')
      api<Card[]>('/people?' + params, token)
        .then((data) => {
          if (active) setCards(data)
        })
        .catch((error) => {
          if (active) setFailure(errorMessage(error))
        })
    }, 180)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [filters, token, compact, refresh])
  const filterInput = (key: string, label: string, type = 'text') => (
    <label key={key}>
      {label}
      <input
        type={type}
        min={type === 'number' ? 0 : undefined}
        max={key === 'rating' ? 5 : key === 'experience' ? 80 : undefined}
        step={key === 'rating' ? 0.5 : undefined}
        value={filters[key] || ''}
        onChange={(event) =>
          setFilters({ ...filters, [key]: event.target.value })
        }
      />
    </label>
  )
  return (
    <section className="people">
      {!compact && (
        <div className="page-heading">
          <div>
            <h1>Discover people</h1>
            <p>Find someone who can teach what you want to learn.</p>
          </div>
        </div>
      )}
      {!compact && (
        <div className="panel stack filters-panel">
          <label className="search-field">
            <Search size={19} />
            <input
              aria-label="Search name, skill or profession"
              type="search"
              placeholder="Search name, skill or profession"
              value={filters.q || ''}
              onChange={(event) =>
                setFilters({ ...filters, q: event.target.value })
              }
            />
          </label>
          <div className="filters-row">
            <label>
              Sort
              <select
                value={filters.sort || 'relevance'}
                onChange={(event) =>
                  setFilters({ ...filters, sort: event.target.value })
                }
              >
                <option value="relevance">Relevance</option>
                <option value="rating">Highest rated</option>
                <option value="reviews">Most reviewed</option>
                <option value="recent">Recently joined</option>
              </select>
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={filters.matches === 'true'}
                onChange={(event) =>
                  setFilters({
                    ...filters,
                    matches: String(event.target.checked),
                  })
                }
              />{' '}
              Recommended matches
            </label>
          </div>
          <details>
            <summary>More filters</summary>
            <div className="field-grid">
              {filterInput('profession', 'Profession')}
              {filterInput('experience', 'Minimum years', 'number')}
              {filterInput('rating', 'Minimum rating', 'number')}
              {filterInput('language', 'Language')}
              {filterInput('availability', 'Availability')}
              <label>
                Teaching proficiency
                <select
                  value={filters.proficiency || ''}
                  onChange={(event) =>
                    setFilters({ ...filters, proficiency: event.target.value })
                  }
                >
                  <option value="">Any level</option>
                  {['Beginner', 'Intermediate', 'Advanced'].map((level) => (
                    <option key={level}>{level}</option>
                  ))}
                </select>
              </label>
            </div>
          </details>
        </div>
      )}
      {failure ? (
        <p className="error" role="alert">
          {failure}{' '}
          <button
            className="text-button"
            onClick={() => setRefresh(refresh + 1)}
          >
            Retry
          </button>
        </p>
      ) : !cards ? (
        <p className="panel" role="status">
          Finding learning partners…
        </p>
      ) : !cards.length ? (
        <p className="panel muted">
          {compact
            ? 'Add skills you want to learn to get recommendations.'
            : 'No members match those filters.'}
        </p>
      ) : (
        <div className="member-list">
          {(compact ? cards.slice(0, 3) : cards).map((card) => (
            <article className="member-card" key={card.id}>
              <header>
                <Avatar name={card.name} photo={card.details?.photo} />
                <div>
                  <h3>{card.name}</h3>
                  <p>
                    {card.details?.profession || 'SkillSwap member'}
                    {card.details?.profession &&
                    card.details?.experience != null
                      ? ' · ' + card.details.experience + ' years'
                      : ''}
                  </p>
                </div>
                <span className="rating">
                  <Star size={16} />
                  {card.stats.average === null
                    ? 'New member'
                    : card.stats.average.toFixed(1) +
                      ' (' +
                      card.stats.total +
                      ')'}
                </span>
              </header>
              {card.details?.headline && <p>{card.details.headline}</p>}
              <div className="skills-line">
                <strong>Teaches</strong>{' '}
                {card.offers
                  .map((skill) => skill.name + ' · ' + skill.level)
                  .join(', ')}
              </div>
              <div className="skills-line">
                <strong>Learning</strong>{' '}
                {card.wants.join(', ') || 'Open to suggestions'}
              </div>
              <p className="muted">
                {card.availability || 'Availability to be agreed'} ·{' '}
                {card.stats.completed} completed
              </p>
              {card.match && card.match.score > 0 && (
                <p className="match">
                  <strong>
                    {card.match.score === 2
                      ? 'Mutual match'
                      : 'Shared interests'}
                  </strong>{' '}
                  {[
                    card.match.learn.length
                      ? 'Learn ' + card.match.learn.join(', ')
                      : '',
                    card.match.teach.length
                      ? 'teach ' + card.match.teach.join(', ')
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' and ')}
                  .
                </p>
              )}
              <div className="actions">
                <button
                  className="button small"
                  onClick={() => setSelection(card)}
                >
                  View profile
                </button>
                <button
                  className="button primary small"
                  onClick={() => setRequested(card)}
                >
                  Send swap request
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {selection && (
        <MemberModal
          token={token}
          card={selection}
          close={() => setSelection(undefined)}
          block={() => {
            setSelection(undefined)
            setRefresh(refresh + 1)
          }}
          request={() => {
            setRequested(selection)
            setSelection(undefined)
          }}
        />
      )}
      {requested && (
        <Modal
          title="Send a swap request"
          close={() => setRequested(undefined)}
        >
          <RequestForm
            card={requested}
            skill={requested.offers[0]}
            profile={profile}
            token={token}
            complete={() => {
              setRequested(undefined)
              afterRequest()
            }}
          />
        </Modal>
      )}
    </section>
  )
}

function MemberModal({
  token,
  card,
  close,
  request,
  block,
}: {
  token: string
  card: Card
  close: () => void
  request: () => void
  block: () => void
}) {
  const [member, setMember] = useState<Card & { reviews: ReviewRow[] }>()
  const [reason, setReason] = useState('')
  const [reporting, setReporting] = useState<{
    target: string
    exchange_id?: string
  }>()
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api<Card & { reviews: ReviewRow[] }>(
      '/people/' + encodeURIComponent(card.id),
      token,
    )
      .then((value) => {
        if (active) setMember(value)
      })
      .catch((failure) => {
        if (active) setError(errorMessage(failure))
      })
    return () => {
      active = false
    }
  }, [card.id, token])
  async function report(event: FormEvent) {
    event.preventDefault()
    try {
      await api('/reports', token, 'POST', { ...reporting, reason })
      setReporting(undefined)
      setReason('')
      setNotice('Report submitted.')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }
  return (
    <Modal title={card.name} close={close}>
      <div className="stack">
        <div className="photo-edit">
          <Avatar name={card.name} photo={card.details?.photo} size="large" />
          <div>
            <strong>
              {card.details?.headline || card.details?.profession}
            </strong>
            <p>
              {[card.details?.city, card.details?.state, card.details?.country]
                .filter(Boolean)
                .join(', ')}
            </p>
          </div>
        </div>
        <p>{card.bio}</p>
        <p className="muted">{card.details?.languages?.join(', ')}</p>
        <div className="actions">
          {[
            ['Portfolio', card.details?.portfolio],
            ['LinkedIn', card.details?.linkedin],
          ]
            .filter(([, url]) => url?.startsWith('https://'))
            .map(([label, url]) => (
              <a
                key={label}
                className="button small"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {label}
              </a>
            ))}
        </div>
        <div className="actions">
          <button className="button primary small" onClick={request}>
            Send swap request
          </button>
          <button
            className="button small"
            onClick={() => setReporting({ target: card.id })}
          >
            Report member
          </button>
          <button
            className="button small"
            onClick={async () => {
              try {
                await api(
                  '/blocks/' + encodeURIComponent(card.id) + '/block',
                  token,
                  'POST',
                )
                block()
              } catch (failure) {
                setError(errorMessage(failure))
              }
            }}
          >
            Block member
          </button>
        </div>
        {reporting && (
          <form className="stack" onSubmit={report}>
            <label>
              Reason for the report
              <textarea
                value={reason}
                minLength={4}
                maxLength={500}
                required
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            <button className="button small">Submit report</button>
          </form>
        )}
        {notice && <p role="status">{notice}</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <h3>Reviews</h3>
        {member ? (
          <>
            <p>
              {member.stats.total
                ? member.stats.average +
                  ' / 5 · ' +
                  member.stats.total +
                  ' reviews'
                : 'New member · No reviews yet'}
            </p>
            {member.stats.total > 0 && (
              <div className="distribution">
                {[5, 4, 3, 2, 1].map((rating) => (
                  <div key={rating}>
                    <span>{rating} stars</span>
                    <progress
                      max={member.stats.total}
                      value={member.stats.distribution[String(rating)]}
                    />
                    <span>{member.stats.distribution[String(rating)]}</span>
                  </div>
                ))}
              </div>
            )}
            {member.reviews.map((review) => (
              <article
                key={review.exchange_id + review.author_id}
                className="panel stack"
              >
                <strong>
                  {review.author} · {review.rating}/5
                  {isDemo ? ' · Demo review' : ''}
                </strong>
                {review.created_at && (
                  <small>
                    {new Date(review.created_at).toLocaleDateString()}
                  </small>
                )}
                <p>{review.body}</p>
                {review.teaching && (
                  <small>
                    Teaching {review.teaching}/5 · Communication{' '}
                    {review.communication}/5 · Reliability {review.reliability}
                    /5
                  </small>
                )}
                <button
                  className="text-button self-start"
                  onClick={() =>
                    setReporting({
                      target: review.author_id,
                      exchange_id: review.exchange_id,
                    })
                  }
                >
                  Report review
                </button>
              </article>
            ))}
          </>
        ) : (
          !error && <p role="status">Loading reviews…</p>
        )}
      </div>
    </Modal>
  )
}
