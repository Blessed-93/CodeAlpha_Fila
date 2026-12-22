export interface LiveKitCredentials {
  token: string
  url: string
}

export async function getLiveKitCredentials(meetingId: string): Promise<LiveKitCredentials> {
  const response = await fetch('http://localhost:4000/api/media/token', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ meetingId }),
  })
  const body = await response.json().catch(() => ({ error: 'Unexpected server response' }))
  if (!response.ok) throw new Error(body.error ?? 'Unable to connect to media room')
  return body
}

async function mediaRequest(path: string, options: RequestInit) {
  const response = await fetch(`http://localhost:4000/api/media${path}`, {
    ...options,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...options.headers },
  })
  const body = await response.json().catch(() => ({ error: 'Unexpected server response' }))
  if (!response.ok) throw new Error(body.error ?? 'Screen sharing request failed')
  return body
}

export const screenShareService = {
  start: (meetingId: string) =>
    mediaRequest('/screen-share/start', {
      method: 'POST',
      body: JSON.stringify({ meetingId }),
    }),
  stop: (meetingId: string) =>
    mediaRequest('/screen-share/stop', {
      method: 'POST',
      body: JSON.stringify({ meetingId }),
    }),
  status: (meetingId: string) =>
    mediaRequest(`/screen-share/${encodeURIComponent(meetingId)}`, { method: 'GET' }) as Promise<{
      sharerUserId: string | null
    }>,
}
