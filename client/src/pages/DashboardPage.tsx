import { useEffect, useState, type FormEvent } from 'react'
import {
  CalendarDays,
  FileText,
  LogOut,
  Menu,
  Plus,
  Download,
  Search,
  Upload,
  Users,
  Video,
  X,
} from 'lucide-react'
import {
  LiveKitRoom,
  VideoConference,
  useLocalParticipant,
  useParticipants,
  useTracks,
} from '@livekit/components-react'
import { Track } from 'livekit-client'
import { meetingService, type DashboardData, type MeetingSummary } from '../services/meetings'
import { getLiveKitCredentials, screenShareService } from '../services/media'
import type { AuthUser } from '../services/auth'
import { Whiteboard } from '../components/Whiteboard'
import {
  downloadMeetingFile,
  listMeetingFiles,
  uploadMeetingFile,
  type SharedFile,
} from '../services/files'

interface DashboardPageProps {
  user: AuthUser
  onLogout: () => void
}

function ScreenShareStatus({ meetingId }: { meetingId: string }) {
  const [shareError, setShareError] = useState('')
  const { localParticipant } = useLocalParticipant()
  const screenTracks = useTracks(
    [{ source: Track.Source.ScreenShare, withPlaceholder: false }],
    { onlySubscribed: false },
  )
  const localSharing = screenTracks.some(
    (track) => track.participant.identity === localParticipant.identity,
  )
  const sharingTrack = screenTracks[0]

  useEffect(() => {
    if (localSharing) {
      screenShareService.start(meetingId)
        .then(() => setShareError(''))
        .catch(async (caught) => {
          setShareError(caught instanceof Error ? caught.message : 'Unable to start screen sharing')
          await localParticipant.setScreenShareEnabled(false)
        })
    } else {
      screenShareService.stop(meetingId).catch(() => undefined)
    }
  }, [localSharing, localParticipant, meetingId])

  useEffect(() => () => {
    screenShareService.stop(meetingId).catch(() => undefined)
  }, [meetingId])

  return (
    <>
      {sharingTrack && (
        <div className="absolute left-1/2 top-20 z-30 -translate-x-1/2 rounded-full bg-[#70452F] px-4 py-2 text-xs font-semibold text-white shadow-lg">
          {sharingTrack.participant.name ?? sharingTrack.participant.identity} is sharing their screen
        </div>
      )}
      {shareError && (
        <div className="absolute left-1/2 top-32 z-30 -translate-x-1/2 rounded-lg bg-red-700 px-4 py-2 text-xs text-white shadow-lg">
          {shareError}
        </div>
      )}
    </>
  )
}

function MeetingParticipantCount() {
  const participants = useParticipants()

  return (
    <div className="absolute left-4 top-4 z-30 flex items-center gap-2 rounded-full border border-white/10 bg-[#171717]/80 px-3 py-2 text-xs font-medium text-white shadow-lg">
      <Users size={15} />
      {participants.length} {participants.length === 1 ? 'participant' : 'participants'}
    </div>
  )
}

export function DashboardPage({ user, onLogout }: DashboardPageProps) {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const [modal, setModal] = useState<'create' | 'join' | null>(null)
  const [title, setTitle] = useState('')
  const [meetingCode, setMeetingCode] = useState('')
  const [scheduledAt, setScheduledAt] = useState('')
  const [activeMeeting, setActiveMeeting] = useState<MeetingSummary | null>(null)
  const [mediaToken, setMediaToken] = useState('')
  const [mediaUrl, setMediaUrl] = useState('')
  const [mediaLoading, setMediaLoading] = useState(false)
  const [filesOpen, setFilesOpen] = useState(false)
  const [meetingFiles, setMeetingFiles] = useState<SharedFile[]>([])
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [fileError, setFileError] = useState('')
  const [whiteboardOpen, setWhiteboardOpen] = useState(false)
  const [meetingSearch, setMeetingSearch] = useState('')
  const [searchResponse, setSearchResponse] = useState<{
    query: string
    results: MeetingSummary[]
    error?: string
  } | null>(null)

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      setData(await meetingService.dashboard())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to load dashboard')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    meetingService.dashboard()
      .then((dashboard) => {
        if (active) setData(dashboard)
      })
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : 'Unable to load dashboard')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const query = meetingSearch.trim()
    if (!query) return

    let active = true
    const timeout = window.setTimeout(() => {
      meetingService.search(query)
        .then((results) => {
          if (active) setSearchResponse({ query, results })
        })
        .catch((caught) => {
          if (active) {
            setSearchResponse({
              query,
              results: [],
              error: caught instanceof Error ? caught.message : 'Unable to search meetings',
            })
          }
        })
    }, 250)

    return () => {
      active = false
      window.clearTimeout(timeout)
    }
  }, [meetingSearch])

  const searchQuery = meetingSearch.trim()
  const currentSearch = searchResponse?.query === searchQuery ? searchResponse : null
  const searchResults = currentSearch?.results ?? null
  const searchLoading = Boolean(searchQuery) && !currentSearch
  const searchError = currentSearch?.error ?? ''

  useEffect(() => {
    if (!activeMeeting) return
    getLiveKitCredentials(activeMeeting.id)
      .then((credentials) => {
        setMediaToken(credentials.token)
        setMediaUrl(credentials.url)
      })
      .catch((caught) => {
        setError(caught instanceof Error ? caught.message : 'Unable to connect to media server')
      })
      .finally(() => setMediaLoading(false))
  }, [activeMeeting])

  useEffect(() => {
    if (!activeMeeting) return
    listMeetingFiles(activeMeeting.id)
      .then(setMeetingFiles)
      .catch((caught) => setFileError(caught instanceof Error ? caught.message : 'Unable to load files'))
  }, [activeMeeting])

  const openMeetingModal = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setMediaLoading(true)
    try {
      if (modal === 'create') {
        const meeting = await meetingService.create(
          title,
          scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
        )
        if (meeting.status === 'SCHEDULED') {
          setMediaLoading(false)
          setModal(null)
          setTitle('')
          setScheduledAt('')
          await load()
          return
        }
        setActiveMeeting(meeting)
      } else {
        const meeting = await meetingService.join(meetingCode.trim().toUpperCase())
        setActiveMeeting(meeting)
      }
      setModal(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to open meeting')
    }
  }

  const leaveMeeting = async () => {
    if (!activeMeeting) return
    await meetingService.leave(activeMeeting.id)
    setMediaLoading(false)
    setActiveMeeting(null)
    await load()
  }

  const endMeeting = async () => {
    if (!activeMeeting) return
    await meetingService.end(activeMeeting.id)
    setMediaLoading(false)
    setActiveMeeting(null)
    await load()
  }

  const openSearchedMeeting = async (meeting: MeetingSummary) => {
    setError('')
    setMediaLoading(true)
    try {
      setActiveMeeting(await meetingService.join(meeting.code))
    } catch (caught) {
      setMediaLoading(false)
      setError(caught instanceof Error ? caught.message : 'Unable to join meeting')
    }
  }

  const handleFileUpload = async (file: globalThis.File | undefined) => {
    if (!file || !activeMeeting) return
    setFileError('')
    setUploadProgress(0)
    try {
      const uploaded = await uploadMeetingFile(activeMeeting.id, file, setUploadProgress)
      setMeetingFiles((current) => [uploaded, ...current])
    } catch (caught) {
      setFileError(caught instanceof Error ? caught.message : 'Upload failed')
    } finally {
      setUploadProgress(null)
    }
  }

  if (activeMeeting) {
    return (
      <main className="min-h-screen bg-[#171717] text-white">
        <header className="flex h-16 items-center justify-between border-b border-white/10 px-6">
          <div>
            <p className="font-semibold">{activeMeeting.title}</p>
            <p className="text-xs text-white/60">Code {activeMeeting.code}</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2 text-sm"
              onClick={() => setFilesOpen((open) => !open)}
            >
              <Upload size={15} /> Files
            </button>
            <button
              type="button"
              className="rounded-lg border border-white/20 px-4 py-2 text-sm"
              onClick={() => setWhiteboardOpen((open) => !open)}
            >
              Whiteboard
            </button>
            <button
              type="button"
              className="rounded-lg border border-white/20 px-4 py-2 text-sm"
              onClick={() => void navigator.clipboard.writeText(`${window.location.origin}/invite/${activeMeeting.code}`)}
            >
              Copy invite
            </button>
            <button
              type="button"
              className="rounded-lg border border-white/20 px-4 py-2 text-sm"
              onClick={() => void leaveMeeting()}
            >
              Leave
            </button>
          </div>
        </header>
        <section className="relative h-[calc(100vh-4rem)]">
          {mediaLoading && (
            <div className="grid h-full place-items-center text-sm text-white/70">Connecting to Fila media...</div>
          )}
          {!mediaLoading && error && (
            <div className="grid h-full place-items-center px-6 text-center">
              <div>
                <p className="text-red-300">{error}</p>
                {activeMeeting.host.id === user.id && (
                  <button
                    type="button"
                    className="mt-6 rounded-lg bg-[#E88735] px-5 py-3 text-sm font-semibold"
                    onClick={() => void endMeeting()}
                  >
                    End meeting
                  </button>
                )}
              </div>
            </div>
          )}
          {!mediaLoading && mediaToken && mediaUrl && (
            <LiveKitRoom
              serverUrl={mediaUrl}
              token={mediaToken}
              connect
              video
              audio
              data-lk-theme="default"
              onDisconnected={() => {
                setMediaLoading(false)
                setActiveMeeting(null)
              }}
            >
              <MeetingParticipantCount />
              <ScreenShareStatus meetingId={activeMeeting.id} />
              <VideoConference />
              {activeMeeting.host.id === user.id && (
                <button
                  type="button"
                  className="absolute right-4 top-4 z-20 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white"
                  onClick={() => void endMeeting()}
                >
                  End meeting
                </button>
              )}
            </LiveKitRoom>
          )}
        </section>
        {whiteboardOpen && (
          <Whiteboard meetingId={activeMeeting.id} onClose={() => setWhiteboardOpen(false)} />
        )}
        {filesOpen && (
          <aside className="fixed bottom-4 right-4 z-40 w-[min(360px,calc(100vw-2rem))] rounded-xl border border-white/10 bg-[#262626] p-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Meeting files</h2>
              <button type="button" onClick={() => setFilesOpen(false)} aria-label="Close files">
                <X size={18} />
              </button>
            </div>
            <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-white/25 px-4 py-3 text-sm text-white/80">
              <Upload size={16} />
              Choose a file
              <input
                type="file"
                className="hidden"
                onChange={(event) => void handleFileUpload(event.target.files?.[0])}
              />
            </label>
            {uploadProgress !== null && (
              <div className="mt-3">
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full bg-[#E88735]" style={{ width: `${uploadProgress}%` }} />
                </div>
                <p className="mt-1 text-xs text-white/60">{uploadProgress}% uploaded</p>
              </div>
            )}
            {fileError && <p className="mt-3 rounded-lg bg-red-900/40 px-3 py-2 text-xs text-red-200">{fileError}</p>}
            <div className="mt-4 max-h-64 space-y-2 overflow-y-auto">
              {meetingFiles.length ? meetingFiles.map((file) => (
                <div key={file.id} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm">{file.originalName}</p>
                    <p className="text-xs text-white/50">
                      {file.uploader.fullName} · {(file.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <button
                    type="button"
                    className="ml-3 shrink-0 text-[#E88735]"
                    onClick={() => void downloadMeetingFile(activeMeeting.id, file.id).catch((caught) => {
                      setFileError(caught instanceof Error ? caught.message : 'Download failed')
                    })}
                    aria-label={`Download ${file.originalName}`}
                  >
                    <Download size={17} />
                  </button>
                </div>
              )) : <p className="py-5 text-center text-xs text-white/40">No shared files</p>}
            </div>
          </aside>
        )}
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#F8F5F1] text-[#171717]">
      <nav className="flex h-16 items-center justify-between border-b border-black/10 bg-white px-5 md:px-10">
        <button type="button" className="md:hidden" onClick={() => setMenuOpen((open) => !open)} aria-label="Toggle menu">
          {menuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
        <a href="/" className="flex items-center gap-2 font-semibold"><span className="text-[#70452F]">FILA</span></a>
        <div className="hidden items-center gap-6 md:flex">
          <button type="button" className="text-sm font-medium">Meetings</button>
          <span className="text-sm text-black/60">{user.fullName}</span>
          <button type="button" onClick={onLogout} className="text-black/60" aria-label="Log out"><LogOut size={18} /></button>
        </div>
      </nav>

      {menuOpen && (
        <div className="border-b border-black/10 bg-white px-5 py-4 md:hidden">
          <button type="button" onClick={onLogout} className="flex items-center gap-2 text-sm"><LogOut size={17} /> Log out</button>
        </div>
      )}

      <section className="mx-auto max-w-6xl px-5 py-8 md:px-8">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[#E88735]">Dashboard</p>
            <h1 className="mt-2 text-3xl font-semibold md:text-4xl">Welcome, {user.fullName}</h1>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative min-w-0 flex-1 sm:min-w-64">
              <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-black/40" />
              <input
                type="search"
                aria-label="Search meetings by title or code"
                placeholder="Search meetings"
                value={meetingSearch}
                onChange={(event) => setMeetingSearch(event.target.value)}
                className="w-full rounded-lg border border-black/10 bg-white py-3 pl-10 pr-4 text-sm outline-none transition focus:border-[#70452F] focus:ring-2 focus:ring-[#70452F]/15"
              />
            </div>
            <div className="flex gap-3">
              <button type="button" onClick={() => setModal('join')} className="rounded-lg border border-[#70452F] px-4 py-3 text-sm font-semibold text-[#70452F]">Join meeting</button>
              <button type="button" onClick={() => setModal('create')} className="flex items-center gap-2 rounded-lg bg-[#70452F] px-4 py-3 text-sm font-semibold text-white"><Plus size={17} /> Create meeting</button>
            </div>
          </div>
        </div>

        {error && <p className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        {loading ? (
          <p className="mt-10 text-sm text-black/50">Loading meetings...</p>
        ) : meetingSearch.trim() ? (
          <section className="mt-8 rounded-xl border border-black/10 bg-white p-5">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-semibold">Meeting search</h2>
              {searchResults && <span className="text-xs text-black/45">{searchResults.length} results</span>}
            </div>
            {searchError && <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{searchError}</p>}
            {searchLoading ? (
              <p className="py-8 text-center text-sm text-black/45">Searching meetings...</p>
            ) : searchResults?.length ? (
              <div className="mt-4 divide-y divide-black/5">
                {searchResults.map((meeting) => (
                  <div key={meeting.id} className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{meeting.title}</p>
                      <p className="mt-1 text-xs text-black/50">
                        {meeting.code} · Hosted by {meeting.host.fullName}
                        {meeting.scheduledAt && ` · ${new Date(meeting.scheduledAt).toLocaleString()}`}
                      </p>
                    </div>
                    {meeting.status === 'LIVE' ? (
                      <button
                        type="button"
                        onClick={() => void openSearchedMeeting(meeting)}
                        className="shrink-0 rounded-lg bg-[#70452F] px-3 py-2 text-xs font-semibold text-white"
                      >
                        Join
                      </button>
                    ) : (
                      <span className="shrink-0 rounded-full bg-[#F8F5F1] px-3 py-1.5 text-xs font-medium text-black/55">
                        {meeting.status === 'SCHEDULED' ? 'Scheduled' : 'Ended'}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-black/45">No matching meetings found</p>
            )}
          </section>
        ) : (
          <div className="mt-8 grid gap-6 lg:grid-cols-3">
            <section className="rounded-xl border border-black/10 bg-white p-5 lg:col-span-2">
              <div className="flex items-center gap-2"><Video size={18} className="text-[#E88735]" /><h2 className="font-semibold">Recent meetings</h2></div>
              <div className="mt-4 space-y-3">
                {data?.recentMeetings.length ? data.recentMeetings.map((meeting) => (
                  <button type="button" key={meeting.id} onClick={() => {
                    setMediaLoading(true)
                    setActiveMeeting(meeting)
                  }} className="flex w-full items-center justify-between rounded-lg border border-black/10 px-4 py-3 text-left">
                    <div><p className="font-medium">{meeting.title}</p><p className="mt-1 text-xs text-black/50">{meeting.code} · {meeting.status}</p></div>
                    <span className="text-sm text-[#70452F]">Open</span>
                  </button>
                )) : <p className="py-8 text-center text-sm text-black/40">No recent meetings</p>}
              </div>
            </section>

            <section className="rounded-xl border border-black/10 bg-white p-5">
              <div className="flex items-center gap-2"><CalendarDays size={18} className="text-[#E88735]" /><h2 className="font-semibold">Upcoming</h2></div>
              <div className="mt-4 space-y-3">
                {data?.upcomingMeetings.length ? data.upcomingMeetings.map((meeting) => (
                  <div key={meeting.id} className="rounded-lg bg-[#F8F5F1] px-4 py-3"><p className="text-sm font-medium">{meeting.title}</p><p className="mt-1 text-xs text-black/50">{meeting.scheduledAt ? new Date(meeting.scheduledAt).toLocaleString() : 'Not scheduled'}</p></div>
                )) : <p className="py-8 text-center text-sm text-black/40">Nothing scheduled</p>}
              </div>
            </section>

            <section className="rounded-xl border border-black/10 bg-white p-5 lg:col-span-3">
              <div className="flex items-center gap-2"><FileText size={18} className="text-[#E88735]" /><h2 className="font-semibold">Recent shared files</h2></div>
              {data?.recentFiles.length ? (
                <div className="mt-4 divide-y divide-black/5">
                  {data.recentFiles.map((file) => (
                    <div key={file.id} className="flex items-center justify-between py-3"><div><p className="text-sm font-medium">{file.originalName}</p><p className="mt-1 text-xs text-black/50">{file.uploader.fullName} · {(file.size / 1024).toFixed(1)} KB</p></div><span className="text-xs text-black/40">{new Date(file.createdAt).toLocaleDateString()}</span></div>
                  ))}
                </div>
              ) : <p className="py-8 text-center text-sm text-black/40">No shared files</p>}
            </section>
          </div>
        )}
      </section>

      {modal && (
        <div className="fixed inset-0 z-20 grid place-items-center bg-black/40 px-5" role="dialog" aria-modal="true">
          <form onSubmit={openMeetingModal} className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">{modal === 'create' ? 'Create meeting' : 'Join meeting'}</h2><button type="button" onClick={() => setModal(null)} aria-label="Close"><X size={20} /></button></div>
            {modal === 'create' ? (
              <div className="mt-6 space-y-4">
                <label className="block text-sm font-medium">Meeting title<input className="mt-2 w-full rounded-lg border border-black/15 px-4 py-3" value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
                <label className="block text-sm font-medium">Schedule (optional)<input type="datetime-local" className="mt-2 w-full rounded-lg border border-black/15 px-4 py-3" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} /></label>
              </div>
            ) : (
              <label className="mt-6 block text-sm font-medium">Meeting code<input className="mt-2 w-full rounded-lg border border-black/15 px-4 py-3 uppercase" value={meetingCode} onChange={(event) => setMeetingCode(event.target.value)} required /></label>
            )}
            {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
            <button type="submit" className="mt-6 w-full rounded-lg bg-[#E88735] px-4 py-3 font-semibold text-white">{modal === 'create' ? 'Create' : 'Join'}</button>
          </form>
        </div>
      )}
    </main>
  )
}
