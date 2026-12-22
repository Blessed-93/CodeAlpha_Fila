import { useState, type FormEvent } from 'react'
import { Video } from 'lucide-react'
import { authService, type AuthUser } from '../services/auth'

interface AuthPageProps {
  mode: 'login' | 'register'
  onAuthenticated: (user: AuthUser) => void
  onChangeMode: (mode: 'login' | 'register') => void
}

export function AuthPage({ mode, onAuthenticated, onChangeMode }: AuthPageProps) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const result = mode === 'login'
        ? await authService.login({ email, password })
        : await authService.register({ fullName, email, password })
      onAuthenticated(result.user)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to continue')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#F8F5F1] px-6 py-12">
      <section className="w-full max-w-md rounded-xl border border-black/10 bg-white p-8 shadow-sm">
        <div className="mb-8 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-lg bg-[#70452F] text-white">
            <Video size={20} />
          </span>
          <span className="text-xl font-semibold">FILA</span>
        </div>
        <h1 className="text-3xl font-semibold">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
        <p className="mt-2 text-sm text-black/60">
          {mode === 'login' ? 'Sign in to continue to Fila.' : 'Start meeting and collaborating with your team.'}
        </p>

        <form className="mt-8 space-y-5" onSubmit={submit}>
          {mode === 'register' && (
            <label className="block text-sm font-medium">
              Full name
              <input
                className="mt-2 w-full rounded-lg border border-black/15 px-4 py-3 outline-none focus:border-[#70452F]"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                required
                minLength={2}
              />
            </label>
          )}
          <label className="block text-sm font-medium">
            Email address
            <input
              className="mt-2 w-full rounded-lg border border-black/15 px-4 py-3 outline-none focus:border-[#70452F]"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input
              className="mt-2 w-full rounded-lg border border-black/15 px-4 py-3 outline-none focus:border-[#70452F]"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={mode === 'register' ? 8 : 1}
            />
          </label>

          {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#E88735] px-4 py-3 font-semibold text-white disabled:opacity-60"
          >
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <button
          type="button"
          className="mt-6 w-full text-sm font-medium text-[#70452F]"
          onClick={() => onChangeMode(mode === 'login' ? 'register' : 'login')}
        >
          {mode === 'login' ? 'New to Fila? Create an account' : 'Already have an account? Sign in'}
        </button>
      </section>
    </main>
  )
}
