export interface SharedFile {
  id: string
  originalName: string
  mimeType: string
  size: number
  createdAt: string
  uploader: { id: string; fullName: string }
}

const apiUrl = 'http://localhost:4000/api/files'

export async function listMeetingFiles(meetingId: string): Promise<SharedFile[]> {
  const response = await fetch(`${apiUrl}/${meetingId}`, { credentials: 'include' })
  const body = await response.json().catch(() => ({ error: 'Unable to load files' }))
  if (!response.ok) throw new Error(body.error ?? 'Unable to load files')
  return body
}

export function uploadMeetingFile(
  meetingId: string,
  file: globalThis.File,
  onProgress: (progress: number) => void,
): Promise<SharedFile> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('file', file)
    const request = new XMLHttpRequest()
    request.open('POST', `${apiUrl}/${meetingId}`)
    request.withCredentials = true
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100))
    }
    request.onload = () => {
      let body: SharedFile & { error?: string }
      try {
        body = JSON.parse(request.responseText)
      } catch {
        reject(new Error('Unexpected server response'))
        return
      }
      if (request.status >= 200 && request.status < 300) resolve(body)
      else reject(new Error(body.error ?? 'Upload failed'))
    }
    request.onerror = () => reject(new Error('Network error during upload'))
    request.send(form)
  })
}

export async function downloadMeetingFile(meetingId: string, fileId: string) {
  const response = await fetch(`${apiUrl}/${meetingId}/${fileId}/download`, {
    credentials: 'include',
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: 'Download failed' }))
    throw new Error(body.error ?? 'Download failed')
  }

  const blob = await response.blob()
  const disposition = response.headers.get('Content-Disposition')
  const filename = disposition?.match(/filename="([^"]+)"/)?.[1] ?? 'fila-download'
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
