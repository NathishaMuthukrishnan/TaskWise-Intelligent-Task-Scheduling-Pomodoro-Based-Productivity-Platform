import { authFetch } from './firebase.ts';
import type {
  AnalyticsData,
  FocusSessionItem,
  PomodoroStateData,
  RescheduleProposal,
  SuggestedSlot,
  TaskItem,
  UserProfile,
} from '../types.ts';

export class ApiError extends Error {
  status: number;
  data?: Record<string, unknown>;

  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await authFetch(url, init);
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const message = typeof data.error === 'string' ? data.error : `Request failed (${response.status})`;
    throw new ApiError(message, response.status, data);
  }
  return data as T;
}

export const api = {
  getMe: () => requestJson<{ user: UserProfile }>('/api/me'),

  updatePreferences: (prefs: Partial<UserProfile>) =>
    requestJson<{ user: UserProfile }>('/api/me/preferences', {
      method: 'PATCH',
      body: JSON.stringify(prefs),
    }),

  listTasks: () => requestJson<{ tasks: TaskItem[] }>('/api/tasks'),

  createTask: (payload: {
    title: string;
    description?: string;
    category: string;
    priority: string;
    status: string;
    estimatedMinutes: number;
    deadline: string | null;
    scheduledStart: string | null;
    scheduledEnd: string | null;
  }) =>
    requestJson<{ task: TaskItem }>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTask: (
    taskId: number,
    payload: Partial<{
      title: string;
      description: string;
      category: string;
      priority: string;
      status: string;
      estimatedMinutes: number;
      deadline: string | null;
      scheduledStart: string | null;
      scheduledEnd: string | null;
    }>,
  ) =>
    requestJson<{ task: TaskItem }>(`/api/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteTask: (taskId: number) =>
    requestJson<{ success: boolean }>(`/api/tasks/${taskId}`, {
      method: 'DELETE',
    }),

  suggestSlots: (payload: {
    durationMinutes: number;
    priority?: string;
    deadline?: string | null;
    excludeTaskId?: number;
  }) =>
    requestJson<{ slots: SuggestedSlot[] }>('/api/schedule/suggest', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  rescheduleTasks: (apply: boolean) =>
    requestJson<{ applied: boolean; proposals: RescheduleProposal[]; updatedTasks?: TaskItem[] }>(
      '/api/schedule/reschedule',
      {
        method: 'POST',
        body: JSON.stringify({ apply }),
      },
    ),

  getPomodoroState: () => requestJson<{ state: PomodoroStateData }>('/api/pomodoro/state'),

  savePomodoroState: (patch: Partial<PomodoroStateData>) =>
    requestJson<{ state: PomodoroStateData }>('/api/pomodoro/state', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  listFocusSessions: (limit = 50) =>
    requestJson<{ sessions: FocusSessionItem[] }>(`/api/focus-sessions?limit=${limit}`),

  createFocusSession: (payload: {
    taskId?: number | null;
    sessionType: string;
    durationMinutes: number;
    startedAt: string;
    completedAt: string;
    notes?: string;
  }) =>
    requestJson<{ session: FocusSessionItem }>('/api/focus-sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAnalytics: (days: number) => requestJson<AnalyticsData>(`/api/analytics?days=${days}`),
};
