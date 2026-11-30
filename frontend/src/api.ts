export const categories = [
  'Technology',
  'Design',
  'Languages',
  'Creative',
  'Lifestyle',
] as const
export type Category = (typeof categories)[number]
export type Skill = {
  name: string
  category: Category
  experience?: string
  level: 'Beginner' | 'Intermediate' | 'Advanced'
}
export type Profile = {
  id: string
  name: string
  bio: string
  availability: string
  offers: Skill[]
  wants: string[]
  details?: Details
  joined_at?: string
}
export type Details = {
  profession?: string
  headline?: string
  status?: string
  organization?: string
  experience?: number
  country?: string
  state?: string
  city?: string
  languages?: string[]
  learning_mode?: string
  portfolio?: string
  linkedin?: string
  photo?: string
  learning_skills?: Skill[]
}
export type Stats = {
  average: number | null
  total: number
  completed: number
  distribution: Record<string, number>
}
export type Card = Profile & {
  stats: Stats
  match: { learn: string[]; teach: string[]; score: number } | null
}
export type Exchange = {
  id: string
  sender: string
  recipient: string
  sender_name: string
  recipient_name: string
  mode: 'credit' | 'mutual'
  skill: string
  return_skill: string
  minutes: number
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'completed'
  session_status: 'proposed' | 'confirmed' | 'completed' | 'cancelled' | null
  starts_at: string | null
  proposer: string | null
  sender_done: number
  recipient_done: number
  my_rating: number | null
  introduction?: string
  preferred_time?: string
  created_at?: string
  topic?: string
  notes?: string
  conversation_created_at?: string
  sender_details?: string
  recipient_details?: string
}
export type Dashboard = {
  exchanges: Exchange[]
  wallet: { available: number; reserved: number }
  ledger: {
    id: string
    kind: string
    available: number
    reserved: number
    created_at: string
  }[]
}

export const isDemo = window.location.pathname.replace(/\/$/, '') === '/demo'
export const base = (
  (isDemo && import.meta.env.VITE_DEMO_API_URL) ||
  import.meta.env.VITE_API_URL ||
  '/api'
).replace(/\/$/, '')

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

export async function api<T>(
  path: string,
  token = '',
  method = 'GET',
  body?: unknown,
): Promise<T> {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok || payload === null) {
    const detail = payload?.detail
    const message =
      typeof detail === 'string'
        ? detail
        : Array.isArray(detail)
          ? detail
              .map(
                (issue: { loc: string[]; msg: string }) =>
                  issue.loc.slice(1).join('.') + ' — ' + issue.msg,
              )
              .join(' · ')
          : 'Could not reach SkillSwap. Try again.'
    throw new ApiError(message, response.status)
  }
  return payload as T
}

export function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'Something went wrong. Try again.'
}
