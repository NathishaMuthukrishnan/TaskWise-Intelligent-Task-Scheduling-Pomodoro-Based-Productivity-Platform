import { useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  Save,
  SkipForward,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import {
  formatCountdown,
  formatShortDateTime,
} from '../lib/format.ts';
import {
  playChime,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
} from '../lib/notifications.ts';
import type {
  FocusSessionItem,
  PomodoroMode,
  PomodoroStateData,
  TaskItem,
  UserProfile,
} from '../types.ts';

interface PomodoroViewProps {
  user: UserProfile;
  tasks: TaskItem[];
  sessions: FocusSessionItem[];
  pomodoro: {
    state: PomodoroStateData;
    displaySeconds: number;
    progressRatio: number;
    startOrResume: () => void;
    pause: () => void;
    reset: (mode?: PomodoroMode) => void;
    switchMode: (mode: PomodoroMode) => void;
    setActiveTaskId: (taskId: number | null) => void;
    completeEarlyAndLog: () => Promise<void>;
    syncDurationFromPreferences: (u: UserProfile) => void;
  };
  onUserUpdated: (user: UserProfile) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

export function PomodoroView({
  user,
  tasks,
  sessions,
  pomodoro,
  onUserUpdated,
  onNotify,
}: PomodoroViewProps) {
  const [focusMins, setFocusMins] = useState(user.focusMinutes);
  const [shortMins, setShortMins] = useState(user.shortBreakMinutes);
  const [longMins, setLongMins] = useState(user.longBreakMinutes);
  const [dailyGoalMins, setDailyGoalMins] = useState(user.dailyGoalMinutes);
  const [workStartHour, setWorkStartHour] = useState(user.workStartHour);
  const [workEndHour, setWorkEndHour] = useState(user.workEndHour);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );

  useEffect(() => {
    setFocusMins(user.focusMinutes);
    setShortMins(user.shortBreakMinutes);
    setLongMins(user.longBreakMinutes);
    setDailyGoalMins(user.dailyGoalMinutes);
    setWorkStartHour(user.workStartHour);
    setWorkEndHour(user.workEndHour);
  }, [user]);

  const activeTasks = tasks.filter((t) => t.status !== 'completed');

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    if (workEndHour <= workStartHour) {
      onNotify('Work end hour must be after start hour.', 'error');
      return;
    }
    setSavingPrefs(true);
    try {
      const res = await api.updatePreferences({
        focusMinutes: focusMins,
        shortBreakMinutes: shortMins,
        longBreakMinutes: longMins,
        dailyGoalMinutes: dailyGoalMins,
        workStartHour,
        workEndHour,
      });
      onUserUpdated(res.user);
      pomodoro.syncDurationFromPreferences(res.user);
      onNotify('Timer and schedule preferences saved.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save preferences.', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleEnableNotifications = async () => {
    const result = await requestBrowserNotificationPermission();
    setNotifPermission(result);
    if (result === 'granted') {
      playChime('focus_done');
      sendBrowserNotification('TaskWise Notifications Active', 'You will be alerted when focus and break sessions finish.');
      onNotify('Browser notifications enabled.', 'success');
    } else if (result === 'denied') {
      onNotify('Browser notifications are blocked in your browser settings.', 'info');
    }
  };

  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - pomodoro.progressRatio);
  const completedInCycle = pomodoro.state.completedCycleCount % 4;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Pomodoro Focus Studio
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Timestamp-synced timer that persists across page navigation and refreshes
          </p>
        </div>

        <button
          type="button"
          onClick={handleEnableNotifications}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Bell className="w-3.5 h-3.5 text-indigo-600" />
          <span>
            {notifPermission === 'granted'
              ? 'Alerts Enabled'
              : notifPermission === 'denied'
                ? 'Alerts Blocked'
                : 'Enable Browser Alerts'}
          </span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Timer Panel */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col items-center">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-8">
            {(
              [
                { id: 'focus', label: `Focus (${user.focusMinutes}m)` },
                { id: 'short_break', label: `Short Break (${user.shortBreakMinutes}m)` },
                { id: 'long_break', label: `Long Break (${user.longBreakMinutes}m)` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => pomodoro.switchMode(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  pomodoro.state.mode === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-60 h-60 flex items-center justify-center">
            <svg className="w-60 h-60 -rotate-90" viewBox="0 0 240 240">
              <circle
                cx="120"
                cy="120"
                r={radius}
                fill="none"
                stroke="#E2E8F0"
                strokeWidth="9"
              />
              <circle
                cx="120"
                cy="120"
                r={radius}
                fill="none"
                stroke={
                  pomodoro.state.mode === 'focus'
                    ? '#4F46E5'
                    : pomodoro.state.mode === 'short_break'
                      ? '#16A34A'
                      : '#0284C7'
                }
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeOffset}
                className="transition-all duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono-tabular text-5xl font-semibold tracking-tight text-slate-900">
                {formatCountdown(pomodoro.displaySeconds)}
              </span>
              <span className="text-xs text-slate-500 mt-2">
                {pomodoro.state.status === 'running'
                  ? 'In progress'
                  : pomodoro.state.status === 'paused'
                    ? 'Paused'
                    : 'Ready'}
              </span>
            </div>
          </div>

          {/* 4-session cycle progress */}
          <div className="mt-6 flex items-center gap-3 text-xs text-slate-600">
            <span>Long break cycle:</span>
            <div className="flex items-center gap-1.5" aria-label={`${completedInCycle} of 4 focus sessions completed`}>
              {[0, 1, 2, 3].map((idx) => (
                <span
                  key={idx}
                  className={`w-6 h-2 rounded-sm ${
                    idx < completedInCycle ? 'bg-indigo-600' : 'bg-slate-200'
                  }`}
                />
              ))}
            </div>
            <span className="font-mono-tabular text-slate-500">
              {pomodoro.state.completedCycleCount} total
            </span>
          </div>

          {/* Primary Controls */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {pomodoro.state.status === 'running' ? (
              <button
                type="button"
                onClick={pomodoro.pause}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Pause className="w-4 h-4" />
                <span>Pause</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={pomodoro.startOrResume}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4" />
                <span>{pomodoro.state.status === 'paused' ? 'Resume' : 'Start Session'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => pomodoro.reset()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={() => void pomodoro.completeEarlyAndLog()}
              title="Finish and record elapsed session to database"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <SkipForward className="w-4 h-4" />
              <span>Finish &amp; Log</span>
            </button>
          </div>

          {/* Active Task Linker */}
          <div className="w-full mt-8 pt-6 border-t border-slate-200">
            <label htmlFor="pomo-task-select" className="block text-xs font-medium text-slate-700 mb-1.5">
              Focus Task (Optional)
            </label>
            <select
              id="pomo-task-select"
              value={pomodoro.state.activeTaskId ?? ''}
              onChange={(e) =>
                pomodoro.setActiveTaskId(e.target.value ? Number(e.target.value) : null)
              }
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
            >
              <option value="">General deep focus (no specific task)</option>
              {activeTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.category} · {t.estimatedMinutes}m)
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Right: Custom Durations & Work Hours + Recent Focus Logs */}
        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={handleSavePreferences}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <h2 className="font-display text-base font-semibold text-slate-900">
              Timer &amp; Schedule Settings
            </h2>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="pref-focus" className="block text-xs text-slate-600 mb-1">
                  Focus (min)
                </label>
                <input
                  id="pref-focus"
                  type="number"
                  min={5}
                  max={120}
                  value={focusMins}
                  onChange={(e) => setFocusMins(Number(e.target.value) || 25)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-600"
                />
              </div>
              <div>
                <label htmlFor="pref-short" className="block text-xs text-slate-600 mb-1">
                  Short Break
                </label>
                <input
                  id="pref-short"
                  type="number"
                  min={1}
                  max={45}
                  value={shortMins}
                  onChange={(e) => setShortMins(Number(e.target.value) || 5)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-600"
                />
              </div>
              <div>
                <label htmlFor="pref-long" className="block text-xs text-slate-600 mb-1">
                  Long Break
                </label>
                <input
                  id="pref-long"
                  type="number"
                  min={5}
                  max={60}
                  value={longMins}
                  onChange={(e) => setLongMins(Number(e.target.value) || 15)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="pref-goal" className="block text-xs text-slate-600 mb-1">
                  Daily Goal (m)
                </label>
                <input
                  id="pref-goal"
                  type="number"
                  min={15}
                  max={720}
                  step={15}
                  value={dailyGoalMins}
                  onChange={(e) => setDailyGoalMins(Number(e.target.value) || 150)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-600"
                />
              </div>
              <div>
                <label htmlFor="pref-wstart" className="block text-xs text-slate-600 mb-1">
                  Work Start (hr)
                </label>
                <input
                  id="pref-wstart"
                  type="number"
                  min={0}
                  max={22}
                  value={workStartHour}
                  onChange={(e) => setWorkStartHour(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-600"
                />
              </div>
              <div>
                <label htmlFor="pref-wend" className="block text-xs text-slate-600 mb-1">
                  Work End (hr)
                </label>
                <input
                  id="pref-wend"
                  type="number"
                  min={1}
                  max={23}
                  value={workEndHour}
                  onChange={(e) => setWorkEndHour(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingPrefs}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingPrefs ? 'Saving...' : 'Save Preferences'}</span>
            </button>
          </form>

          <section className="bg-white border border-slate-200 rounded-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Recent Completed Sessions
              </h2>
              <span className="text-xs font-mono-tabular text-slate-500">{sessions.length} logged</span>
            </div>
            {sessions.length === 0 ? (
              <div className="p-5 text-xs text-slate-500">
                Complete a focus or break session to see your logged history here.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {sessions.slice(0, 8).map((s) => (
                  <li key={s.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 truncate flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{s.taskTitle || (s.sessionType === 'focus' ? 'Deep Focus Session' : 'Break Session')}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {s.sessionType.replace('_', ' ')} · {formatShortDateTime(s.completedAt)}
                      </div>
                    </div>
                    <span className="text-xs font-mono-tabular font-semibold text-slate-700 shrink-0">
                      {s.durationMinutes}m
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
