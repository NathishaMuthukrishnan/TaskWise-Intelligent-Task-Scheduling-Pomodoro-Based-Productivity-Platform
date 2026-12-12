import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.ts';
import { playChime, sendBrowserNotification } from '../lib/notifications.ts';
import type { PomodoroMode, PomodoroStateData, UserProfile } from '../types.ts';

const STORAGE_KEY_PREFIX = 'taskwise_pomodoro_v1_';

function getModeDurationSeconds(mode: PomodoroMode, user: UserProfile | null): number {
  const focus = (user?.focusMinutes ?? 25) * 60;
  const shortBreak = (user?.shortBreakMinutes ?? 5) * 60;
  const longBreak = (user?.longBreakMinutes ?? 15) * 60;
  if (mode === 'short_break') return shortBreak;
  if (mode === 'long_break') return longBreak;
  return focus;
}

export function usePomodoro(params: {
  user: UserProfile | null;
  onSessionLogged: () => Promise<void> | void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'error') => void;
}) {
  const { user, onSessionLogged, onNotify } = params;

  const [state, setState] = useState<PomodoroStateData>({
    mode: 'focus',
    status: 'idle',
    targetEndAt: null,
    remainingSeconds: 25 * 60,
    completedCycleCount: 0,
    activeTaskId: null,
  });

  const [displaySeconds, setDisplaySeconds] = useState<number>(25 * 60);
  const [hydrated, setHydrated] = useState(false);
  const completingRef = useRef(false);

  const persistState = useCallback(
    async (next: PomodoroStateData) => {
      if (user) {
        try {
          localStorage.setItem(`${STORAGE_KEY_PREFIX}${user.uid}`, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        try {
          await api.savePomodoroState({
            mode: next.mode,
            status: next.status,
            targetEndAt: next.targetEndAt,
            remainingSeconds: next.remainingSeconds,
            completedCycleCount: next.completedCycleCount,
            activeTaskId: next.activeTaskId,
          });
        } catch (err) {
          console.error('Failed to persist Pomodoro state:', err);
        }
      }
    },
    [user],
  );

  const handlePhaseCompletion = useCallback(
    async (completedState: PomodoroStateData, completedAtDate: Date) => {
      if (completingRef.current) return;
      completingRef.current = true;

      try {
        const durationMinutes = Math.max(
          1,
          Math.round(getModeDurationSeconds(completedState.mode, user) / 60),
        );
        const startedAt = new Date(completedAtDate.getTime() - durationMinutes * 60 * 1000);

        await api.createFocusSession({
          taskId: completedState.activeTaskId,
          sessionType: completedState.mode,
          durationMinutes,
          startedAt: startedAt.toISOString(),
          completedAt: completedAtDate.toISOString(),
        });

        let nextCycle = completedState.completedCycleCount;
        let nextMode: PomodoroMode = 'focus';
        let toastMsg = 'Break finished. Ready for your next focus session.';

        if (completedState.mode === 'focus') {
          nextCycle += 1;
          if (nextCycle % 4 === 0) {
            nextMode = 'long_break';
            toastMsg = `4 focus sessions complete! Take a ${user?.longBreakMinutes ?? 15}-minute long break.`;
          } else {
            nextMode = 'short_break';
            toastMsg = `Focus session complete! Take a ${user?.shortBreakMinutes ?? 5}-minute short break.`;
          }
          playChime('focus_done');
          sendBrowserNotification('TaskWise Focus Complete', toastMsg);
        } else {
          playChime('break_done');
          sendBrowserNotification('TaskWise Break Complete', toastMsg);
        }

        const nextSeconds = getModeDurationSeconds(nextMode, user);
        const nextState: PomodoroStateData = {
          ...completedState,
          mode: nextMode,
          status: 'idle',
          targetEndAt: null,
          remainingSeconds: nextSeconds,
          completedCycleCount: nextCycle,
        };

        setState(nextState);
        setDisplaySeconds(nextSeconds);
        await persistState(nextState);
        await onSessionLogged();
        onNotify(toastMsg, 'success');
      } catch (err) {
        console.error('Failed to log completed Pomodoro session:', err);
        onNotify('Session finished, but failed to sync to database.', 'error');
      } finally {
        completingRef.current = false;
      }
    },
    [onNotify, onSessionLogged, persistState, user],
  );

  // Hydrate timer state from PostgreSQL (with localStorage timestamp reconciliation)
  useEffect(() => {
    if (!user) {
      setHydrated(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const { state: serverState } = await api.getPomodoroState();
        if (cancelled) return;

        let chosen = serverState;
        try {
          const cachedRaw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${user.uid}`);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw) as PomodoroStateData;
            if (
              cached.status === 'running' &&
              cached.targetEndAt &&
              serverState.status !== 'running'
            ) {
              // Trust server if server was explicitly updated more recently
              chosen = serverState;
            }
          }
        } catch {
          // Ignore malformed cache
        }

        if (chosen.status === 'running' && chosen.targetEndAt) {
          const targetMs = new Date(chosen.targetEndAt).getTime();
          const remaining = Math.ceil((targetMs - Date.now()) / 1000);
          if (remaining <= 0) {
            // Timer finished while away/refreshing
            await handlePhaseCompletion(chosen, new Date(targetMs));
            setHydrated(true);
            return;
          }
          setState(chosen);
          setDisplaySeconds(remaining);
        } else {
          const fallbackDuration =
            chosen.status === 'idle'
              ? getModeDurationSeconds(chosen.mode, user)
              : chosen.remainingSeconds;
          const synced = { ...chosen, remainingSeconds: fallbackDuration };
          setState(synced);
          setDisplaySeconds(fallbackDuration);
        }
        setHydrated(true);
      } catch (err) {
        console.error('Failed to hydrate Pomodoro state:', err);
        setHydrated(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // High-accuracy timestamp tick loop (never drifts on background tabs or navigation)
  useEffect(() => {
    if (!hydrated) return;
    if (state.status !== 'running' || !state.targetEndAt) {
      setDisplaySeconds(state.remainingSeconds);
      return;
    }

    const tick = () => {
      const targetMs = new Date(state.targetEndAt!).getTime();
      const remaining = Math.ceil((targetMs - Date.now()) / 1000);
      if (remaining <= 0) {
        setDisplaySeconds(0);
        void handlePhaseCompletion(state, new Date());
      } else {
        setDisplaySeconds(remaining);
      }
    };

    tick();
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [hydrated, state, handlePhaseCompletion]);

  const startOrResume = useCallback(() => {
    const secs = state.status === 'paused' ? state.remainingSeconds : getModeDurationSeconds(state.mode, user);
    const targetEndAt = new Date(Date.now() + secs * 1000).toISOString();
    const next: PomodoroStateData = {
      ...state,
      status: 'running',
      targetEndAt,
      remainingSeconds: secs,
    };
    setState(next);
    setDisplaySeconds(secs);
    void persistState(next);
  }, [persistState, state, user]);

  const pause = useCallback(() => {
    if (state.status !== 'running' || !state.targetEndAt) return;
    const remaining = Math.max(
      1,
      Math.ceil((new Date(state.targetEndAt).getTime() - Date.now()) / 1000),
    );
    const next: PomodoroStateData = {
      ...state,
      status: 'paused',
      targetEndAt: null,
      remainingSeconds: remaining,
    };
    setState(next);
    setDisplaySeconds(remaining);
    void persistState(next);
  }, [persistState, state]);

  const reset = useCallback(
    (targetMode?: PomodoroMode) => {
      const modeToUse = targetMode ?? state.mode;
      const secs = getModeDurationSeconds(modeToUse, user);
      const next: PomodoroStateData = {
        ...state,
        mode: modeToUse,
        status: 'idle',
        targetEndAt: null,
        remainingSeconds: secs,
      };
      setState(next);
      setDisplaySeconds(secs);
      void persistState(next);
    },
    [persistState, state, user],
  );

  const switchMode = useCallback(
    (mode: PomodoroMode) => {
      const secs = getModeDurationSeconds(mode, user);
      const next: PomodoroStateData = {
        ...state,
        mode,
        status: 'idle',
        targetEndAt: null,
        remainingSeconds: secs,
      };
      setState(next);
      setDisplaySeconds(secs);
      void persistState(next);
    },
    [persistState, state, user],
  );

  const setActiveTaskId = useCallback(
    (taskId: number | null) => {
      const next: PomodoroStateData = {
        ...state,
        activeTaskId: taskId,
      };
      setState(next);
      void persistState(next);
    },
    [persistState, state],
  );

  const completeEarlyAndLog = useCallback(async () => {
    const totalSecs = getModeDurationSeconds(state.mode, user);
    const elapsedSecs =
      state.status === 'running' && state.targetEndAt
        ? Math.max(60, totalSecs - Math.max(0, Math.ceil((new Date(state.targetEndAt).getTime() - Date.now()) / 1000)))
        : Math.max(60, totalSecs - state.remainingSeconds);

    const loggedMinutes = Math.max(1, Math.round(elapsedSecs / 60));
    const now = new Date();
    const startedAt = new Date(now.getTime() - loggedMinutes * 60 * 1000);

    await api.createFocusSession({
      taskId: state.activeTaskId,
      sessionType: state.mode,
      durationMinutes: loggedMinutes,
      startedAt: startedAt.toISOString(),
      completedAt: now.toISOString(),
    });

    const nextCycle = state.mode === 'focus' ? state.completedCycleCount + 1 : state.completedCycleCount;
    const nextMode: PomodoroMode =
      state.mode === 'focus' ? (nextCycle % 4 === 0 ? 'long_break' : 'short_break') : 'focus';
    const nextSecs = getModeDurationSeconds(nextMode, user);

    const nextState: PomodoroStateData = {
      ...state,
      mode: nextMode,
      status: 'idle',
      targetEndAt: null,
      remainingSeconds: nextSecs,
      completedCycleCount: nextCycle,
    };

    setState(nextState);
    setDisplaySeconds(nextSecs);
    await persistState(nextState);
    await onSessionLogged();
    onNotify(`Logged ${loggedMinutes} min ${state.mode.replace('_', ' ')} session.`, 'success');
  }, [onNotify, onSessionLogged, persistState, state, user]);

  // Keep idle remainingSeconds synced when user updates Pomodoro duration preferences
  const syncDurationFromPreferences = useCallback(
    (updatedUser: UserProfile) => {
      if (state.status !== 'idle') return;
      const secs = getModeDurationSeconds(state.mode, updatedUser);
      setState((prev) => ({ ...prev, remainingSeconds: secs }));
      setDisplaySeconds(secs);
    },
    [state.mode, state.status],
  );

  const totalModeSeconds = getModeDurationSeconds(state.mode, user);
  const progressRatio = totalModeSeconds > 0 ? Math.min(1, Math.max(0, 1 - displaySeconds / totalModeSeconds)) : 0;

  return {
    state,
    displaySeconds,
    totalModeSeconds,
    progressRatio,
    startOrResume,
    pause,
    reset,
    switchMode,
    setActiveTaskId,
    completeEarlyAndLog,
    syncDurationFromPreferences,
  };
}
