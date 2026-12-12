export type TaskPriority = 'critical' | 'high' | 'medium' | 'low';
export type TaskStatus = 'pending' | 'in_progress' | 'completed';
export type PomodoroMode = 'focus' | 'short_break' | 'long_break';
export type PomodoroStatus = 'idle' | 'running' | 'paused';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  workStartHour: number;
  workEndHour: number;
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  dailyGoalMinutes: number;
  createdAt: string;
}

export interface TaskItem {
  id: number;
  userId: number;
  title: string;
  description: string;
  category: string;
  priority: TaskPriority;
  status: TaskStatus;
  estimatedMinutes: number;
  deadline: string | null;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  priorityScore: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FocusSessionItem {
  id: number;
  taskId: number | null;
  taskTitle: string | null;
  taskCategory: string | null;
  sessionType: PomodoroMode;
  durationMinutes: number;
  startedAt: string;
  completedAt: string;
  notes: string;
}

export interface PomodoroStateData {
  id?: number;
  userId?: number;
  mode: PomodoroMode;
  status: PomodoroStatus;
  targetEndAt: string | null;
  remainingSeconds: number;
  completedCycleCount: number;
  activeTaskId: number | null;
  updatedAt?: string;
}

export interface AnalyticsData {
  summary: {
    days: number;
    totalFocusMinutes: number;
    todayFocusMinutes: number;
    dailyGoalMinutes: number;
    totalSessions: number;
    totalCompletedTasks: number;
    totalPendingTasks: number;
    completionRate: number;
    streakDays: number;
  };
  dailySeries: Array<{
    date: string;
    label: string;
    focusMinutes: number;
    completedTasks: number;
    sessions: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    completed: number;
    active: number;
    total: number;
  }>;
  priorityBreakdown: Array<{
    priority: string;
    count: number;
    completed: number;
  }>;
}

export interface SuggestedSlot {
  start: string;
  end: string;
  score: number;
  reason: string;
}

export interface RescheduleProposal {
  taskId: number;
  title: string;
  priority: TaskPriority;
  previousStart: string | null;
  previousEnd: string | null;
  newStart: string;
  newEnd: string;
  reason: string;
}
