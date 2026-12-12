import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatDurationMinutes, formatFocusHours, formatShortDateTime } from '../lib/format.ts';
import type { AnalyticsData, FocusSessionItem } from '../types.ts';

interface AnalyticsViewProps {
  analytics: AnalyticsData | null;
  sessions: FocusSessionItem[];
  days: number;
  loading: boolean;
  onChangeDays: (days: number) => void;
}

export function AnalyticsView({
  analytics,
  sessions,
  days,
  loading,
  onChangeDays,
}: AnalyticsViewProps) {
  const summary = analytics?.summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Productivity Analytics
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Computed directly from your completed tasks and focus sessions in PostgreSQL
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onChangeDays(d)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                days === d ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Last {d} Days
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total Focus Time ({days}d)</div>
          <div className="mt-2 text-2xl font-bold font-mono-tabular text-slate-900">
            {formatFocusHours(summary?.totalFocusMinutes ?? 0)}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono-tabular">
            {summary?.totalSessions ?? 0} focus sessions
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Task Completion Rate</div>
          <div className="mt-2 text-2xl font-bold font-mono-tabular text-slate-900">
            {summary?.completionRate ?? 0}%
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono-tabular">
            {summary?.totalCompletedTasks ?? 0} completed · {summary?.totalPendingTasks ?? 0} active
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Focus Today</div>
          <div className="mt-2 text-2xl font-bold font-mono-tabular text-slate-900">
            {formatDurationMinutes(summary?.todayFocusMinutes ?? 0)}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono-tabular">
            Daily goal: {formatDurationMinutes(summary?.dailyGoalMinutes ?? 150)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Active Streak</div>
          <div className="mt-2 text-2xl font-bold font-mono-tabular text-slate-900">
            {summary?.streakDays ?? 0} {summary?.streakDays === 1 ? 'day' : 'days'}
          </div>
          <div className="text-xs text-slate-500 mt-1">Consecutive days with output</div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Daily Focus Minutes &amp; Completed Tasks
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Bars show logged Pomodoro minutes against your {summary?.dailyGoalMinutes ?? 150}m goal line
            </p>
          </div>

          <div className="h-72 w-full">
            {loading || !analytics ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Loading analytics...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={analytics.dailySeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <ReferenceLine
                    yAxisId="left"
                    y={summary?.dailyGoalMinutes ?? 150}
                    stroke="#D97706"
                    strokeDasharray="4 4"
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="focusMinutes"
                    name="Focus Minutes"
                    fill="#4F46E5"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={32}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="completedTasks"
                    name="Tasks Completed"
                    stroke="#16A34A"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Tasks by Category
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Completed vs active workload across categories
            </p>
          </div>

          <div className="h-72 w-full">
            {loading || !analytics ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Loading breakdown...
              </div>
            ) : analytics.categoryBreakdown.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Create tasks to visualize category distribution.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.categoryBreakdown}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis
                    dataKey="category"
                    type="category"
                    width={90}
                    tick={{ fontSize: 11, fill: '#334155' }}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="completed" name="Completed" stackId="a" fill="#16A34A" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="active" name="Active" stackId="a" fill="#CBD5E1" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Focus Session History Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Focus Session History
          </h2>
          <span className="text-xs font-mono-tabular text-slate-500">
            {sessions.length} recorded sessions
          </span>
        </div>

        {sessions.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No Pomodoro focus sessions logged yet. Start a session in the Pomodoro Studio to build your history.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 pl-5 pr-3">Completed At</th>
                  <th className="py-3 px-3">Session Type</th>
                  <th className="py-3 px-3">Linked Task</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 pl-3 pr-5 text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pl-5 pr-3 text-xs font-mono-tabular text-slate-600 whitespace-nowrap">
                      {formatShortDateTime(s.completedAt)}
                    </td>
                    <td className="py-3 px-3 text-xs font-medium text-slate-800 capitalize whitespace-nowrap">
                      {s.sessionType.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-3 text-sm text-slate-900">
                      {s.taskTitle || 'General Focus'}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-500">
                      {s.taskCategory || '—'}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right text-xs font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                      {s.durationMinutes}m
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
