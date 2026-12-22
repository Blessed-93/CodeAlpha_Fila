import { useEffect, useState } from 'react'
import { AuthPage } from './pages/AuthPage'
import { DashboardPage } from './pages/DashboardPage'
import { authService, type AuthUser } from './services/auth'

function App() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [user, setUser] = useState<AuthUser | null>(null)
  const [checking, setChecking] = useState(true)
  const [online, setOnline] = useState(navigator.onLine)

  useEffect(() => {
    const updateConnection = () => setOnline(navigator.onLine)
    window.addEventListener('online', updateConnection)
    window.addEventListener('offline', updateConnection)
    return () => {
      window.removeEventListener('online', updateConnection)
      window.removeEventListener('offline', updateConnection)
    }
  }, [])

  useEffect(() => {
    authService.me()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setChecking(false))
  }, [])

  const logout = async () => {
    try {
      await authService.logout()
    } finally {
      setUser(null)
    }
  }

  if (checking) {
    return <main className="grid min-h-screen place-items-center bg-[#F8F5F1] text-sm text-black/50">Loading Fila...</main>
  }

  if (!user) {
    return <AuthPage mode={mode} onAuthenticated={setUser} onChangeMode={setMode} />
  }

  return (
    <>
      {!online && (
        <div className="fixed left-1/2 top-3 z-50 -translate-x-1/2 rounded-lg bg-[#171717] px-4 py-2 text-xs text-white shadow-lg">
          Reconnecting to the network...
        </div>
      )}
      <DashboardPage user={user} onLogout={() => void logout()} />
    </>
  )
}

export default App
