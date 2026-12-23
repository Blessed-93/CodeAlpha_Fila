export interface MeetingSummary {
  id: string
  code: string
  title: string
  status: 'SCHEDULED' | 'LIVE' | 'ENDED'
  scheduledAt?: string | null
  startedAt?: string | null
  endedAt?: string | null
  host: { id: string; fullName: string }
  participants?: Array<{
    id: string
    role: string
    status: string
    user: { id: string; fullName: string; profileImage?: string | null }
  }>
}

export interface SharedFileSummary {
  id: string
  originalName: string
  size: number
  mimeType: string
  createdAt: string
  uploader: { id: string; fullName: string }
  meeting: { id: string; title: string; code: string }
}

export interface DashboardData {
  recentMeetings: MeetingSummary[]
  upcomingMeetings: MeetingSummary[]
  recentFiles: SharedFileSummary[]
}

const apiUrl = 'http://localhost:4000/api'

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })
  const body = await response.json().catch(() => ({ error: 'Unexpected server response' }))
  if (!response.ok) throw new Error(body.error ?? 'Request failed')
  return body as T
}

export const meetingService = {
  dashboard: () => request<DashboardData>('/meetings/dashboard'),
  search: (query: string) =>
    request<MeetingSummary[]>(`/meetings/search?q=${encodeURIComponent(query)}`),
  create: (title: string, scheduledAt?: string) =>
    request<MeetingSummary>('/meetings', {
      method: 'POST',
      body: JSON.stringify({ title, scheduledAt }),
    }),
  inspect: (code: string) => request<MeetingSummary>(`/meetings/code/${encodeURIComponent(code)}`),
  join: (code: string) =>
    request<MeetingSummary>(`/meetings/code/${encodeURIComponent(code)}/join`, { method: 'POST' }),
  leave: (meetingId: string) =>
    request<{ success: boolean }>(`/meetings/${meetingId}/leave`, { method: 'POST' }),
  end: (meetingId: string) =>
    request<{ success: boolean }>(`/meetings/${meetingId}/end`, { method: 'POST' }),
}
