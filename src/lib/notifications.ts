import type { TaskItem } from '../types.ts';

export interface ReminderItem {
  id: string;
  kind: 'overdue_deadline' | 'upcoming_deadline' | 'starting_soon' | 'missed_schedule';
  title: string;
  subtitle: string;
  taskId: number;
  urgency: 'critical' | 'warning' | 'info';
  timestamp: string;
}

export function playChime(kind: 'focus_done' | 'break_done' = 'focus_done') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = kind === 'focus_done' ? [523.25, 659.25, 783.99] : [587.33, 440.0];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.5);
    });
  } catch {
    // Ignore audio context restrictions if user has not interacted yet
  }
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  return Notification.requestPermission();
}

export function sendBrowserNotification(title: string, body: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      tag: `taskwise-${title}`,
    });
  } catch {
    // Some browsers disallow Notification constructor in restricted contexts
  }
}

export function computeTaskReminders(tasks: TaskItem[], now: Date = new Date()): ReminderItem[] {
  const items: ReminderItem[] = [];
  const nowMs = now.getTime();

  for (const task of tasks) {
    if (task.status === 'completed') continue;

    if (task.deadline) {
      const deadlineMs = new Date(task.deadline).getTime();
      const diffHours = (deadlineMs - nowMs) / (1000 * 60 * 60);
      if (diffHours < 0) {
        items.push({
          id: `overdue-dl-${task.id}`,
          kind: 'overdue_deadline',
          title: task.title,
          subtitle: `Deadline passed ${formatRelativeTime(deadlineMs, nowMs)}`,
          taskId: task.id,
          urgency: 'critical',
          timestamp: task.deadline,
        });
      } else if (diffHours <= 24) {
        items.push({
          id: `upcoming-dl-${task.id}`,
          kind: 'upcoming_deadline',
          title: task.title,
          subtitle: `Deadline due ${formatRelativeTime(deadlineMs, nowMs)}`,
          taskId: task.id,
          urgency: diffHours <= 3 ? 'critical' : 'warning',
          timestamp: task.deadline,
        });
      }
    }

    if (task.scheduledStart && task.scheduledEnd) {
      const startMs = new Date(task.scheduledStart).getTime();
      const endMs = new Date(task.scheduledEnd).getTime();
      const minsToStart = (startMs - nowMs) / (1000 * 60);

      if (minsToStart >= -5 && minsToStart <= 30) {
        items.push({
          id: `start-soon-${task.id}`,
          kind: 'starting_soon',
          title: task.title,
          subtitle:
            minsToStart <= 0
              ? 'Scheduled session in progress now'
              : `Scheduled to start in ${Math.round(minsToStart)} min`,
          taskId: task.id,
          urgency: 'info',
          timestamp: task.scheduledStart,
        });
      } else if (endMs < nowMs) {
        items.push({
          id: `missed-sched-${task.id}`,
          kind: 'missed_schedule',
          title: task.title,
          subtitle: 'Scheduled block ended unfinished — ready to reschedule',
          taskId: task.id,
          urgency: 'warning',
          timestamp: task.scheduledEnd,
        });
      }
    }
  }

  const order = { critical: 0, warning: 1, info: 2 };
  return items.sort((a, b) => order[a.urgency] - order[b.urgency]);
}

function formatRelativeTime(targetMs: number, nowMs: number): string {
  const diffMin = Math.round(Math.abs(targetMs - nowMs) / (1000 * 60));
  const isPast = targetMs < nowMs;
  if (diffMin < 60) {
    return isPast ? `${diffMin}m ago` : `in ${diffMin}m`;
  }
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) {
    return isPast ? `${diffHours}h ago` : `in ${diffHours}h`;
  }
  const diffDays = Math.round(diffHours / 24);
  return isPast ? `${diffDays}d ago` : `in ${diffDays}d`;
}
