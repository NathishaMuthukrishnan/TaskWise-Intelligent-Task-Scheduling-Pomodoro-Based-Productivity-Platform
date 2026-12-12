export type TaskPriority = 'critical' | 'high' | 'medium' | 'low';
export type TaskStatus = 'pending' | 'in_progress' | 'completed';

export interface ScheduleBlock {
  id?: number;
  title?: string;
  start: Date;
  end: Date;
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

const PRIORITY_WEIGHTS: Record<TaskPriority, number> = {
  critical: 100,
  high: 75,
  medium: 50,
  low: 25,
};

export function computePriorityScore(
  task: {
    priority: string;
    deadline?: Date | string | null;
    estimatedMinutes: number;
    status: string;
  },
  now: Date = new Date(),
): number {
  const priority = (task.priority as TaskPriority) in PRIORITY_WEIGHTS ? (task.priority as TaskPriority) : 'medium';
  let score = PRIORITY_WEIGHTS[priority];

  if (task.status === 'completed') {
    return 0;
  }

  if (task.status === 'in_progress') {
    score += 12;
  }

  if (task.deadline) {
    const deadlineDate = typeof task.deadline === 'string' ? new Date(task.deadline) : task.deadline;
    if (!Number.isNaN(deadlineDate.getTime())) {
      const hoursLeft = (deadlineDate.getTime() - now.getTime()) / (1000 * 60 * 60);
      if (hoursLeft <= 0) {
        score += 65;
      } else if (hoursLeft <= 6) {
        score += 55;
      } else if (hoursLeft <= 24) {
        score += 40;
      } else if (hoursLeft <= 48) {
        score += 28;
      } else if (hoursLeft <= 120) {
        score += 15;
      } else {
        score += 5;
      }
    }
  }

  // Slight momentum boost for shorter actionable tasks
  const durationBonus = Math.max(0, 8 - Math.floor(task.estimatedMinutes / 20));
  return score + durationBonus;
}

export function hasTimeOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();
}

function roundUpToQuarterHour(date: Date): Date {
  const result = new Date(date.getTime());
  result.setSeconds(0, 0);
  const minutes = result.getMinutes();
  const remainder = minutes % 15;
  if (remainder !== 0) {
    result.setMinutes(minutes + (15 - remainder));
  }
  return result;
}

export function findAvailableSlots(params: {
  durationMinutes: number;
  existingBlocks: ScheduleBlock[];
  workStartHour: number;
  workEndHour: number;
  priority?: string;
  deadline?: Date | string | null;
  searchDays?: number;
  fromDate?: Date;
  excludeTaskId?: number;
}): SuggestedSlot[] {
  const durationMs = Math.max(15, params.durationMinutes) * 60 * 1000;
  const searchDays = params.searchDays ?? 7;
  const now = params.fromDate ? new Date(params.fromDate) : new Date();
  const roundedNow = roundUpToQuarterHour(now);
  const deadlineDate = params.deadline
    ? typeof params.deadline === 'string'
      ? new Date(params.deadline)
      : params.deadline
    : null;
  const validDeadline = deadlineDate && !Number.isNaN(deadlineDate.getTime()) ? deadlineDate : null;

  const activeBlocks = params.existingBlocks
    .filter((b) => (params.excludeTaskId === undefined ? true : b.id !== params.excludeTaskId))
    .map((b) => ({
      start: new Date(b.start),
      end: new Date(b.end),
    }))
    .filter((b) => !Number.isNaN(b.start.getTime()) && !Number.isNaN(b.end.getTime()) && b.end > b.start)
    .sort((a, b) => a.start.getTime() - b.start.getTime());

  const candidates: SuggestedSlot[] = [];

  for (let dayOffset = 0; dayOffset < searchDays; dayOffset++) {
    const dayBase = new Date(roundedNow);
    dayBase.setDate(roundedNow.getDate() + dayOffset);

    const windowStart = new Date(dayBase);
    windowStart.setHours(params.workStartHour, 0, 0, 0);

    const windowEnd = new Date(dayBase);
    windowEnd.setHours(params.workEndHour, 0, 0, 0);

    if (windowEnd <= windowStart) continue;

    const effectiveStart = dayOffset === 0 && roundedNow > windowStart ? roundedNow : windowStart;
    if (effectiveStart.getTime() + durationMs > windowEnd.getTime()) {
      continue;
    }

    // Merge blocks overlapping [effectiveStart, windowEnd]
    const dayBlocks = activeBlocks
      .filter((b) => b.end > effectiveStart && b.start < windowEnd)
      .map((b) => ({
        start: b.start < effectiveStart ? effectiveStart : b.start,
        end: b.end > windowEnd ? windowEnd : b.end,
      }))
      .sort((a, b) => a.start.getTime() - b.start.getTime());

    const freeGaps: Array<{ start: Date; end: Date }> = [];
    let cursor = new Date(effectiveStart);

    for (const block of dayBlocks) {
      if (block.start > cursor) {
        freeGaps.push({ start: new Date(cursor), end: new Date(block.start) });
      }
      if (block.end > cursor) {
        cursor = new Date(block.end);
      }
    }
    if (cursor < windowEnd) {
      freeGaps.push({ start: new Date(cursor), end: new Date(windowEnd) });
    }

    for (const gap of freeGaps) {
      const gapDuration = gap.end.getTime() - gap.start.getTime();
      if (gapDuration < durationMs) continue;

      // Primary start at beginning of free gap (plus optional midday/afternoon alternative inside long gaps)
      const offsetsToTry = [0];
      if (gapDuration >= durationMs + 60 * 60 * 1000) {
        offsetsToTry.push(30 * 60 * 1000);
      }
      if (gapDuration >= durationMs + 180 * 60 * 1000) {
        offsetsToTry.push(120 * 60 * 1000);
      }

      for (const offset of offsetsToTry) {
        const slotStart = new Date(gap.start.getTime() + offset);
        const slotEnd = new Date(slotStart.getTime() + durationMs);
        if (slotEnd > gap.end) continue;

        let score = 100 - dayOffset * 14;
        const reasons: string[] = [];

        if (dayOffset === 0) {
          reasons.push('Available today');
        } else if (dayOffset === 1) {
          reasons.push('Available tomorrow');
        } else {
          reasons.push(`Open slot in ${dayOffset} days`);
        }

        const hour = slotStart.getHours();
        if (hour >= 8 && hour < 12 && (params.priority === 'critical' || params.priority === 'high')) {
          score += 14;
          reasons.push('morning peak focus window');
        } else if (hour >= 13 && hour < 17) {
          score += 6;
        }

        if (validDeadline) {
          if (slotEnd <= validDeadline) {
            score += 60;
            const hoursBefore = Math.round((validDeadline.getTime() - slotEnd.getTime()) / (1000 * 60 * 60));
            if (hoursBefore <= 24) {
              reasons.push('completes ahead of upcoming deadline');
            } else {
              reasons.push('fits comfortably before deadline');
            }
          } else {
            score -= 55;
            reasons.push('falls after current deadline');
          }
        } else {
          reasons.push('zero schedule overlap');
        }

        candidates.push({
          start: slotStart.toISOString(),
          end: slotEnd.toISOString(),
          score,
          reason: reasons.join(' · '),
        });
      }
    }
  }

  // Deduplicate identical start times and return top 6 by score
  const seen = new Set<string>();
  return candidates
    .sort((a, b) => b.score - a.score || a.start.localeCompare(b.start))
    .filter((slot) => {
      if (seen.has(slot.start)) return false;
      seen.add(slot.start);
      return true;
    })
    .slice(0, 6);
}

export function buildReschedulePlan(params: {
  tasks: Array<{
    id: number;
    title: string;
    priority: string;
    status: string;
    estimatedMinutes: number;
    deadline: Date | string | null;
    scheduledStart: Date | string | null;
    scheduledEnd: Date | string | null;
  }>;
  workStartHour: number;
  workEndHour: number;
  now?: Date;
}): RescheduleProposal[] {
  const now = params.now ?? new Date();

  const tasksNeedingSchedule = params.tasks
    .filter((t) => {
      if (t.status === 'completed') return false;
      if (!t.scheduledStart || !t.scheduledEnd) return true;
      const end = new Date(t.scheduledEnd);
      return end < now; // Missed / unfinished past scheduled block
    })
    .sort((a, b) => computePriorityScore(b, now) - computePriorityScore(a, now));

  const occupiedBlocks: ScheduleBlock[] = params.tasks
    .filter((t) => {
      if (t.status === 'completed') return false;
      if (!t.scheduledStart || !t.scheduledEnd) return false;
      return new Date(t.scheduledEnd) >= now;
    })
    .map((t) => ({
      id: t.id,
      title: t.title,
      start: new Date(t.scheduledStart!),
      end: new Date(t.scheduledEnd!),
    }));

  const proposals: RescheduleProposal[] = [];

  for (const task of tasksNeedingSchedule) {
    const slots = findAvailableSlots({
      durationMinutes: task.estimatedMinutes,
      existingBlocks: occupiedBlocks,
      workStartHour: params.workStartHour,
      workEndHour: params.workEndHour,
      priority: task.priority,
      deadline: task.deadline,
      searchDays: 10,
      fromDate: now,
    });

    if (slots.length === 0) continue;
    const best = slots[0];
    const newStartDate = new Date(best.start);
    const newEndDate = new Date(best.end);

    occupiedBlocks.push({
      id: task.id,
      title: task.title,
      start: newStartDate,
      end: newEndDate,
    });

    proposals.push({
      taskId: task.id,
      title: task.title,
      priority: (task.priority as TaskPriority) || 'medium',
      previousStart: task.scheduledStart ? new Date(task.scheduledStart).toISOString() : null,
      previousEnd: task.scheduledEnd ? new Date(task.scheduledEnd).toISOString() : null,
      newStart: best.start,
      newEnd: best.end,
      reason: task.scheduledEnd ? `Rescheduled unfinished block · ${best.reason}` : `Auto-scheduled · ${best.reason}`,
    });
  }

  return proposals;
}
