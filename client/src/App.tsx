import { useEffect, useState } from 'react'
import { AuthPage } from './pages/AuthPage'
import { DashboardPage } from './pages/DashboardPage'
import { authService, type AuthUser } from './services/auth'

function App() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [user, setUser] = useState<AuthUser | null>(null)
  const [checking, setChecking] = useState(true)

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

  return <DashboardPage user={user} onLogout={() => void logout()} />
}

export default App
