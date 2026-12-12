import { ArrowRight, CalendarDays, CheckCircle2, Clock, LineChart } from 'lucide-react';

interface AuthScreenProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  error: string | null;
}

export function AuthScreen({ onSignIn, signingIn, error }: AuthScreenProps) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 py-6 flex items-center justify-between gap-8 border-b border-slate-200">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect width="28" height="28" rx="7" fill="#4F46E5" />
            <circle cx="14" cy="14" r="7.5" stroke="#FFFFFF" strokeWidth="1.75" />
            <path d="M14 9.5V14L17 16" stroke="#FFFFFF" strokeWidth="1.75" strokeLinecap="round" />
          </svg>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            TaskWise
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Scheduling
          </a>
          <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Pomodoro
          </a>
          <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Planner
          </a>
          <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Analytics
          </a>
        </nav>

        <button
          type="button"
          onClick={onSignIn}
          disabled={signingIn}
          className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {signingIn ? 'Signing in...' : 'Sign In'}
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-7 space-y-6">
          <p className="text-sm font-medium text-indigo-700">
            Organize Tasks · Manage Time · Stay Focused
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.1]">
            Structured time blocks and deep focus for every deadline.
          </h1>
          <p className="text-base sm:text-lg text-slate-600 max-w-2xl leading-relaxed">
            TaskWise combines automatic priority scoring, conflict-free schedule slot suggestions,
            a persistent Pomodoro timer, and real-time productivity analytics in one workspace.
          </p>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-sm text-red-800 max-w-lg"
            >
              {error}
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>{signingIn ? 'Connecting to Google...' : 'Continue with Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <span className="text-xs text-slate-500">
              Private workspace · Synced securely to Cloud SQL
            </span>
          </div>
        </div>

        <div id="features" className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Included in your workspace
          </h2>
          <div className="divide-y divide-slate-100">
            <div className="py-3.5 first:pt-0 flex items-start gap-3.5">
              <CheckCircle2 className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Intelligent Auto-Scheduling</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Ranks tasks by urgency and deadline proximity, suggests open slots without overlaps,
                  and reschedules unfinished blocks.
                </p>
              </div>
            </div>
            <div className="py-3.5 flex items-start gap-3.5">
              <Clock className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Persistent Pomodoro Studio</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  25/5/15 cycles with custom durations, browser reminders, and timestamp-accurate
                  persistence across page refreshes.
                </p>
              </div>
            </div>
            <div className="py-3.5 flex items-start gap-3.5">
              <CalendarDays className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Daily, Weekly & Monthly Planner</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Manage scheduled blocks and deadline markers across day, week, and month horizons.
                </p>
              </div>
            </div>
            <div className="py-3.5 last:pb-0 flex items-start gap-3.5">
              <LineChart className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Real-Data Analytics</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Track daily focus hours against your goal, completion rates, and focus session logs.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
