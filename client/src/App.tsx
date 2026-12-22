import { Video } from 'lucide-react'

function App() {
  return (
    <main className="min-h-screen bg-[#F8F5F1] text-[#171717]">
      <nav className="flex h-16 items-center justify-between border-b border-black/10 px-6 md:px-10">
        <a href="/" className="flex items-center gap-2 font-semibold" aria-label="Fila home">
          <span className="grid size-9 place-items-center rounded-lg bg-[#70452F] text-white">
            <Video size={19} />
          </span>
          FILA
        </a>
      </nav>
      <section className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-5xl items-center px-6 py-16">
        <div className="max-w-2xl">
          <p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-[#E88735]">
            Collaboration platform
          </p>
          <h1 className="text-5xl font-semibold leading-tight md:text-6xl">
            Meet, share, and create together.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-[#171717]/70">
            Fila is being built for reliable video meetings, screen sharing,
            file collaboration, and real-time whiteboarding.
          </p>
          <div className="mt-8 inline-flex rounded-lg bg-[#70452F] px-5 py-3 text-sm font-semibold text-white">
            Project initialized
          </div>
        </div>
      </section>
    </main>
  )
}

export default App
