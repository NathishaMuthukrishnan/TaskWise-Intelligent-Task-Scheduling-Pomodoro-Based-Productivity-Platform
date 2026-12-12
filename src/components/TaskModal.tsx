import { useEffect, useState } from 'react';
import { CalendarClock, Sparkles, X } from 'lucide-react';
import { ApiError, api } from '../lib/api.ts';
import { fromLocalDateTimeInput, formatTimeRange, toLocalDateTimeInput } from '../lib/format.ts';
import type { SuggestedSlot, TaskItem, TaskPriority, TaskStatus } from '../types.ts';

const CATEGORIES = ['Study', 'Deep Work', 'Assignments', 'Meetings', 'Personal', 'Health'];
const DURATIONS = [15, 25, 45, 50, 60, 90, 120];
const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES_LIST = Array.from({ length: 60 }, (_, i) => i);

function getTodayDateString(): string {
  const d = new Date();
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${da}`;
}

function parseLocalDateTime(value: string): {
  date: string;
  hour12: number;
  minute: number;
  period: 'AM' | 'PM';
} {
  if (!value || !value.includes('T')) {
    return { date: '', hour12: 9, minute: 0, period: 'AM' };
  }
  const [date, timePart] = value.split('T');
  const [hStr = '9', mStr = '0'] = timePart.split(':');
  const hour24 = Math.min(23, Math.max(0, Number(hStr) || 0));
  const minute = Math.min(59, Math.max(0, Number(mStr) || 0));
  const period: 'AM' | 'PM' = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return { date, hour12, minute, period };
}

function buildLocalDateTime(
  date: string,
  hour12: number,
  minute: number,
  period: 'AM' | 'PM',
): string {
  if (!date) return '';
  let hour24 = hour12 % 12;
  if (period === 'PM') hour24 += 12;
  return `${date}T${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

interface DateTime12hInputProps {
  id: string;
  value: string;
  onChange: (next: string) => void;
  defaultHour12?: number;
  defaultMinute?: number;
  defaultPeriod?: 'AM' | 'PM';
}

function DateTime12hInput({
  id,
  value,
  onChange,
  defaultHour12 = 9,
  defaultMinute = 0,
  defaultPeriod = 'AM',
}: DateTime12hInputProps) {
  const parsed = parseLocalDateTime(value);
  const hasDate = Boolean(parsed.date);
  const displayHour = hasDate ? parsed.hour12 : defaultHour12;
  const displayMinute = hasDate ? parsed.minute : defaultMinute;
  const displayPeriod = hasDate ? parsed.period : defaultPeriod;

  const handleDateChange = (nextDate: string) => {
    if (!nextDate) {
      onChange('');
      return;
    }
    onChange(buildLocalDateTime(nextDate, displayHour, displayMinute, displayPeriod));
  };

  const handleTimeChange = (
    nextHour12: number,
    nextMinute: number,
    nextPeriod: 'AM' | 'PM',
  ) => {
    const targetDate = parsed.date || getTodayDateString();
    onChange(buildLocalDateTime(targetDate, nextHour12, nextMinute, nextPeriod));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <input
          id={id}
          type="date"
          value={parsed.date}
          onChange={(e) => handleDateChange(e.target.value)}
          className="flex-1 min-w-0 px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
        />
        {hasDate && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label="Clear date and time"
            className="px-2 py-2 text-xs text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <select
          aria-label="Hour"
          value={displayHour}
          onChange={(e) => handleTimeChange(Number(e.target.value), displayMinute, displayPeriod)}
          className="flex-1 px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
        >
          {HOURS_12.map((h) => (
            <option key={h} value={h}>
              {String(h).padStart(2, '0')}
            </option>
          ))}
        </select>

        <span className="text-sm font-mono-tabular text-slate-400" aria-hidden="true">
          :
        </span>

        <select
          aria-label="Minute"
          value={displayMinute}
          onChange={(e) => handleTimeChange(displayHour, Number(e.target.value), displayPeriod)}
          className="flex-1 px-2.5 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
        >
          {MINUTES_LIST.map((m) => (
            <option key={m} value={m}>
              {String(m).padStart(2, '0')}
            </option>
          ))}
        </select>

        <div className="flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200 shrink-0">
          {(['AM', 'PM'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => handleTimeChange(displayHour, displayMinute, p)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                displayPeriod === p
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

interface TaskModalProps {
  open: boolean;
  editingTask: TaskItem | null;
  initialScheduledStart?: string | null;
  onClose: () => void;
  onSaved: (task: TaskItem, isNew: boolean) => void;
}

export function TaskModal({
  open,
  editingTask,
  initialScheduledStart,
  onClose,
  onSaved,
}: TaskModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Study');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [status, setStatus] = useState<TaskStatus>('pending');
  const [estimatedMinutes, setEstimatedMinutes] = useState(50);
  const [deadlineLocal, setDeadlineLocal] = useState('');
  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState('');

  const [suggesting, setSuggesting] = useState(false);
  const [suggestedSlots, setSuggestedSlots] = useState<SuggestedSlot[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSuggestedSlots([]);

    if (editingTask) {
      setTitle(editingTask.title);
      setDescription(editingTask.description);
      setCategory(editingTask.category || 'Study');
      setPriority(editingTask.priority);
      setStatus(editingTask.status);
      setEstimatedMinutes(editingTask.estimatedMinutes);
      setDeadlineLocal(toLocalDateTimeInput(editingTask.deadline));
      setStartLocal(toLocalDateTimeInput(editingTask.scheduledStart));
      setEndLocal(toLocalDateTimeInput(editingTask.scheduledEnd));
    } else {
      setTitle('');
      setDescription('');
      setCategory('Study');
      setPriority('medium');
      setStatus('pending');
      setEstimatedMinutes(50);
      setDeadlineLocal('');

      if (initialScheduledStart) {
        const start = new Date(initialScheduledStart);
        const end = new Date(start.getTime() + 50 * 60 * 1000);
        setStartLocal(toLocalDateTimeInput(start.toISOString()));
        setEndLocal(toLocalDateTimeInput(end.toISOString()));
      } else {
        setStartLocal('');
        setEndLocal('');
      }
    }
  }, [open, editingTask, initialScheduledStart]);

  if (!open) return null;

  const handleStartChange = (val: string) => {
    setStartLocal(val);
    if (val) {
      const start = new Date(val);
      if (!Number.isNaN(start.getTime())) {
        const end = new Date(start.getTime() + estimatedMinutes * 60 * 1000);
        setEndLocal(toLocalDateTimeInput(end.toISOString()));
      }
    } else {
      setEndLocal('');
    }
  };

  const handleSuggestSlots = async () => {
    setSuggesting(true);
    setError(null);
    try {
      const res = await api.suggestSlots({
        durationMinutes: estimatedMinutes,
        priority,
        deadline: fromLocalDateTimeInput(deadlineLocal),
        excludeTaskId: editingTask?.id,
      });
      setSuggestedSlots(res.slots);
      if (res.slots.length === 0) {
        setError('No open slots found in the next 7 days within your work hours.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to suggest slots.');
    } finally {
      setSuggesting(false);
    }
  };

  const applySlot = (slot: SuggestedSlot) => {
    setStartLocal(toLocalDateTimeInput(slot.start));
    setEndLocal(toLocalDateTimeInput(slot.end));
    setError(null);
  };

  const clearSchedule = () => {
    setStartLocal('');
    setEndLocal('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a task title.');
      return;
    }

    const scheduledStart = fromLocalDateTimeInput(startLocal);
    const scheduledEnd = fromLocalDateTimeInput(endLocal);

    if ((scheduledStart && !scheduledEnd) || (!scheduledStart && scheduledEnd)) {
      setError('Please specify both a start time and an end time, or clear the schedule.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        category,
        priority,
        status,
        estimatedMinutes,
        deadline: fromLocalDateTimeInput(deadlineLocal),
        scheduledStart,
        scheduledEnd,
      };

      if (editingTask) {
        const { task } = await api.updateTask(editingTask.id, payload);
        onSaved(task, false);
      } else {
        const { task } = await api.createTask(payload);
        onSaved(task, true);
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(err.message);
        const slots = err.data?.suggestedSlots;
        if (Array.isArray(slots)) {
          setSuggestedSlots(slots as SuggestedSlot[]);
        }
      } else {
        setError(err instanceof Error ? err.message : 'Failed to save task.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="task-modal-title" className="font-display text-lg font-semibold text-slate-900">
            {editingTask ? 'Edit Task' : 'Create Task'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div role="alert" className="p-3 rounded-lg border border-red-200 bg-red-50 text-sm text-red-800">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="task-title" className="block text-xs font-medium text-slate-700 mb-1.5">
              Task Title
            </label>
            <input
              id="task-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Complete Algorithms Problem Set 4"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
              required
            />
          </div>

          <div>
            <label htmlFor="task-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
              Notes (Optional)
            </label>
            <textarea
              id="task-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Key deliverables, chapters, or context..."
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="task-category" className="block text-xs font-medium text-slate-700 mb-1.5">
                Category
              </label>
              <select
                id="task-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="task-priority" className="block text-xs font-medium text-slate-700 mb-1.5">
                Priority
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>

            <div>
              <label htmlFor="task-status" className="block text-xs font-medium text-slate-700 mb-1.5">
                Status
              </label>
              <select
                id="task-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="task-duration" className="block text-xs font-medium text-slate-700 mb-1.5">
                Estimated Duration (Minutes)
              </label>
              <div className="flex items-center gap-2">
                <select
                  id="task-duration"
                  value={DURATIONS.includes(estimatedMinutes) ? estimatedMinutes : 'custom'}
                  onChange={(e) => {
                    if (e.target.value !== 'custom') {
                      const next = Number(e.target.value);
                      setEstimatedMinutes(next);
                      if (startLocal) {
                        const s = new Date(startLocal);
                        if (!Number.isNaN(s.getTime())) {
                          setEndLocal(toLocalDateTimeInput(new Date(s.getTime() + next * 60000).toISOString()));
                        }
                      }
                    }
                  }}
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
                >
                  {DURATIONS.map((m) => (
                    <option key={m} value={m}>
                      {m} min
                    </option>
                  ))}
                  {!DURATIONS.includes(estimatedMinutes) && <option value="custom">Custom ({estimatedMinutes}m)</option>}
                </select>
                <input
                  type="number"
                  min={5}
                  max={480}
                  step={5}
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(Math.max(5, Math.min(480, Number(e.target.value) || 25)))}
                  aria-label="Custom duration in minutes"
                  className="w-20 px-2.5 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="task-deadline" className="block text-xs font-medium text-slate-700 mb-1.5">
                Deadline (Optional)
              </label>
              <DateTime12hInput
                id="task-deadline"
                value={deadlineLocal}
                onChange={setDeadlineLocal}
                defaultHour12={5}
                defaultMinute={0}
                defaultPeriod="PM"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <CalendarClock className="w-4 h-4 text-indigo-600" />
                <span>Schedule Time Block</span>
              </div>
              <div className="flex items-center gap-2">
                {(startLocal || endLocal) && (
                  <button
                    type="button"
                    onClick={clearSchedule}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    Clear Slot
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSuggestSlots}
                  disabled={suggesting}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-md transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{suggesting ? 'Finding open slots...' : 'Suggest Best Slots'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="task-start" className="block text-xs text-slate-600 mb-1">
                  Start Time
                </label>
                <DateTime12hInput
                  id="task-start"
                  value={startLocal}
                  onChange={handleStartChange}
                  defaultHour12={9}
                  defaultMinute={0}
                  defaultPeriod="AM"
                />
              </div>
              <div>
                <label htmlFor="task-end" className="block text-xs text-slate-600 mb-1">
                  End Time
                </label>
                <DateTime12hInput
                  id="task-end"
                  value={endLocal}
                  onChange={setEndLocal}
                  defaultHour12={9}
                  defaultMinute={50}
                  defaultPeriod="AM"
                />
              </div>
            </div>

            {suggestedSlots.length > 0 && (
              <div className="pt-2 space-y-2">
                <p className="text-xs font-medium text-slate-700">
                  Conflict-free slots matched to your work hours:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {suggestedSlots.map((slot) => (
                    <button
                      key={slot.start}
                      type="button"
                      onClick={() => applySlot(slot)}
                      className="text-left p-2.5 rounded-lg border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-slate-900 font-mono-tabular">
                        {formatTimeRange(slot.start, slot.end)}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">{slot.reason}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              {saving ? 'Saving...' : editingTask ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
