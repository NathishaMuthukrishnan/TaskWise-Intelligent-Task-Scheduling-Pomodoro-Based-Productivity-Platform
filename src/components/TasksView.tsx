import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import {
  PRIORITY_LABEL,
  PRIORITY_TEXT_CLASS,
  STATUS_LABEL,
  STATUS_TEXT_CLASS,
  formatShortDateTime,
  formatTimeRange,
} from '../lib/format.ts';
import type { RescheduleProposal, TaskItem, TaskPriority, TaskStatus } from '../types.ts';

interface TasksViewProps {
  tasks: TaskItem[];
  onNewTask: () => void;
  onEditTask: (task: TaskItem) => void;
  onToggleComplete: (task: TaskItem) => void;
  onDeleteTask: (task: TaskItem) => void;
  onFocusTask: (task: TaskItem) => void;
  onTasksRescheduled: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
  showRescheduleModal: boolean;
  setShowRescheduleModal: (open: boolean) => void;
}

export function TasksView({
  tasks,
  onNewTask,
  onEditTask,
  onToggleComplete,
  onDeleteTask,
  onFocusTask,
  onTasksRescheduled,
  onNotify,
  showRescheduleModal,
  setShowRescheduleModal,
}: TasksViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [sortBy, setSortBy] = useState<'smart' | 'deadline' | 'scheduled'>('smart');

  const [loadingPlan, setLoadingPlan] = useState(false);
  const [applyingPlan, setApplyingPlan] = useState(false);
  const [proposals, setProposals] = useState<RescheduleProposal[] | null>(null);

  const categories = useMemo(() => {
    const set = new Set(tasks.map((t) => t.category).filter(Boolean));
    return ['all', ...Array.from(set)];
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (q && !t.title.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'completed' && b.status !== 'completed') return 1;
        if (a.status !== 'completed' && b.status === 'completed') return -1;

        if (sortBy === 'deadline') {
          if (!a.deadline && !b.deadline) return b.priorityScore - a.priorityScore;
          if (!a.deadline) return 1;
          if (!b.deadline) return -1;
          return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
        }
        if (sortBy === 'scheduled') {
          if (!a.scheduledStart && !b.scheduledStart) return b.priorityScore - a.priorityScore;
          if (!a.scheduledStart) return 1;
          if (!b.scheduledStart) return -1;
          return new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime();
        }
        return b.priorityScore - a.priorityScore;
      });
  }, [tasks, search, statusFilter, categoryFilter, priorityFilter, sortBy]);

  const fetchedForOpenRef = useRef(false);

  const loadReschedulePreview = useCallback(async () => {
    setLoadingPlan(true);
    try {
      const res = await api.rescheduleTasks(false);
      setProposals(res.proposals);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to build reschedule plan.', 'error');
      setShowRescheduleModal(false);
    } finally {
      setLoadingPlan(false);
    }
  }, [onNotify, setShowRescheduleModal]);

  useEffect(() => {
    if (showRescheduleModal && !fetchedForOpenRef.current) {
      fetchedForOpenRef.current = true;
      void loadReschedulePreview();
    } else if (!showRescheduleModal) {
      fetchedForOpenRef.current = false;
    }
  }, [showRescheduleModal, loadReschedulePreview]);

  const openReschedulePreview = () => {
    setShowRescheduleModal(true);
  };

  const applyReschedulePlan = async () => {
    setApplyingPlan(true);
    try {
      const res = await api.rescheduleTasks(true);
      await onTasksRescheduled();
      onNotify(
        `Scheduled ${res.proposals.length} task${res.proposals.length === 1 ? '' : 's'} into open time slots.`,
        'success',
      );
      setShowRescheduleModal(false);
      setProposals(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to apply schedule.', 'error');
    } finally {
      setApplyingPlan(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Tasks & Smart Schedule
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Automatically prioritized by urgency, deadlines, and available work hours
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={openReschedulePreview}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Auto-Schedule Unfinished</span>
          </button>
          <button
            type="button"
            onClick={onNewTask}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Task</span>
          </button>
        </div>
      </div>

      {/* Filter & Sort Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'pending', 'in_progress', 'completed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'all' ? 'All' : STATUS_LABEL[st]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-indigo-600"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'all' ? 'All Categories' : cat}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority)}
            aria-label="Filter by priority"
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-indigo-600"
          >
            <option value="all">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'smart' | 'deadline' | 'scheduled')}
            aria-label="Sort tasks"
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-indigo-600"
          >
            <option value="smart">Sort: Smart Priority</option>
            <option value="deadline">Sort: Earliest Deadline</option>
            <option value="scheduled">Sort: Scheduled Time</option>
          </select>
        </div>
      </div>

      {/* Tasks Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredTasks.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">
              {tasks.length === 0 ? 'No tasks created yet' : 'No tasks match your current filters'}
            </p>
            <p className="text-xs text-slate-500">
              {tasks.length === 0
                ? 'Create your first task to start scheduling and tracking focus sessions.'
                : 'Try clearing your search or status filter.'}
            </p>
            {tasks.length === 0 && (
              <button
                type="button"
                onClick={onNewTask}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create First Task</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 pl-5 pr-3 w-10">Done</th>
                  <th className="py-3 px-3">Task</th>
                  <th className="py-3 px-3">Priority · Status</th>
                  <th className="py-3 px-3">Scheduled Block</th>
                  <th className="py-3 px-3">Deadline</th>
                  <th className="py-3 px-3 text-right">Est.</th>
                  <th className="py-3 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredTasks.map((task) => {
                  const isDone = task.status === 'completed';
                  const isOverdue = !isDone && task.deadline && new Date(task.deadline) < new Date();
                  return (
                    <tr key={task.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pl-5 pr-3">
                        <button
                          type="button"
                          onClick={() => onToggleComplete(task)}
                          aria-label={`Toggle completion for ${task.title}`}
                          className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                            isDone
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'border-slate-300 hover:border-indigo-600'
                          }`}
                        >
                          {isDone && <Check className="w-3.5 h-3.5" />}
                        </button>
                      </td>
                      <td className="py-3 px-3 max-w-xs">
                        <div className={`font-medium ${isDone ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                          {task.title}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          {task.category}
                          {task.description ? ` · ${task.description}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="text-xs flex items-center gap-1.5">
                          <span className={PRIORITY_TEXT_CLASS[task.priority]}>
                            {PRIORITY_LABEL[task.priority]}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className={STATUS_TEXT_CLASS[task.status]}>
                            {STATUS_LABEL[task.status]}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-xs font-mono-tabular text-slate-700">
                        {formatTimeRange(task.scheduledStart, task.scheduledEnd)}
                      </td>
                      <td
                        className={`py-3 px-3 whitespace-nowrap text-xs font-mono-tabular ${
                          isOverdue ? 'text-red-700 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {formatShortDateTime(task.deadline)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-right text-xs font-mono-tabular text-slate-600">
                        {task.estimatedMinutes}m
                      </td>
                      <td className="py-3 pl-3 pr-5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          {!isDone && (
                            <button
                              type="button"
                              onClick={() => onFocusTask(task)}
                              title="Start Pomodoro"
                              className="p-1.5 text-indigo-700 hover:bg-indigo-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEditTask(task)}
                            title="Edit task"
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteTask(task)}
                            title="Delete task"
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Auto-Reschedule Preview Modal */}
      {showRescheduleModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Smart Schedule Plan
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Places unscheduled &amp; missed unfinished tasks into conflict-free slots
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRescheduleModal(false)}
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {loadingPlan ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  Analyzing priorities, deadlines, and open time slots...
                </div>
              ) : !proposals || proposals.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-900">All active tasks are already scheduled</p>
                  <p className="text-xs text-slate-500">
                    There are no unscheduled or past unfinished tasks waiting for a time slot.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {proposals.map((p) => (
                    <li key={p.taskId} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-sm font-semibold text-slate-900">{p.title}</span>
                        <span className={`text-xs ${PRIORITY_TEXT_CLASS[p.priority]}`}>
                          {PRIORITY_LABEL[p.priority]}
                        </span>
                      </div>
                      <div className="text-xs font-mono-tabular text-indigo-700 mt-1">
                        New slot: {formatTimeRange(p.newStart, p.newEnd)}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">{p.reason}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowRescheduleModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Close
              </button>
              {proposals && proposals.length > 0 && (
                <button
                  type="button"
                  onClick={applyReschedulePlan}
                  disabled={applyingPlan}
                  className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {applyingPlan ? 'Applying...' : `Apply ${proposals.length} Time Slot${proposals.length === 1 ? '' : 's'}`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
