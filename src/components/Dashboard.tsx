import React, { useEffect, useState } from 'react';
import {
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Home,
  ListChecks,
  Loader2,
  RefreshCw,
  Trash2,
  Utensils,
} from 'lucide-react';
import {
  DayOfWeek,
  GeneratedFitnessPlan,
  MealItem,
  TrainingEnvironment,
  UserProfile,
  WorkoutProgressLog,
} from '../types/fitness';
import { DAYS_OF_WEEK, GOAL_FIGURES, NUTRITION_BOWL_IMAGE } from '../data/presets';
import { BodySilhouette } from './BodySilhouette';
import { GoogleSignInButton } from './GoogleSignInButton';
import { ConfirmDialog } from './ConfirmDialog';
import {
  createCalendarEvent,
  createTask,
  createTaskList,
  deleteCalendarEvent,
  deleteTask,
  GoogleCalendarEvent,
  GoogleTaskItem,
  GoogleTaskList,
  listTaskLists,
  listTasksInList,
  listUpcomingCalendarEvents,
  updateTaskStatus,
  WorkspaceAuthError,
} from '../services/workspaceApi';

export type DashboardTab = 'workouts' | 'schedule' | 'nutrition' | 'profile';

interface DashboardProps {
  activeTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
  profile: UserProfile;
  plan: GeneratedFitnessPlan;
  progress: WorkoutProgressLog;
  onToggleExercise: (exerciseKey: string) => void;
  onUpdateExerciseWeight: (exerciseKey: string, value: string) => void;
  onToggleDayComplete: (day: DayOfWeek) => void;
  onUpdateMeal: (mealId: string, newMeal: MealItem) => void;
  onRegeneratePlan: () => Promise<void>;
  onSwitchEnvironment: (env: TrainingEnvironment) => Promise<void>;
  onRetryPlan?: () => Promise<void>;
  isRegenerating: boolean;
  pendingEnv?: TrainingEnvironment | null;
  planError?: string | null;
  onClearPlanError?: () => void;
  onEditProfile: () => void;
  accessToken: string | null;
  googleUserEmail?: string | null;
  isGoogleConnecting: boolean;
  onGoogleConnect: () => Promise<void>;
  onAuthExpired: () => void;
}

interface PendingConfirmState {
  title: string;
  description: string;
  items?: string[];
  confirmLabel: string;
  destructive?: boolean;
  action: () => Promise<void>;
}

function getNextDateForDay(dayKey: DayOfWeek, timeStr: string): Date {
  const targetJsDay: Record<DayOfWeek, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const now = new Date();
  const [hoursStr, minutesStr] = timeStr.split(':');
  const hours = Number(hoursStr) || 7;
  const minutes = Number(minutesStr) || 0;

  const result = new Date(now);
  const diff = (targetJsDay[dayKey] - now.getDay() + 7) % 7;
  result.setDate(now.getDate() + diff);
  result.setHours(hours, minutes, 0, 0);
  if (result.getTime() < now.getTime()) {
    result.setDate(result.getDate() + 7);
  }
  return result;
}

export const Dashboard: React.FC<DashboardProps> = ({
  activeTab,
  onTabChange,
  profile,
  plan,
  progress,
  onToggleExercise,
  onUpdateExerciseWeight,
  onToggleDayComplete,
  onUpdateMeal,
  onRegeneratePlan,
  onSwitchEnvironment,
  onRetryPlan,
  isRegenerating,
  pendingEnv = null,
  planError,
  onClearPlanError,
  onEditProfile,
  accessToken,
  googleUserEmail,
  isGoogleConnecting,
  onGoogleConnect,
  onAuthExpired,
}) => {
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(() => {
    const firstActive = plan.weeklySchedule.find((d) => !d.isRestDay);
    return firstActive ? firstActive.day : 'Mon';
  });

  const [swappingMealId, setSwappingMealId] = useState<string | null>(null);
  const [mealError, setMealError] = useState<string | null>(null);
  const [bowlImgFailed, setBowlImgFailed] = useState(false);
  const [goalImgFailed, setGoalImgFailed] = useState(false);

  // Google Workspace state
  const [calendarEvents, setCalendarEvents] = useState<GoogleCalendarEvent[]>([]);
  const [taskLists, setTaskLists] = useState<GoogleTaskList[]>([]);
  const [activeTaskListId, setActiveTaskListId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<GoogleTaskItem[]>([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);

  // Confirmation modal state
  const [confirmState, setConfirmState] = useState<PendingConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const selectedDayPlan =
    plan.weeklySchedule.find((d) => d.day === selectedDay) || plan.weeklySchedule[0];

  const totalTrainingDays = profile.trainingDays.length;
  const completedTrainingDays = profile.trainingDays.filter(
    (day) => progress.completedDays[day]
  ).length;
  const adherencePercent =
    totalTrainingDays > 0
      ? Math.round((completedTrainingDays / totalTrainingDays) * 100)
      : 0;

  const goalFigure = GOAL_FIGURES.find((g) => g.id === profile.goalFigureId);
  const currentEnv: TrainingEnvironment = profile.trainingEnvironment || 'gym';

  useEffect(() => {
    setGoalImgFailed(false);
  }, [profile.goalFigureId]);

  useEffect(() => {
    const current = plan.weeklySchedule.find((d) => d.day === selectedDay);
    if (!current || current.isRestDay) {
      const firstActive = plan.weeklySchedule.find((d) => !d.isRestDay);
      if (firstActive) {
        setSelectedDay(firstActive.day);
      }
    }
  }, [plan, selectedDay]);

  const loadWorkspaceData = async (token: string) => {
    setWorkspaceLoading(true);
    setWorkspaceError(null);
    try {
      const [events, lists] = await Promise.all([
        listUpcomingCalendarEvents(token),
        listTaskLists(token),
      ]);
      setCalendarEvents(events);
      setTaskLists(lists);

      const formForgeList = lists.find((l) => l.title === 'FormForge Workouts') || lists[0];
      if (formForgeList) {
        setActiveTaskListId(formForgeList.id);
        const listTasks = await listTasksInList(token, formForgeList.id);
        setTasks(listTasks);
      }
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        onAuthExpired();
      }
      setWorkspaceError(
        err instanceof Error ? err.message : 'Unable to load Google Workspace data.'
      );
    } finally {
      setWorkspaceLoading(false);
    }
  };

  useEffect(() => {
    if (accessToken) {
      loadWorkspaceData(accessToken);
    } else {
      setCalendarEvents([]);
      setTaskLists([]);
      setActiveTaskListId(null);
      setTasks([]);
    }
  }, [accessToken]);

  const executeConfirmedAction = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    setWorkspaceError(null);
    setWorkspaceNotice(null);
    try {
      await confirmState.action();
      setConfirmState(null);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        onAuthExpired();
      }
      setWorkspaceError(
        err instanceof Error ? err.message : 'Workspace operation failed.'
      );
      setConfirmState(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleRequestSyncCalendar = () => {
    if (!accessToken) return;
    const activeSessions = plan.weeklySchedule.filter((d) => !d.isRestDay);
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const previewItems = activeSessions.map((session) => {
      const start = getNextDateForDay(session.day, profile.preferredTime);
      return `${session.day} ${start.toLocaleDateString()} at ${profile.preferredTime} — ${session.focus} (${session.durationMinutes}m)`;
    });

    setConfirmState({
      title: 'Sync Weekly Workouts to Google Calendar?',
      description: `This will create ${activeSessions.length} workout events on your primary Google Calendar.`,
      items: previewItems,
      confirmLabel: 'Create Calendar Events',
      action: async () => {
        for (const session of activeSessions) {
          const start = getNextDateForDay(session.day, profile.preferredTime);
          const end = new Date(start.getTime() + session.durationMinutes * 60_000);
          const exerciseSummary = session.exercises
            .map((ex) => `• ${ex.name}: ${ex.sets} × ${ex.repsOrDuration}`)
            .join('\n');

          await createCalendarEvent(accessToken, {
            summary: `FormForge (${currentEnv === 'home' ? 'At Home' : 'Gym'}): ${session.focus}`,
            description: `Goal: ${profile.goalFigureTitle}\nMode: ${currentEnv === 'home' ? 'At Home' : 'Commercial Gym'}\nDuration: ${session.durationMinutes} min\n\nExercises:\n${exerciseSummary}`,
            startDateTime: start.toISOString(),
            endDateTime: end.toISOString(),
            timeZone,
          });
        }
        await loadWorkspaceData(accessToken);
        setWorkspaceNotice(`Added ${activeSessions.length} workout sessions to Google Calendar.`);
      },
    });
  };

  const handleRequestDeleteCalendarEvent = (event: GoogleCalendarEvent) => {
    if (!accessToken) return;
    setConfirmState({
      title: 'Delete Google Calendar Event?',
      description: `Are you sure you want to permanently delete "${event.summary}" from your Google Calendar?`,
      confirmLabel: 'Delete Event',
      destructive: true,
      action: async () => {
        await deleteCalendarEvent(accessToken, event.id);
        await loadWorkspaceData(accessToken);
        setWorkspaceNotice(`Removed "${event.summary}" from Google Calendar.`);
      },
    });
  };

  const handleRequestCreateTaskList = () => {
    if (!accessToken) return;
    setConfirmState({
      title: 'Create "FormForge Workouts" Task List?',
      description:
        'This will create a new dedicated task list named "FormForge Workouts" in your Google Tasks account.',
      confirmLabel: 'Create Task List',
      action: async () => {
        const created = await createTaskList(accessToken, 'FormForge Workouts');
        setTaskLists((prev) => [...prev, created]);
        setActiveTaskListId(created.id);
        setTasks([]);
        setWorkspaceNotice('Created "FormForge Workouts" list in Google Tasks.');
      },
    });
  };

  const handleRequestPushDayTasks = () => {
    if (!accessToken || !activeTaskListId) return;
    const tasksToCreate = [
      ...selectedDayPlan.exercises.map((ex) => ({
        title: `${selectedDayPlan.day}: ${ex.name} (${ex.sets} × ${ex.repsOrDuration})`,
        notes: `${ex.targetMuscle} — ${ex.coachingCue}`,
      })),
      {
        title: `${selectedDayPlan.day} Nutrition Target: ${plan.nutritionTargets.dailyCalories} kcal / ${plan.nutritionTargets.proteinGrams}g protein`,
        notes: `${profile.dietPreference}`,
      },
    ];

    setConfirmState({
      title: `Push ${selectedDayPlan.day} Checklist to Google Tasks?`,
      description: `This will add ${tasksToCreate.length} workout and nutrition tasks to your selected Google Tasks list.`,
      items: tasksToCreate.map((t) => t.title),
      confirmLabel: 'Add to Google Tasks',
      action: async () => {
        for (const item of tasksToCreate) {
          await createTask(accessToken, activeTaskListId, item);
        }
        const refreshed = await listTasksInList(accessToken, activeTaskListId);
        setTasks(refreshed);
        setWorkspaceNotice(`Added ${tasksToCreate.length} tasks for ${selectedDayPlan.day}.`);
      },
    });
  };

  const handleRequestToggleTask = (task: GoogleTaskItem) => {
    if (!accessToken || !activeTaskListId) return;
    const nextStatus = task.status === 'completed' ? 'needsAction' : 'completed';
    setConfirmState({
      title:
        nextStatus === 'completed'
          ? 'Mark Google Task Complete?'
          : 'Reopen Google Task?',
      description: `Update "${task.title}" status to ${
        nextStatus === 'completed' ? 'Completed' : 'Needs Action'
      } in Google Tasks?`,
      confirmLabel: nextStatus === 'completed' ? 'Mark Complete' : 'Reopen Task',
      action: async () => {
        await updateTaskStatus(accessToken, activeTaskListId, task.id, nextStatus);
        const refreshed = await listTasksInList(accessToken, activeTaskListId);
        setTasks(refreshed);
      },
    });
  };

  const handleRequestDeleteTask = (task: GoogleTaskItem) => {
    if (!accessToken || !activeTaskListId) return;
    setConfirmState({
      title: 'Delete Google Task?',
      description: `Permanently delete "${task.title}" from your Google Tasks list?`,
      confirmLabel: 'Delete Task',
      destructive: true,
      action: async () => {
        await deleteTask(accessToken, activeTaskListId, task.id);
        const refreshed = await listTasksInList(accessToken, activeTaskListId);
        setTasks(refreshed);
        setWorkspaceNotice(`Deleted task "${task.title}".`);
      },
    });
  };

  const handleSwapMeal = async (meal: MealItem) => {
    setSwappingMealId(meal.id);
    setMealError(null);
    try {
      const res = await fetch('/api/swap-meal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentMeal: meal,
          dietPreference: profile.dietPreference,
          allergies: profile.allergies,
          goal: profile.goal,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to swap meal.');
      }
      onUpdateMeal(meal.id, data as MealItem);
    } catch (err) {
      setMealError(err instanceof Error ? err.message : 'Unable to swap meal.');
    } finally {
      setSwappingMealId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* KPI Overview Row */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-5">
          <p className="text-xs font-medium text-slate-400">Target Protocol</p>
          <p className="mt-1.5 text-lg font-bold text-white truncate">
            {profile.goal === 'lose_fat' ? 'Fat Loss & Conditioning' : 'Muscle Hypertrophy'}
          </p>
          <p className="mt-1 text-xs text-[#00D4FF] truncate">
            {currentEnv === 'home' ? 'At-Home Training' : 'Commercial Gym'} · {profile.goalFigureTitle}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-5">
          <p className="text-xs font-medium text-slate-400">Weekly Adherence</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#FF7E1A] tabular-nums">
            {completedTrainingDays} / {totalTrainingDays}{' '}
            <span className="text-sm font-medium text-slate-400">
              ({adherencePercent}%)
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {profile.trainingDays.join(' · ')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-5">
          <p className="text-xs font-medium text-slate-400">Daily Energy Target</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {plan.nutritionTargets.dailyCalories}{' '}
            <span className="text-sm font-medium text-[#00D4FF]">kcal</span>
          </p>
          <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            P {plan.nutritionTargets.proteinGrams}g · C {plan.nutritionTargets.carbsGrams}g · F {plan.nutritionTargets.fatsGrams}g
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-5">
          <p className="text-xs font-medium text-slate-400">Google Workspace</p>
          <p className="mt-1.5 text-lg font-bold text-white truncate">
            {accessToken ? 'Connected' : 'Not Connected'}
          </p>
          <p className="mt-1 text-xs text-slate-400 truncate">
            {accessToken
              ? googleUserEmail || 'Calendar & Tasks ready'
              : 'Connect to sync workouts'}
          </p>
        </div>
      </section>

      {/* TAB 1: WORKOUTS & TRACKER */}
      {activeTab === 'workouts' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="text-xs font-semibold text-[#00D4FF]">
                  {profile.goal === 'lose_fat' ? 'Fat-Loss Split' : 'Hypertrophy Split'} ·{' '}
                  {currentEnv === 'home' ? 'At-Home Mode' : 'Gym Equipment Mode'} ·{' '}
                  {profile.sessionDuration} min / session
                </p>
                <h2 className="mt-1 text-3xl font-bold tracking-tight text-white">
                  {plan.programTitle}
                </h2>
                <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-300">
                  {plan.programRationale}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                {/* Gym vs At Home live environment switcher */}
                <div className="inline-flex rounded-lg border border-slate-700 bg-[#070B16] p-1">
                  <button
                    type="button"
                    disabled={isRegenerating}
                    onClick={() => {
                      if (currentEnv !== 'gym') onSwitchEnvironment('gym');
                    }}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-all whitespace-nowrap disabled:cursor-wait ${
                      (pendingEnv ?? currentEnv) === 'gym'
                        ? 'bg-[#00C2FF]/20 text-[#00D4FF] border border-[#00C2FF]/40'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {isRegenerating && pendingEnv === 'gym' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Building2 className="h-3.5 w-3.5" />
                    )}
                    Gym
                  </button>
                  <button
                    type="button"
                    disabled={isRegenerating}
                    onClick={() => {
                      if (currentEnv !== 'home') onSwitchEnvironment('home');
                    }}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-all whitespace-nowrap disabled:cursor-wait ${
                      (pendingEnv ?? currentEnv) === 'home'
                        ? 'bg-[#FF6B00] text-white shadow-[0_0_12px_rgba(255,107,0,0.4)]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {isRegenerating && pendingEnv === 'home' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Home className="h-3.5 w-3.5" />
                    )}
                    At Home
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onRegeneratePlan}
                  disabled={isRegenerating}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-700 bg-[#0F172A] px-4 text-xs font-semibold text-slate-200 hover:border-[#00D4FF] hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isRegenerating && pendingEnv === currentEnv ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00D4FF]" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 text-[#00D4FF]" />
                  )}
                  Refresh Split
                </button>
              </div>
            </div>

            {isRegenerating && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#00D4FF]/30 bg-[#00D4FF]/10 px-4 py-2.5 text-xs font-medium text-[#00D4FF]">
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                <span>
                  {pendingEnv && pendingEnv !== currentEnv
                    ? `Switching to ${pendingEnv === 'home' ? 'At-Home' : 'Commercial Gym'} exercises for your schedule...`
                    : `Building updated ${currentEnv === 'home' ? 'At-Home' : 'Gym'} exercises for your schedule...`}
                </span>
              </div>
            )}

            {planError && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs text-red-200">
                <span>{planError}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => (onRetryPlan ? onRetryPlan() : onRegeneratePlan())}
                    className="h-8 rounded-md bg-[#FF6B00] px-3 text-xs font-semibold text-white hover:bg-[#FF7E1A] whitespace-nowrap"
                  >
                    Retry
                  </button>
                  {onClearPlanError && (
                    <button
                      type="button"
                      onClick={onClearPlanError}
                      className="h-8 rounded-md border border-red-400/40 px-3 text-xs font-semibold text-red-200 hover:bg-red-900/40 whitespace-nowrap"
                    >
                      Dismiss
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 7-Day Selector */}
            <div className="mt-6 grid grid-cols-7 gap-2">
              {plan.weeklySchedule.map((dayPlan) => {
                const isSelected = dayPlan.day === selectedDay;
                const isCompleted = Boolean(progress.completedDays[dayPlan.day]);
                return (
                  <button
                    key={dayPlan.day}
                    type="button"
                    onClick={() => setSelectedDay(dayPlan.day)}
                    className={`flex flex-col items-center justify-center rounded-lg border py-2.5 px-1 text-center transition-all ${
                      isSelected
                        ? 'border-[#FF6B00] bg-[#FF6B00] text-white shadow-[0_0_16px_rgba(255,107,0,0.38)]'
                        : dayPlan.isRestDay
                        ? 'border-slate-800/80 bg-[#070B16] text-slate-500 hover:border-slate-700'
                        : 'border-slate-800 bg-[#0F172A] text-slate-200 hover:border-[#00D4FF]/60'
                    }`}
                  >
                    <span className="text-xs font-bold">{dayPlan.day}</span>
                    <span
                      className={`mt-0.5 text-[11px] truncate max-w-full px-1 ${
                        isSelected
                          ? 'text-orange-100'
                          : isCompleted
                          ? 'text-[#00D4FF]'
                          : dayPlan.isRestDay
                          ? 'text-slate-600'
                          : 'text-slate-400'
                      }`}
                    >
                      {isCompleted ? 'Done' : dayPlan.isRestDay ? 'Rest' : 'Train'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Day Exercise Tracker */}
          <div className="rounded-xl border border-slate-800 bg-[#0B1120] overflow-hidden">
            <div className="flex flex-col gap-4 border-b border-slate-800 p-6 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#00D4FF] font-mono tabular-nums">
                  <span>{selectedDayPlan.day}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {selectedDayPlan.isRestDay
                      ? 'Active Recovery'
                      : `${selectedDayPlan.durationMinutes} min`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>~{selectedDayPlan.estimatedCaloriesBurn} kcal</span>
                </div>
                <h3 className="mt-1 text-2xl font-bold text-white">
                  {selectedDayPlan.focus}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {accessToken && activeTaskListId && (
                  <button
                    type="button"
                    onClick={handleRequestPushDayTasks}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-700 bg-[#0F172A] px-4 text-xs font-semibold text-slate-200 hover:border-[#00D4FF] hover:text-white whitespace-nowrap"
                  >
                    <ListChecks className="h-4 w-4 text-[#00D4FF]" />
                    Send to Google Tasks
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggleDayComplete(selectedDayPlan.day)}
                  className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-all whitespace-nowrap ${
                    progress.completedDays[selectedDayPlan.day]
                      ? 'bg-[#0EA5E9] text-white shadow-[0_0_16px_rgba(14,165,233,0.4)] hover:bg-[#38BDF8]'
                      : 'bg-[#FF6B00] text-white shadow-[0_0_16px_rgba(255,107,0,0.35)] hover:bg-[#FF7E1A]'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {progress.completedDays[selectedDayPlan.day]
                    ? 'Session Logged Complete'
                    : 'Mark Day Complete'}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#070B16] text-xs font-semibold text-slate-400">
                    <th className="py-3 pl-6 pr-3 w-12">Done</th>
                    <th className="py-3 px-3">Exercise &amp; Cue</th>
                    <th className="py-3 px-3">Target</th>
                    <th className="py-3 px-3 text-right">Sets × Reps / Time</th>
                    <th className="py-3 px-3 text-right">Rest</th>
                    <th className="py-3 pl-3 pr-6 text-right">Log Weight / Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-sm">
                  {selectedDayPlan.exercises.map((ex, idx) => {
                    const key = `${selectedDayPlan.day}_${ex.id || idx}`;
                    const checked = Boolean(progress.completedExerciseIds[key]);
                    const loggedVal = progress.exerciseWeights[key] || '';
                    return (
                      <tr
                        key={key}
                        className={`transition-colors hover:bg-[#0F172A]/80 ${
                          checked ? 'bg-[#0F172A]/45' : ''
                        }`}
                      >
                        <td className="py-4 pl-6 pr-3 align-top">
                          <button
                            type="button"
                            onClick={() => onToggleExercise(key)}
                            aria-label={`Mark ${ex.name} complete`}
                            className={`flex h-6 w-6 items-center justify-center rounded-md border transition-colors ${
                              checked
                                ? 'border-[#00D4FF] bg-[#00D4FF] text-[#050811]'
                                : 'border-slate-600 bg-[#070B16] text-transparent hover:border-[#00D4FF]'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        </td>
                        <td className="py-4 px-3 align-top max-w-md">
                          <div
                            className={`font-semibold ${
                              checked ? 'line-through text-slate-500' : 'text-white'
                            }`}
                          >
                            {ex.name}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-400">
                            {ex.coachingCue}
                          </p>
                        </td>
                        <td className="py-4 px-3 align-top text-xs text-slate-300 whitespace-nowrap">
                          <div>{ex.targetMuscle}</div>
                          <div className="mt-0.5 text-[#00D4FF]/80">{ex.category}</div>
                        </td>
                        <td className="py-4 px-3 align-top text-right font-mono text-xs font-semibold text-[#FF7E1A] tabular-nums whitespace-nowrap">
                          {ex.sets} × {ex.repsOrDuration}
                        </td>
                        <td className="py-4 px-3 align-top text-right font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                          {ex.restSeconds}s
                        </td>
                        <td className="py-4 pl-3 pr-6 align-top text-right">
                          <input
                            type="text"
                            value={loggedVal}
                            onChange={(e) => onUpdateExerciseWeight(key, e.target.value)}
                            placeholder={currentEnv === 'home' ? 'e.g. 15 reps' : 'e.g. 60kg'}
                            className="h-9 w-32 rounded-md border border-slate-700 bg-[#070B16] px-2.5 text-right font-mono text-xs text-white placeholder:text-slate-600 focus:border-[#00D4FF] focus:outline-none"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SCHEDULE & GOOGLE CALENDAR / GOOGLE TASKS */}
      {activeTab === 'schedule' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-2xl font-bold text-white">
                  Weekly Training Cadence
                </h2>
                <p className="mt-1 text-sm text-slate-300">
                  {currentEnv === 'home' ? 'At-Home' : 'Gym'} sessions scheduled at {profile.preferredTime} on {profile.trainingDays.join(', ')} · {profile.sessionDuration} min per session
                </p>
              </div>
              {!accessToken ? (
                <GoogleSignInButton
                  onClick={onGoogleConnect}
                  disabled={isGoogleConnecting}
                  label={isGoogleConnecting ? 'Connecting Google...' : 'Sign in with Google'}
                />
              ) : (
                <button
                  type="button"
                  onClick={handleRequestSyncCalendar}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#FF6B00] px-4 text-xs font-semibold text-white shadow-[0_0_16px_rgba(255,107,0,0.35)] hover:bg-[#FF7E1A] whitespace-nowrap shrink-0"
                >
                  <Calendar className="h-4 w-4" />
                  Sync Weekly Workouts to Calendar
                </button>
              )}
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-7">
              {DAYS_OF_WEEK.map((d) => {
                const dayData = plan.weeklySchedule.find((item) => item.day === d.key);
                const isDone = Boolean(progress.completedDays[d.key]);
                const isRest = dayData?.isRestDay ?? true;
                return (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => {
                      setSelectedDay(d.key);
                      onTabChange('workouts');
                    }}
                    className={`flex flex-col justify-between rounded-lg border p-3.5 text-left transition-colors min-h-[120px] ${
                      isDone
                        ? 'border-[#00D4FF]/60 bg-[#00D4FF]/10'
                        : isRest
                        ? 'border-slate-800 bg-[#070B16] text-slate-500'
                        : 'border-slate-800 bg-[#0F172A] hover:border-[#FF6B00]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">{d.short}</span>
                      {isDone && <Check className="h-3.5 w-3.5 text-[#00D4FF]" />}
                    </div>
                    <div className="mt-2">
                      <div className="text-xs font-semibold text-slate-200 line-clamp-2">
                        {dayData?.focus || 'Rest'}
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-[#00D4FF]/80 tabular-nums">
                        {isRest ? 'Recovery' : `${profile.preferredTime} · ${dayData?.durationMinutes}m`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {workspaceNotice && (
            <div className="rounded-lg border border-[#00D4FF]/40 bg-[#00D4FF]/10 px-4 py-3 text-sm text-sky-100">
              {workspaceNotice}
            </div>
          )}

          {workspaceError && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
              {workspaceError}
            </div>
          )}

          {!accessToken ? (
            <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-8 text-center">
              <Calendar className="mx-auto h-10 w-10 text-[#00D4FF]" />
              <h3 className="mt-3 text-xl font-bold text-white">
                Connect Google Calendar &amp; Google Tasks
              </h3>
              <p className="mx-auto mt-1.5 max-w-lg text-sm text-slate-300">
                Sign in with Google to push your weekly workout days onto Google Calendar and manage daily exercise and meal prep checklists in Google Tasks.
              </p>
              <div className="mt-5 flex justify-center">
                <GoogleSignInButton
                  onClick={onGoogleConnect}
                  disabled={isGoogleConnecting}
                  label={isGoogleConnecting ? 'Connecting...' : 'Sign in with Google'}
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
              {/* Google Calendar Events */}
              <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-6">
                <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-4">
                  <div>
                    <h3 className="text-xl font-bold text-white">
                      Google Calendar Upcoming
                    </h3>
                    <p className="text-xs text-slate-400">
                      Primary calendar events synced for {googleUserEmail || 'your account'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => loadWorkspaceData(accessToken)}
                    disabled={workspaceLoading}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0F172A] px-3 text-xs font-semibold text-slate-200 hover:border-[#00D4FF] whitespace-nowrap"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${workspaceLoading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>

                {workspaceLoading && calendarEvents.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    Loading calendar events...
                  </div>
                ) : calendarEvents.length === 0 ? (
                  <div className="py-10 text-center">
                    <p className="text-sm text-slate-400">
                      No upcoming events found. Sync your weekly training split above.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-800/80">
                    {calendarEvents.map((ev) => {
                      const rawDate = ev.start.dateTime || ev.start.date || '';
                      const formatted = rawDate
                        ? new Date(rawDate).toLocaleString(undefined, {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                            hour: ev.start.dateTime ? '2-digit' : undefined,
                            minute: ev.start.dateTime ? '2-digit' : undefined,
                          })
                        : 'Scheduled';
                      return (
                        <li
                          key={ev.id}
                          className="flex items-center justify-between gap-3 py-3.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-white">
                              {ev.summary || 'Untitled Event'}
                            </p>
                            <p className="mt-0.5 font-mono text-xs text-[#00D4FF] tabular-nums">
                              {formatted}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRequestDeleteCalendarEvent(ev)}
                            aria-label={`Delete ${ev.summary}`}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-950/60 hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Google Tasks Panel */}
              <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                  <div>
                    <h3 className="text-xl font-bold text-white">
                      Google Tasks Checklist
                    </h3>
                    <p className="text-xs text-slate-400">
                      Track workouts and meal prep directly in Google Tasks
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {!taskLists.some((l) => l.title === 'FormForge Workouts') && (
                      <button
                        type="button"
                        onClick={handleRequestCreateTaskList}
                        className="h-9 rounded-lg border border-slate-700 bg-[#0F172A] px-3 text-xs font-semibold text-slate-200 hover:border-[#00D4FF] whitespace-nowrap"
                      >
                        + FormForge List
                      </button>
                    )}
                    {activeTaskListId && (
                      <button
                        type="button"
                        onClick={handleRequestPushDayTasks}
                        className="h-9 rounded-lg bg-[#0EA5E9] px-3 text-xs font-semibold text-white hover:bg-[#38BDF8] whitespace-nowrap"
                      >
                        Push {selectedDayPlan.day} Tasks
                      </button>
                    )}
                  </div>
                </div>

                {taskLists.length > 0 && (
                  <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1">
                    {taskLists.map((list) => (
                      <button
                        key={list.id}
                        type="button"
                        onClick={async () => {
                          setActiveTaskListId(list.id);
                          setWorkspaceError(null);
                          try {
                            const items = await listTasksInList(accessToken, list.id);
                            setTasks(items);
                          } catch (err) {
                            if (err instanceof WorkspaceAuthError) {
                              onAuthExpired();
                            }
                            setWorkspaceError(
                              err instanceof Error ? err.message : 'Failed to load task list.'
                            );
                          }
                        }}
                        className={`h-8 rounded-md px-3 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          activeTaskListId === list.id
                            ? 'bg-[#FF6B00] text-white'
                            : 'bg-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        {list.title}
                      </button>
                    ))}
                  </div>
                )}

                {tasks.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    No tasks in this list yet. Push {selectedDayPlan.day}&apos;s workout checklist above.
                  </div>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-800/80">
                    {tasks.map((task) => {
                      const done = task.status === 'completed';
                      return (
                        <li
                          key={task.id}
                          className="flex items-center justify-between gap-3 py-3"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={() => handleRequestToggleTask(task)}
                              aria-label={`Toggle ${task.title}`}
                              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                                done
                                  ? 'border-[#00D4FF] bg-[#00D4FF] text-[#050811]'
                                  : 'border-slate-600 bg-[#070B16] text-transparent hover:border-[#00D4FF]'
                              }`}
                            >
                              <Check className="h-3 w-3" />
                            </button>
                            <div className="min-w-0">
                              <p
                                className={`text-sm font-medium truncate ${
                                  done ? 'line-through text-slate-500' : 'text-white'
                                }`}
                              >
                                {task.title}
                              </p>
                              {task.notes && (
                                <p className="mt-0.5 truncate text-xs text-slate-400">
                                  {task.notes}
                                </p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRequestDeleteTask(task)}
                            aria-label={`Delete task ${task.title}`}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-950/60 hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DIET & MACRO NUTRITION */}
      {activeTab === 'nutrition' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 items-stretch overflow-hidden rounded-xl border border-slate-800 bg-[#0B1120] lg:grid-cols-12">
            <div className="p-6 sm:p-8 lg:col-span-7 flex flex-col justify-between">
              <div>
                <p className="text-xs font-semibold text-[#00D4FF]">
                  {profile.dietPreference} · {profile.mealsPerDay} Meals / Day
                </p>
                <h2 className="mt-1 text-3xl font-bold tracking-tight text-white">
                  Daily Fuel &amp; Macro Protocol
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">
                  {plan.nutritionTargets.strategyNote}
                </p>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-4 border-t border-slate-800 pt-6 sm:grid-cols-4 font-mono tabular-nums">
                <div>
                  <span className="text-xs text-slate-400 font-sans">Calories</span>
                  <p className="mt-1 text-2xl font-bold text-white">
                    {plan.nutritionTargets.dailyCalories}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-400 font-sans">Protein</span>
                  <p className="mt-1 text-2xl font-bold text-[#FF7E1A]">
                    {plan.nutritionTargets.proteinGrams}g
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-400 font-sans">Carbs</span>
                  <p className="mt-1 text-2xl font-bold text-[#00D4FF]">
                    {plan.nutritionTargets.carbsGrams}g
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-400 font-sans">Fats &amp; Water</span>
                  <p className="mt-1 text-2xl font-bold text-white">
                    {plan.nutritionTargets.fatsGrams}g{' '}
                    <span className="text-xs font-normal text-slate-400">
                      / {plan.nutritionTargets.waterLiters}L
                    </span>
                  </p>
                </div>
              </div>
            </div>

            <div className="relative min-h-[220px] bg-[#070B16] lg:col-span-5">
              {!bowlImgFailed ? (
                <img
                  src={NUTRITION_BOWL_IMAGE}
                  alt="Balanced high-protein athlete nutrition bowl"
                  referrerPolicy="no-referrer"
                  onError={() => setBowlImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-[#070B16]">
                  <Utensils className="h-10 w-10 text-slate-500" />
                </div>
              )}
            </div>
          </div>

          {mealError && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
              {mealError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {plan.dailyMeals.map((meal) => (
              <div
                key={meal.id}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0B1120] p-6"
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold text-[#FF7E1A]">
                        {meal.slot}
                      </p>
                      <h3 className="mt-1 text-xl font-bold text-white">
                        {meal.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSwapMeal(meal)}
                      disabled={swappingMealId === meal.id}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0F172A] px-3 text-xs font-semibold text-slate-200 hover:border-[#00D4FF] hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {swappingMealId === meal.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00D4FF]" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5 text-[#00D4FF]" />
                      )}
                      Swap Meal
                    </button>
                  </div>

                  <p className="mt-3 font-mono text-xs text-[#00D4FF] tabular-nums">
                    {meal.calories} kcal · P {meal.proteinGrams}g · C {meal.carbsGrams}g · F {meal.fatsGrams}g
                  </p>

                  <div className="mt-4 border-t border-slate-800 pt-4">
                    <p className="text-xs font-semibold text-slate-300">Ingredients</p>
                    <ul className="mt-1.5 space-y-1 text-xs text-slate-400">
                      {meal.ingredients.map((ing, i) => (
                        <li key={i}>· {ing}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <p className="mt-4 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-400">
                  {meal.prepNotes}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: BODY PROFILE & GOAL COMPARISON */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-6 sm:p-8 lg:col-span-7 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
              <div>
                <h2 className="text-2xl font-bold text-white">
                  Body Assessment &amp; Biometrics
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  {profile.email} · {profile.gender} · {profile.age} yrs · {profile.heightCm} cm · {profile.weightKg} kg · {currentEnv === 'home' ? 'At-Home Mode' : 'Gym Mode'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex rounded-lg border border-slate-700 bg-[#070B16] p-1">
                  <button
                    type="button"
                    disabled={isRegenerating}
                    onClick={() => {
                      if (currentEnv !== 'gym') {
                        onSwitchEnvironment('gym');
                        onTabChange('workouts');
                      }
                    }}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-all whitespace-nowrap ${
                      currentEnv === 'gym'
                        ? 'bg-[#00C2FF]/20 text-[#00D4FF] border border-[#00C2FF]/40'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    Gym
                  </button>
                  <button
                    type="button"
                    disabled={isRegenerating}
                    onClick={() => {
                      if (currentEnv !== 'home') {
                        onSwitchEnvironment('home');
                        onTabChange('workouts');
                      }
                    }}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-all whitespace-nowrap ${
                      currentEnv === 'home'
                        ? 'bg-[#FF6B00] text-white shadow-[0_0_12px_rgba(255,107,0,0.4)]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Home className="h-3.5 w-3.5" />
                    At Home
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onEditProfile}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-700 bg-[#0F172A] px-4 text-xs font-semibold text-slate-200 hover:border-[#00D4FF] hover:text-white whitespace-nowrap"
                >
                  Re-Scan or Edit Proportions
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 items-center">
              <div className="flex flex-col items-center rounded-lg border border-slate-800 bg-[#070B16] p-6">
                <BodySilhouette
                  proportions={profile.proportions}
                  gender={profile.gender}
                  accent="orange"
                  className="h-64 w-44"
                />
                <p className="mt-2 text-xs font-medium text-slate-400">
                  Current Proportion Model ({profile.assessmentMethod === 'scan' ? 'AI Body Scan' : 'Manual Selection'})
                </p>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex justify-between border-b border-slate-800 pb-2">
                  <span className="text-slate-400">Shoulders</span>
                  <span className="font-semibold text-[#00D4FF] capitalize">
                    {profile.proportions.shoulders.replace('_', ' ')}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-2">
                  <span className="text-slate-400">Chest / Bust</span>
                  <span className="font-semibold text-[#00D4FF] capitalize">
                    {profile.proportions.chestBust}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-2">
                  <span className="text-slate-400">Waist</span>
                  <span className="font-semibold text-[#00D4FF] capitalize">
                    {profile.proportions.waist}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-2">
                  <span className="text-slate-400">Hips</span>
                  <span className="font-semibold text-[#00D4FF] capitalize">
                    {profile.proportions.hips}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-2">
                  <span className="text-slate-400">Thighs</span>
                  <span className="font-semibold text-[#00D4FF] capitalize">
                    {profile.proportions.thighs}
                  </span>
                </div>
              </div>
            </div>

            {profile.scanResult && (
              <div className="rounded-lg border border-slate-800 bg-[#070B16] p-4 space-y-1.5 text-xs text-slate-300">
                <p className="font-semibold text-white">
                  Vision Scan Summary · {profile.scanResult.estimatedBodyType}
                </p>
                <p>{profile.scanResult.postureSummary}</p>
                <p className="text-[#00D4FF]">
                  Priority Focus: {profile.scanResult.recommendedFocusAreas.join(' · ')}
                </p>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0B1120] overflow-hidden flex flex-col justify-between lg:col-span-5">
            <div className="aspect-[4/3] w-full bg-[#070B16] overflow-hidden">
              {goalFigure?.imageUrl && !goalImgFailed ? (
                <img
                  src={goalFigure.imageUrl}
                  alt={profile.goalFigureTitle}
                  referrerPolicy="no-referrer"
                  onError={() => setGoalImgFailed(true)}
                  className="h-full w-full object-cover object-top"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-[#070B16] p-6">
                  <BodySilhouette
                    proportions={goalFigure?.silhouettePreset || profile.proportions}
                    gender={profile.gender}
                    accent="blue"
                    className="h-56 w-40"
                  />
                </div>
              )}
            </div>
            <div className="p-6">
              <p className="text-xs font-semibold text-[#FF7E1A]">
                Target Goal Figure · {goalFigure?.targetBodyFatRange || (profile.goal === 'lose_fat' ? 'Fat Loss' : 'Muscle Gain')}
              </p>
              <h3 className="mt-1 text-2xl font-bold text-white">
                {profile.goalFigureTitle}
              </h3>
              <p className="mt-2 text-sm text-slate-300">
                {goalFigure?.subtitle}
              </p>
              <p className="mt-4 border-t border-slate-800 pt-3 text-xs text-slate-400">
                {goalFigure?.trainingEmphasis}
              </p>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmState !== null}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        items={confirmState?.items}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        destructive={confirmState?.destructive}
        isLoading={confirmBusy}
        onConfirm={executeConfirmedAction}
        onCancel={() => {
          if (!confirmBusy) setConfirmState(null);
        }}
      />
    </div>
  );
};
