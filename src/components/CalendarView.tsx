import { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
} from 'lucide-react';
import {
  PRIORITY_LABEL,
  PRIORITY_TEXT_CLASS,
  isSameLocalDay,
  localDateKey,
} from '../lib/format.ts';
import type { TaskItem, UserProfile } from '../types.ts';

type CalendarMode = 'day' | 'week' | 'month';

interface CalendarViewProps {
  user: UserProfile;
  tasks: TaskItem[];
  onEditTask: (task: TaskItem) => void;
  onToggleComplete: (task: TaskItem) => void;
  onCreateAtSlot: (isoStart: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function CalendarView({
  user,
  tasks,
  onEditTask,
  onToggleComplete,
  onCreateAtSlot,
}: CalendarViewProps) {
  const [mode, setMode] = useState<CalendarMode>('week');
  const [cursorDate, setCursorDate] = useState<Date>(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });

  const shiftDate = (delta: number) => {
    const next = new Date(cursorDate);
    if (mode === 'day') next.setDate(next.getDate() + delta);
    else if (mode === 'week') next.setDate(next.getDate() + delta * 7);
    else next.setMonth(next.getMonth() + delta);
    setCursorDate(next);
  };

  const goToday = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    setCursorDate(d);
  };

  const headerLabel = useMemo(() => {
    if (mode === 'day') {
      return cursorDate.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
    }
    if (mode === 'week') {
      const start = new Date(cursorDate);
      start.setDate(cursorDate.getDate() - cursorDate.getDay());
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      const sFmt = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const eFmt = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      return `${sFmt} – ${eFmt}`;
    }
    return cursorDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, [cursorDate, mode]);

  const hoursList = useMemo(() => {
    const startH = Math.max(5, Math.min(user.workStartHour, 8));
    const endH = Math.min(23, Math.max(user.workEndHour, 21));
    const hrs: number[] = [];
    for (let h = startH; h <= endH; h++) hrs.push(h);
    return hrs;
  }, [user.workStartHour, user.workEndHour]);

  const tasksByScheduleDay = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const task of tasks) {
      if (!task.scheduledStart) continue;
      const key = localDateKey(new Date(task.scheduledStart));
      const arr = map.get(key) ?? [];
      arr.push(task);
      map.set(key, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => new Date(a.scheduledStart!).getTime() - new Date(b.scheduledStart!).getTime());
    }
    return map;
  }, [tasks]);

  const deadlinesByDay = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const task of tasks) {
      if (!task.deadline) continue;
      const key = localDateKey(new Date(task.deadline));
      const arr = map.get(key) ?? [];
      arr.push(task);
      map.set(key, arr);
    }
    return map;
  }, [tasks]);

  const weekDays = useMemo(() => {
    const start = new Date(cursorDate);
    start.setDate(cursorDate.getDate() - cursorDate.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursorDate]);

  const monthCells = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const gridStart = new Date(year, month, 1 - startOffset);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      return d;
    });
  }, [cursorDate]);

  const today = new Date();

  const createAtDayHour = (day: Date, hour: number) => {
    const slot = new Date(day);
    slot.setHours(hour, 0, 0, 0);
    onCreateAtSlot(slot.toISOString());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Calendar &amp; Planner
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Visualize scheduled time blocks, deadlines, and task completion across horizons
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['day', 'week', 'month'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  mode === m ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-1">
            <button
              type="button"
              onClick={() => shiftDate(-1)}
              aria-label="Previous period"
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => shiftDate(1)}
              aria-label="Next period"
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">{headerLabel}</h2>
          <span className="text-xs text-slate-500">Click any time slot or day to schedule a task</span>
        </div>

        {/* DAY VIEW */}
        {mode === 'day' && (() => {
          const dayKey = localDateKey(cursorDate);
          const dayTasks = tasksByScheduleDay.get(dayKey) ?? [];
          const dayDeadlines = deadlinesByDay.get(dayKey) ?? [];

          return (
            <div className="divide-y divide-slate-100">
              {dayDeadlines.length > 0 && (
                <div className="px-5 py-3 bg-amber-50/60 flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-semibold text-amber-900">Deadlines today:</span>
                  {dayDeadlines.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onEditTask(t)}
                      className="text-amber-800 hover:underline font-medium cursor-pointer"
                    >
                      {t.title} ({new Date(t.deadline!).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })})
                    </button>
                  ))}
                </div>
              )}

              {hoursList.map((hour) => {
                const hourTasks = dayTasks.filter((t) => {
                  const h = new Date(t.scheduledStart!).getHours();
                  return h === hour;
                });

                return (
                  <div key={hour} className="flex min-h-[64px] group">
                    <div className="w-20 shrink-0 px-4 py-3 text-xs font-mono-tabular text-slate-500 border-r border-slate-100 text-right">
                      {String(hour).padStart(2, '0')}:00
                    </div>
                    <div className="flex-1 p-2 flex flex-col gap-2 relative">
                      {hourTasks.length === 0 ? (
                        <button
                          type="button"
                          onClick={() => createAtDayHour(cursorDate, hour)}
                          className="w-full h-full min-h-[44px] text-left px-3 rounded-lg border border-transparent hover:border-dashed hover:border-indigo-300 hover:bg-indigo-50/30 text-xs text-transparent hover:text-indigo-700 transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Schedule at {String(hour).padStart(2, '0')}:00</span>
                        </button>
                      ) : (
                        hourTasks.map((task) => {
                          const done = task.status === 'completed';
                          return (
                            <div
                              key={task.id}
                              className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border ${
                                done
                                  ? 'bg-emerald-50/60 border-emerald-200'
                                  : 'bg-indigo-50/60 border-indigo-200'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => onToggleComplete(task)}
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                                    done
                                      ? 'bg-emerald-600 border-emerald-600 text-white'
                                      : 'bg-white border-indigo-400'
                                  }`}
                                >
                                  {done && <Check className="w-3 h-3" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onEditTask(task)}
                                  className={`text-sm font-medium text-left truncate cursor-pointer ${
                                    done ? 'line-through text-slate-500' : 'text-slate-900 hover:text-indigo-700'
                                  }`}
                                >
                                  {task.title}
                                </button>
                              </div>
                              <div className="text-xs font-mono-tabular text-slate-600 shrink-0">
                                {new Date(task.scheduledStart!).toLocaleTimeString('en-US', {
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}{' '}
                                –{' '}
                                {new Date(task.scheduledEnd!).toLocaleTimeString('en-US', {
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}

        {/* WEEK VIEW */}
        {mode === 'week' && (
          <div className="grid grid-cols-1 md:grid-cols-7 divide-y md:divide-y-0 md:divide-x divide-slate-200">
            {weekDays.map((day) => {
              const key = localDateKey(day);
              const isToday = isSameLocalDay(day, today);
              const scheduled = tasksByScheduleDay.get(key) ?? [];
              const deadlines = deadlinesByDay.get(key) ?? [];

              return (
                <div key={key} className="min-h-[340px] flex flex-col">
                  <div
                    className={`px-3 py-2.5 border-b border-slate-200 flex items-center justify-between ${
                      isToday ? 'bg-indigo-50/70' : 'bg-slate-50/60'
                    }`}
                  >
                    <div>
                      <div className="text-[11px] font-medium text-slate-500">
                        {WEEKDAYS[day.getDay()]}
                      </div>
                      <div
                        className={`text-sm font-bold font-mono-tabular ${
                          isToday ? 'text-indigo-700' : 'text-slate-900'
                        }`}
                      >
                        {day.getDate()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => createAtDayHour(day, Math.max(user.workStartHour, 9))}
                      aria-label={`Add task on ${day.toDateString()}`}
                      className="p-1 text-slate-400 hover:text-indigo-700 hover:bg-white rounded cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="p-2.5 space-y-2 flex-1">
                    {deadlines.map((t) => (
                      <button
                        key={`dl-${t.id}`}
                        type="button"
                        onClick={() => onEditTask(t)}
                        className="w-full text-left px-2 py-1.5 rounded-md border border-amber-200 bg-amber-50/70 text-[11px] text-amber-900 hover:bg-amber-100/70 transition-colors cursor-pointer"
                      >
                        <div className="font-semibold truncate">Due: {t.title}</div>
                      </button>
                    ))}

                    {scheduled.map((t) => {
                      const done = t.status === 'completed';
                      return (
                        <div
                          key={t.id}
                          className={`p-2 rounded-lg border text-xs transition-colors ${
                            done
                              ? 'border-emerald-200 bg-emerald-50/60'
                              : 'border-slate-200 bg-white hover:border-indigo-300'
                          }`}
                        >
                          <div className="flex items-start gap-1.5">
                            <button
                              type="button"
                              onClick={() => onToggleComplete(t)}
                              className={`mt-0.5 w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                                done
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'border-slate-300'
                              }`}
                            >
                              {done && <Check className="w-2.5 h-2.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditTask(t)}
                              className={`font-medium text-left leading-snug cursor-pointer ${
                                done ? 'line-through text-slate-500' : 'text-slate-900 hover:text-indigo-700'
                              }`}
                            >
                              {t.title}
                            </button>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 font-mono-tabular">
                            <span>
                              <Clock className="w-2.5 h-2.5 inline mr-1 -mt-0.5" />
                              {new Date(t.scheduledStart!).toLocaleTimeString('en-US', {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                            </span>
                            <span className={PRIORITY_TEXT_CLASS[t.priority]}>
                              {PRIORITY_LABEL[t.priority]}
                            </span>
                          </div>
                        </div>
                      );
                    })}

                    {scheduled.length === 0 && deadlines.length === 0 && (
                      <div className="pt-8 text-center text-[11px] text-slate-400">No blocks</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* MONTH VIEW */}
        {mode === 'month' && (
          <div>
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/60">
              {WEEKDAYS.map((wd) => (
                <div key={wd} className="px-3 py-2 text-[11px] font-semibold text-slate-500">
                  {wd}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
              {monthCells.map((cellDate) => {
                const key = localDateKey(cellDate);
                const inMonth = cellDate.getMonth() === cursorDate.getMonth();
                const isToday = isSameLocalDay(cellDate, today);
                const scheduled = tasksByScheduleDay.get(key) ?? [];
                const deadlines = deadlinesByDay.get(key) ?? [];

                return (
                  <div
                    key={key}
                    className={`min-h-[112px] p-2 flex flex-col gap-1 ${
                      inMonth ? 'bg-white' : 'bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setCursorDate(cellDate);
                          setMode('day');
                        }}
                        className={`w-6 h-6 text-xs font-mono-tabular rounded-md flex items-center justify-center cursor-pointer ${
                          isToday
                            ? 'bg-indigo-600 text-white font-semibold'
                            : inMonth
                              ? 'text-slate-900 hover:bg-slate-100'
                              : 'text-slate-400'
                        }`}
                      >
                        {cellDate.getDate()}
                      </button>
                      <button
                        type="button"
                        onClick={() => createAtDayHour(cellDate, Math.max(user.workStartHour, 9))}
                        aria-label={`Schedule task on ${cellDate.toDateString()}`}
                        className="p-0.5 text-slate-300 hover:text-indigo-700 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="space-y-1">
                      {scheduled.slice(0, 2).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onEditTask(t)}
                          className={`w-full text-left px-1.5 py-0.5 rounded text-[11px] truncate cursor-pointer ${
                            t.status === 'completed'
                              ? 'bg-emerald-50 text-emerald-800 line-through'
                              : 'bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                          }`}
                        >
                          {t.title}
                        </button>
                      ))}
                      {deadlines
                        .filter((d) => !scheduled.some((s) => s.id === d.id))
                        .slice(0, 1)
                        .map((d) => (
                          <button
                            key={`m-dl-${d.id}`}
                            type="button"
                            onClick={() => onEditTask(d)}
                            className="w-full text-left px-1.5 py-0.5 rounded text-[11px] truncate bg-amber-50 text-amber-800 cursor-pointer"
                          >
                            Due: {d.title}
                          </button>
                        ))}
                      {scheduled.length + deadlines.length > 3 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCursorDate(cellDate);
                            setMode('day');
                          }}
                          className="text-[10px] text-slate-500 hover:text-indigo-700 pl-1 cursor-pointer"
                        >
                          +{scheduled.length + deadlines.length - 3} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
