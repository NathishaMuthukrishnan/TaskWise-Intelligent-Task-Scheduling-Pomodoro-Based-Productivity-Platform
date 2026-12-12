import {
  ArrowRight,
  CalendarClock,
  Check,
  Clock,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  PRIORITY_LABEL,
  PRIORITY_TEXT_CLASS,
  formatCountdown,
  formatDurationMinutes,
  formatFocusHours,
  formatShortDateTime,
  formatTimeRange,
  isSameLocalDay,
} from '../lib/format.ts';
import type {
  AnalyticsData,
  PomodoroStateData,
  TaskItem,
  UserProfile,
} from '../types.ts';

interface DashboardViewProps {
  user: UserProfile;
  tasks: TaskItem[];
  analytics: AnalyticsData | null;
  pomodoro: {
    state: PomodoroStateData;
    displaySeconds: number;
    progressRatio: number;
    startOrResume: () => void;
    pause: () => void;
    reset: () => void;
  };
  onNewTask: () => void;
  onEditTask: (task: TaskItem) => void;
  onToggleComplete: (task: TaskItem) => void;
  onFocusTask: (task: TaskItem) => void;
  onNavigate: (tab: 'overview' | 'tasks' | 'pomodoro' | 'calendar' | 'analytics') => void;
  onOpenReschedule: () => void;
}

export function DashboardView({
  user,
  tasks,
  analytics,
  pomodoro,
  onNewTask,
  onEditTask,
  onToggleComplete,
  onFocusTask,
  onNavigate,
  onOpenReschedule,
}: DashboardViewProps) {
  const now = new Date();

  const todaysTasks = tasks.filter((t) => {
    const schedToday = t.scheduledStart ? isSameLocalDay(new Date(t.scheduledStart), now) : false;
    const dueToday = t.deadline ? isSameLocalDay(new Date(t.deadline), now) : false;
    return schedToday || dueToday;
  });

  const completedCount = tasks.filter((t) => t.status === 'completed').length;
  const pendingCount = tasks.filter((t) => t.status !== 'completed').length;
  const todayFocusMins = analytics?.summary.todayFocusMinutes ?? 0;
  const weeklyFocusMins = analytics?.summary.totalFocusMinutes ?? 0;
  const dailyGoalMins = user.dailyGoalMinutes || 150;
  const dailyGoalPct = Math.min(100, Math.round((todayFocusMins / dailyGoalMins) * 100));

  const priorityQueue = tasks
    .filter((t) => t.status !== 'completed')
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 6);

  const upcomingDeadlines = tasks
    .filter((t) => t.status !== 'completed' && t.deadline)
    .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime())
    .slice(0, 5);

  const needsRescheduleCount = tasks.filter((t) => {
    if (t.status === 'completed') return false;
    if (!t.scheduledStart || !t.scheduledEnd) return true;
    return new Date(t.scheduledEnd) < now;
  }).length;

  const activeTask = tasks.find((t) => t.id === pomodoro.state.activeTaskId) ?? null;
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - pomodoro.progressRatio);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Good {now.getHours() < 12 ? 'morning' : now.getHours() < 17 ? 'afternoon' : 'evening'},{' '}
            {user.displayName.split(' ')[0] || 'there'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {now.toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}{' '}
            · Work window {String(user.workStartHour).padStart(2, '0')}:00–
            {String(user.workEndHour).padStart(2, '0')}:00
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {needsRescheduleCount > 0 && (
            <button
              type="button"
              onClick={onOpenReschedule}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Smart Schedule ({needsRescheduleCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={onNewTask}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Task</span>
          </button>
        </div>
      </div>

      {/* 4-column KPI summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Today&apos;s Agenda</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono-tabular text-slate-900">
              {todaysTasks.length}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {todaysTasks.filter((t) => t.status === 'completed').length} done
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Completed / Pending</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono-tabular text-slate-900">
              {completedCount}
              <span className="text-base font-normal text-slate-400"> / {pendingCount}</span>
            </span>
            <span className="text-xs text-emerald-700 font-medium tabular-nums">
              {analytics?.summary.completionRate ?? 0}% rate
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Focus Today</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono-tabular text-slate-900">
              {formatDurationMinutes(todayFocusMins)}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              of {formatDurationMinutes(dailyGoalMins)} goal
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-indigo-600 rounded-full transition-all duration-300"
              style={{ width: `${dailyGoalPct}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">7-Day Focus Hours</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono-tabular text-slate-900">
              {formatFocusHours(weeklyFocusMins)}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {analytics?.summary.totalSessions ?? 0} sessions
            </span>
          </div>
        </div>
      </div>

      {/* Main workspace split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Priority Queue */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Prioritized Focus Queue
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ranked automatically by priority level and deadline urgency
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {priorityQueue.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-900">Your queue is clear</p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Add your next task with an estimated duration and optional deadline to get smart
                slot recommendations.
              </p>
              <button
                type="button"
                onClick={onNewTask}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create First Task</span>
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {priorityQueue.map((task) => {
                const isOverdue = task.deadline && new Date(task.deadline) < now;
                return (
                  <li
                    key={task.id}
                    className="px-5 py-3.5 hover:bg-slate-50/80 transition-colors flex items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => onToggleComplete(task)}
                        aria-label={`Mark "${task.title}" as completed`}
                        className="mt-0.5 w-5 h-5 rounded-md border border-slate-300 hover:border-indigo-600 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                      >
                        {task.status === 'completed' && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                      </button>

                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onEditTask(task)}
                          className="text-sm font-medium text-slate-900 hover:text-indigo-700 text-left truncate block max-w-full cursor-pointer"
                        >
                          {task.title}
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mt-1">
                          <span className={PRIORITY_TEXT_CLASS[task.priority]}>
                            {PRIORITY_LABEL[task.priority]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{task.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{task.estimatedMinutes}m</span>
                          <span aria-hidden="true">·</span>
                          <span className={task.scheduledStart ? 'text-slate-700' : 'text-amber-700'}>
                            {formatTimeRange(task.scheduledStart, task.scheduledEnd)}
                          </span>
                          {isOverdue && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-red-700 font-medium">Overdue deadline</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onFocusTask(task)}
                        title="Start Pomodoro on this task"
                        className="px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Focus
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right: Pomodoro Spotlight + Upcoming Deadlines */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Pomodoro Focus
                </h2>
                <p className="text-xs text-slate-500">
                  {pomodoro.state.mode === 'focus'
                    ? 'Focus Session'
                    : pomodoro.state.mode === 'short_break'
                      ? 'Short Break'
                      : 'Long Break'}{' '}
                  · Cycle {(pomodoro.state.completedCycleCount % 4) + 1} of 4
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('pomodoro')}
                className="text-xs font-medium text-indigo-700 hover:text-indigo-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                Open Studio
              </button>
            </div>

            <div className="flex items-center gap-5">
              <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
                <svg className="w-32 h-32 -rotate-90" viewBox="0 0 128 128">
                  <circle
                    cx="64"
                    cy="64"
                    r={radius}
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="7"
                  />
                  <circle
                    cx="64"
                    cy="64"
                    r={radius}
                    fill="none"
                    stroke={pomodoro.state.mode === 'focus' ? '#4F46E5' : '#16A34A'}
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeOffset}
                    className="transition-all duration-300"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono-tabular text-2xl font-semibold text-slate-900">
                    {formatCountdown(pomodoro.displaySeconds)}
                  </span>
                </div>
              </div>

              <div className="flex-1 min-w-0 space-y-3">
                <div className="text-xs text-slate-600 truncate">
                  {activeTask ? (
                    <span>
                      Linked: <strong className="text-slate-900 font-medium">{activeTask.title}</strong>
                    </span>
                  ) : (
                    <span>No task linked yet</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {pomodoro.state.status === 'running' ? (
                    <button
                      type="button"
                      onClick={pomodoro.pause}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={pomodoro.startOrResume}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{pomodoro.state.status === 'paused' ? 'Resume' : 'Start'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={pomodoro.reset}
                    aria-label="Reset timer"
                    className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Upcoming Deadlines
              </h2>
              <CalendarClock className="w-4 h-4 text-slate-400" />
            </div>

            {upcomingDeadlines.length === 0 ? (
              <div className="p-5 text-xs text-slate-500">
                No pending deadlines set. Add a deadline when creating a task to track urgency here.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {upcomingDeadlines.map((task) => {
                  const deadlineDate = new Date(task.deadline!);
                  const diffHrs = (deadlineDate.getTime() - now.getTime()) / (1000 * 60 * 60);
                  const urgencyColor =
                    diffHrs < 0
                      ? 'text-red-700 font-semibold'
                      : diffHrs <= 24
                        ? 'text-amber-700 font-medium'
                        : 'text-slate-600';

                  return (
                    <li
                      key={task.id}
                      onClick={() => onEditTask(task)}
                      className="px-5 py-3 hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">{task.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {task.category} · {PRIORITY_LABEL[task.priority]}
                        </div>
                      </div>
                      <div className={`text-xs font-mono-tabular shrink-0 ${urgencyColor}`}>
                        <Clock className="w-3 h-3 inline mr-1 -mt-0.5" />
                        {formatShortDateTime(task.deadline)}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
