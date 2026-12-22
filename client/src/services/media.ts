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
