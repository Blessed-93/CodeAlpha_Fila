import { useState } from 'react'
import { AuthPage } from './pages/AuthPage'
import type { AuthUser } from './services/auth'

function App() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [user, setUser] = useState<AuthUser | null>(null)

  if (!user) {
    return <AuthPage mode={mode} onAuthenticated={setUser} onChangeMode={setMode} />
  }

  return (
    <main className="min-h-screen bg-[#F8F5F1] text-[#171717]">
      <nav className="flex h-16 items-center justify-between border-b border-black/10 bg-white px-6 md:px-10">
        <span className="font-semibold">FILA</span>
        <span className="text-sm text-black/60">{user.fullName}</span>
      </nav>
      <section className="mx-auto max-w-5xl px-6 py-12">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#E88735]">Dashboard</p>
        <h1 className="mt-3 text-4xl font-semibold">Welcome, {user.fullName}</h1>
      </section>
    </main>
  )
}

export default App
