/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  CalendarDays,
  CheckSquare,
  Clock,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { TasksView } from './components/TasksView.tsx';
import { PomodoroView } from './components/PomodoroView.tsx';
import { CalendarView } from './components/CalendarView.tsx';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { TaskModal } from './components/TaskModal.tsx';
import { usePomodoro } from './hooks/usePomodoro.ts';
import { api } from './lib/api.ts';
import { auth, logOut, signInWithGoogle } from './lib/firebase.ts';
import { formatCountdown } from './lib/format.ts';
import {
  computeTaskReminders,
  sendBrowserNotification,
} from './lib/notifications.ts';
import type {
  AnalyticsData,
  FocusSessionItem,
  TaskItem,
  UserProfile,
} from './types.ts';

type NavTab = 'overview' | 'tasks' | 'pomodoro' | 'calendar' | 'analytics';

interface ToastMessage {
  id: number;
  message: string;
  tone: 'success' | 'info' | 'error';
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [sessions, setSessions] = useState<FocusSessionItem[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [analyticsDays, setAnalyticsDays] = useState(7);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [initialSlotStart, setInitialSlotStart] = useState<string | null>(null);
  const [showRescheduleModal, setShowRescheduleModal] = useState(false);

  const notifiedRemindersRef = useRef<Set<string>>(new Set());

  const notify = useCallback((message: string, tone: 'success' | 'info' | 'error' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const loadAnalytics = useCallback(async (days: number) => {
    setLoadingAnalytics(true);
    try {
      const data = await api.getAnalytics(days);
      setAnalytics(data);
    } catch (err) {
      console.error('Failed to load analytics:', err);
    } finally {
      setLoadingAnalytics(false);
    }
  }, []);

  const refreshAllData = useCallback(
    async (days = analyticsDays) => {
      try {
        const [meRes, tasksRes, sessionsRes, analyticsRes] = await Promise.all([
          api.getMe(),
          api.listTasks(),
          api.listFocusSessions(50),
          api.getAnalytics(days),
        ]);
        setUserProfile(meRes.user);
        setTasks(tasksRes.tasks);
        setSessions(sessionsRes.sessions);
        setAnalytics(analyticsRes);
        setWorkspaceError(null);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to load workspace data.';
        setWorkspaceError(message);
      }
    },
    [analyticsDays],
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthReady(true);

      if (fbUser) {
        setLoadingWorkspace(true);
        await refreshAllData(7);
        setLoadingWorkspace(false);
      } else {
        setUserProfile(null);
        setTasks([]);
        setSessions([]);
        setAnalytics(null);
      }
    });
    return () => unsub();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pomodoro = usePomodoro({
    user: userProfile,
    onSessionLogged: async () => {
      const [sessionsRes] = await Promise.all([
        api.listFocusSessions(50),
        loadAnalytics(analyticsDays),
      ]);
      setSessions(sessionsRes.sessions);
    },
    onNotify: notify,
  });

  // Periodic reminder checker for upcoming deadlines & starting-soon scheduled tasks
  const reminders = useMemo(() => computeTaskReminders(tasks), [tasks]);

  useEffect(() => {
    if (!userProfile) return;
    const check = () => {
      const current = computeTaskReminders(tasks);
      for (const item of current) {
        if (
          (item.kind === 'starting_soon' || item.urgency === 'critical') &&
          !notifiedRemindersRef.current.has(item.id)
        ) {
          notifiedRemindersRef.current.add(item.id);
          sendBrowserNotification(`TaskWise: ${item.title}`, item.subtitle);
        }
      }
    };
    check();
    const timer = window.setInterval(check, 60_000);
    return () => window.clearInterval(timer);
  }, [tasks, userProfile]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled or failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    notify('Signed out of TaskWise.', 'info');
  };

  const handleOpenNewTask = (initialStart?: string | null) => {
    setEditingTask(null);
    setInitialSlotStart(initialStart ?? null);
    setTaskModalOpen(true);
  };

  const handleEditTask = (task: TaskItem) => {
    setEditingTask(task);
    setInitialSlotStart(null);
    setTaskModalOpen(true);
  };

  const handleTaskSaved = async (_task: TaskItem, isNew: boolean) => {
    await refreshAllData(analyticsDays);
    notify(isNew ? 'Task created.' : 'Task updated.', 'success');
  };

  const handleToggleComplete = async (task: TaskItem) => {
    const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
    try {
      await api.updateTask(task.id, { status: nextStatus });
      await refreshAllData(analyticsDays);
      notify(
        nextStatus === 'completed' ? `Completed "${task.title}".` : `Reopened "${task.title}".`,
        'success',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update task status.', 'error');
    }
  };

  const handleDeleteTask = async (task: TaskItem) => {
    try {
      await api.deleteTask(task.id);
      await refreshAllData(analyticsDays);
      notify(`Deleted "${task.title}".`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete task.', 'error');
    }
  };

  const handleFocusTask = (task: TaskItem) => {
    pomodoro.setActiveTaskId(task.id);
    if (pomodoro.state.mode !== 'focus') {
      pomodoro.switchMode('focus');
    }
    setActiveTab('pomodoro');
    notify(`Linked Pomodoro to "${task.title}".`, 'info');
  };

  const handleChangeAnalyticsDays = async (days: number) => {
    setAnalyticsDays(days);
    await loadAnalytics(days);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm text-slate-500">
        Loading TaskWise...
      </div>
    );
  }

  if (!firebaseUser) {
    return <AuthScreen onSignIn={handleSignIn} signingIn={signingIn} error={authError} />;
  }

  if (loadingWorkspace && !userProfile) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm text-slate-600">
        Setting up your TaskWise workspace...
      </div>
    );
  }

  const navItems: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'tasks', label: 'Tasks & Schedule', icon: CheckSquare },
    { id: 'pomodoro', label: 'Pomodoro Focus', icon: Clock },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label ?? 'Overview';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <rect width="28" height="28" rx="7" fill="#4F46E5" />
              <circle cx="14" cy="14" r="7.5" stroke="#FFFFFF" strokeWidth="1.75" />
              <path d="M14 9.5V14L17 16" stroke="#FFFFFF" strokeWidth="1.75" strokeLinecap="round" />
            </svg>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              TaskWise
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="p-1.5 text-slate-500 hover:text-slate-900 lg:hidden cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-indigo-600' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="flex items-center gap-3 min-w-0">
            {userProfile?.photoUrl ? (
              <img
                src={userProfile.photoUrl}
                alt={userProfile.displayName}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-semibold shrink-0">
                {(userProfile?.displayName || firebaseUser.email || 'U').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 truncate">
                {userProfile?.displayName || firebaseUser.displayName || 'Workspace User'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">{firebaseUser.email}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg lg:hidden cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm font-medium text-slate-500 truncate">
              TaskWise <span className="mx-1.5 text-slate-300">/</span>
              <span className="text-slate-900 font-semibold">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {pomodoro.state.status !== 'idle' && (
              <button
                type="button"
                onClick={() => setActiveTab('pomodoro')}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-mono-tabular font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{formatCountdown(pomodoro.displaySeconds)}</span>
              </button>
            )}

            {/* Reminders Popover Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setRemindersOpen((o) => !o)}
                aria-label="Task reminders"
                className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {reminders.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-mono-tabular font-semibold flex items-center justify-center">
                    {reminders.length}
                  </span>
                )}
              </button>

              {remindersOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-50">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">
                      Reminders ({reminders.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setRemindersOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  {reminders.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500">
                      No urgent deadlines or upcoming scheduled blocks in the next 24 hours.
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                      {reminders.map((r) => {
                        const taskObj = tasks.find((t) => t.id === r.taskId);
                        return (
                          <li key={r.id} className="p-3 hover:bg-slate-50">
                            <button
                              type="button"
                              onClick={() => {
                                setRemindersOpen(false);
                                if (taskObj) handleEditTask(taskObj);
                              }}
                              className="w-full text-left cursor-pointer"
                            >
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                {r.title}
                              </div>
                              <div
                                className={`text-[11px] mt-0.5 ${
                                  r.urgency === 'critical'
                                    ? 'text-red-700 font-medium'
                                    : r.urgency === 'warning'
                                      ? 'text-amber-700'
                                      : 'text-indigo-700'
                                }`}
                              >
                                {r.subtitle}
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleOpenNewTask(null)}
              disabled={!userProfile}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Task</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-6xl mx-auto p-4 sm:p-6 lg:p-8">
          {workspaceError && (
            <div
              role="alert"
              className="mb-6 p-4 rounded-xl border border-red-200 bg-red-50 flex flex-wrap items-center justify-between gap-4 text-sm text-red-800"
            >
              <span>{workspaceError}</span>
              <button
                type="button"
                onClick={() => {
                  setLoadingWorkspace(true);
                  void refreshAllData(analyticsDays).finally(() => setLoadingWorkspace(false));
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-white border border-red-200 rounded-md hover:bg-red-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {!userProfile && !loadingWorkspace && workspaceError && (
            <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-xl mx-auto text-center space-y-4">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Unable to load your workspace
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                TaskWise couldn&apos;t reach its workspace data right now. Please try reconnecting
                in a moment.
              </p>
              <div className="pt-1 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setLoadingWorkspace(true);
                    void refreshAllData(analyticsDays).finally(() => setLoadingWorkspace(false));
                  }}
                  className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer"
                >
                  Retry Connection
                </button>
              </div>
            </div>
          )}

          {userProfile && activeTab === 'overview' && (
            <DashboardView
              user={userProfile}
              tasks={tasks}
              analytics={analytics}
              pomodoro={pomodoro}
              onNewTask={() => handleOpenNewTask(null)}
              onEditTask={handleEditTask}
              onToggleComplete={handleToggleComplete}
              onFocusTask={handleFocusTask}
              onNavigate={setActiveTab}
              onOpenReschedule={() => {
                setActiveTab('tasks');
                setShowRescheduleModal(true);
              }}
            />
          )}

          {userProfile && activeTab === 'tasks' && (
            <TasksView
              tasks={tasks}
              onNewTask={() => handleOpenNewTask(null)}
              onEditTask={handleEditTask}
              onToggleComplete={handleToggleComplete}
              onDeleteTask={handleDeleteTask}
              onFocusTask={handleFocusTask}
              onTasksRescheduled={() => refreshAllData(analyticsDays)}
              onNotify={notify}
              showRescheduleModal={showRescheduleModal}
              setShowRescheduleModal={setShowRescheduleModal}
            />
          )}

          {userProfile && activeTab === 'pomodoro' && (
            <PomodoroView
              user={userProfile}
              tasks={tasks}
              sessions={sessions}
              pomodoro={pomodoro}
              onUserUpdated={(u) => setUserProfile(u)}
              onNotify={notify}
            />
          )}

          {userProfile && activeTab === 'calendar' && (
            <CalendarView
              user={userProfile}
              tasks={tasks}
              onEditTask={handleEditTask}
              onToggleComplete={handleToggleComplete}
              onCreateAtSlot={(isoStart) => handleOpenNewTask(isoStart)}
            />
          )}

          {userProfile && activeTab === 'analytics' && (
            <AnalyticsView
              analytics={analytics}
              sessions={sessions}
              days={analyticsDays}
              loading={loadingAnalytics}
              onChangeDays={handleChangeAnalyticsDays}
            />
          )}
        </main>
      </div>

      {/* Create / Edit Task Modal */}
      <TaskModal
        open={taskModalOpen}
        editingTask={editingTask}
        initialScheduledStart={initialSlotStart}
        onClose={() => setTaskModalOpen(false)}
        onSaved={handleTaskSaved}
      />

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm">
          {toasts.map((t) => (
            <div
              key={t.id}
              role="status"
              className={`px-4 py-3 rounded-xl border text-xs font-medium shadow-md flex items-center justify-between gap-3 ${
                t.tone === 'error'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : t.tone === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <span>{t.message}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                aria-label="Dismiss notification"
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
