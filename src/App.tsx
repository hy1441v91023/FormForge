import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  DayOfWeek,
  GeneratedFitnessPlan,
  MealItem,
  TrainingEnvironment,
  UserProfile,
  WorkoutProgressLog,
} from './types/fitness';
import {
  clearCachedAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/firebaseAuth';
import { OnboardingFlow } from './components/OnboardingFlow';
import { Dashboard, DashboardTab } from './components/Dashboard';
import { GoogleSignInButton } from './components/GoogleSignInButton';

const STORAGE_KEY_PROFILE = 'formforge_profile_v1';
const STORAGE_KEY_PLAN = 'formforge_plan_v1';
const STORAGE_KEY_PLANS_BY_ENV = 'formforge_plans_by_env_v1';
const STORAGE_KEY_PROGRESS = 'formforge_progress_v1';

const EMPTY_PROGRESS: WorkoutProgressLog = {
  completedExerciseIds: {},
  completedDays: {
    Mon: false,
    Tue: false,
    Wed: false,
    Thu: false,
    Fri: false,
    Sat: false,
    Sun: false,
  },
  exerciseWeights: {},
};

function isValidProfile(data: unknown): data is UserProfile {
  if (!data || typeof data !== 'object') return false;
  const p = data as Partial<UserProfile>;
  return (
    typeof p.email === 'string' &&
    Boolean(p.proportions) &&
    Array.isArray(p.trainingDays) &&
    p.trainingDays.length > 0 &&
    Boolean(p.goal)
  );
}

function isValidPlan(data: unknown): data is GeneratedFitnessPlan {
  if (!data || typeof data !== 'object') return false;
  const plan = data as Partial<GeneratedFitnessPlan>;
  return (
    Array.isArray(plan.weeklySchedule) &&
    plan.weeklySchedule.length > 0 &&
    Boolean(plan.nutritionTargets) &&
    Array.isArray(plan.dailyMeals)
  );
}

export default function App() {
  const [profile, setProfile] = useState<UserProfile | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PROFILE);
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (!isValidProfile(parsed)) return null;
      return {
        ...parsed,
        trainingEnvironment: parsed.trainingEnvironment === 'home' ? 'home' : 'gym',
      };
    } catch {
      return null;
    }
  });

  const [plan, setPlan] = useState<GeneratedFitnessPlan | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PLAN);
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      return isValidPlan(parsed) ? parsed : null;
    } catch {
      return null;
    }
  });

  const [plansByEnv, setPlansByEnv] = useState<
    Partial<Record<TrainingEnvironment, GeneratedFitnessPlan>>
  >(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PLANS_BY_ENV);
      const parsed = saved ? (JSON.parse(saved) as Record<string, unknown>) : {};
      const cleaned: Partial<Record<TrainingEnvironment, GeneratedFitnessPlan>> = {};
      if (isValidPlan(parsed?.gym)) cleaned.gym = parsed.gym;
      if (isValidPlan(parsed?.home)) cleaned.home = parsed.home;

      if (!cleaned.gym && !cleaned.home) {
        const savedProfile = localStorage.getItem(STORAGE_KEY_PROFILE);
        const savedPlan = localStorage.getItem(STORAGE_KEY_PLAN);
        if (savedProfile && savedPlan) {
          const parsedProfile = JSON.parse(savedProfile);
          const parsedPlan = JSON.parse(savedPlan);
          if (isValidProfile(parsedProfile) && isValidPlan(parsedPlan)) {
            const env: TrainingEnvironment =
              parsedProfile.trainingEnvironment === 'home' ? 'home' : 'gym';
            cleaned[env] = parsedPlan;
          }
        }
      }
      return cleaned;
    } catch {
      return {};
    }
  });

  const [progress, setProgress] = useState<WorkoutProgressLog>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PROGRESS);
      if (!saved) return EMPTY_PROGRESS;
      const parsed = JSON.parse(saved) as Partial<WorkoutProgressLog>;
      return {
        completedExerciseIds: parsed.completedExerciseIds || {},
        completedDays: { ...EMPTY_PROGRESS.completedDays, ...(parsed.completedDays || {}) },
        exerciseWeights: parsed.exerciseWeights || {},
      };
    } catch {
      return EMPTY_PROGRESS;
    }
  });

  const [activeTab, setActiveTab] = useState<DashboardTab>('workouts');
  const [isEditingOnboarding, setIsEditingOnboarding] = useState(false);
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [pendingTargetEnv, setPendingTargetEnv] = useState<TrainingEnvironment | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [lastFailedPlanRequest, setLastFailedPlanRequest] = useState<{
    profile: UserProfile;
    resetProgress: boolean;
    clearOtherEnvCache: boolean;
  } | null>(null);

  // Google Workspace Auth state (access token cached strictly in memory)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() => getAccessToken());
  const [isGoogleConnecting, setIsGoogleConnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
      },
      (user) => {
        setGoogleUser(user);
        setAccessToken(null);
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (profile) {
      localStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(profile));
    }
  }, [profile]);

  useEffect(() => {
    if (plan) {
      localStorage.setItem(STORAGE_KEY_PLAN, JSON.stringify(plan));
    }
  }, [plan]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_PLANS_BY_ENV, JSON.stringify(plansByEnv));
  }, [plansByEnv]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_PROGRESS, JSON.stringify(progress));
  }, [progress]);

  const handleGoogleConnect = async () => {
    setIsGoogleConnecting(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      setGoogleUser(result.user);
      setAccessToken(result.accessToken);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in could not be completed.'
      );
    } finally {
      setIsGoogleConnecting(false);
    }
  };

  const handleGoogleDisconnect = async () => {
    await logout();
    setGoogleUser(null);
    setAccessToken(null);
  };

  const generateProgramForProfile = async (
    nextProfile: UserProfile,
    options: { resetProgress?: boolean; clearOtherEnvCache?: boolean } = {}
  ) => {
    const { resetProgress = false, clearOtherEnvCache = false } = options;
    const env: TrainingEnvironment = nextProfile.trainingEnvironment || 'gym';

    setIsGeneratingPlan(true);
    setPendingTargetEnv(env);
    setPlanError(null);
    setLastFailedPlanRequest({ profile: nextProfile, resetProgress, clearOtherEnvCache });
    try {
      const res = await fetch('/api/generate-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gender: nextProfile.gender,
          age: nextProfile.age,
          heightCm: nextProfile.heightCm,
          weightKg: nextProfile.weightKg,
          proportions: nextProfile.proportions,
          scanSummary: nextProfile.scanResult?.postureSummary || '',
          goal: nextProfile.goal,
          goalFigureTitle: nextProfile.goalFigureTitle,
          trainingEnvironment: env,
          trainingDays: nextProfile.trainingDays,
          sessionDuration: nextProfile.sessionDuration,
          dietPreference: nextProfile.dietPreference,
          allergies: nextProfile.allergies,
          mealsPerDay: nextProfile.mealsPerDay,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate fitness program.');
      }
      const generated = data as GeneratedFitnessPlan;
      setProfile(nextProfile);
      setPlan(generated);
      setPlansByEnv((prev) =>
        clearOtherEnvCache ? { [env]: generated } : { ...prev, [env]: generated }
      );
      if (resetProgress) {
        setProgress(EMPTY_PROGRESS);
      }
      setLastFailedPlanRequest(null);
      setIsEditingOnboarding(false);
      setActiveTab('workouts');
    } catch (err) {
      setPlanError(
        err instanceof Error ? err.message : 'Unable to generate training plan.'
      );
    } finally {
      setIsGeneratingPlan(false);
      setPendingTargetEnv(null);
    }
  };

  const handleSwitchEnvironment = async (env: TrainingEnvironment) => {
    if (!profile || isGeneratingPlan) return;
    setPlanError(null);

    const updatedProfile: UserProfile = {
      ...profile,
      trainingEnvironment: env,
    };

    const cachedPlan = plansByEnv[env];
    if (cachedPlan) {
      setProfile(updatedProfile);
      setPlan(cachedPlan);
      setLastFailedPlanRequest(null);
      return;
    }

    await generateProgramForProfile(updatedProfile, {
      resetProgress: false,
      clearOtherEnvCache: false,
    });
  };

  const handleRetryPlan = async () => {
    if (lastFailedPlanRequest) {
      await generateProgramForProfile(lastFailedPlanRequest.profile, {
        resetProgress: lastFailedPlanRequest.resetProgress,
        clearOtherEnvCache: lastFailedPlanRequest.clearOtherEnvCache,
      });
      return;
    }
    if (profile) {
      await generateProgramForProfile(profile, {
        resetProgress: false,
        clearOtherEnvCache: false,
      });
    }
  };

  const handleToggleExercise = (exerciseKey: string) => {
    setProgress((prev) => ({
      ...prev,
      completedExerciseIds: {
        ...prev.completedExerciseIds,
        [exerciseKey]: !prev.completedExerciseIds[exerciseKey],
      },
    }));
  };

  const handleUpdateExerciseWeight = (exerciseKey: string, value: string) => {
    setProgress((prev) => ({
      ...prev,
      exerciseWeights: {
        ...prev.exerciseWeights,
        [exerciseKey]: value,
      },
    }));
  };

  const handleToggleDayComplete = (day: DayOfWeek) => {
    setProgress((prev) => ({
      ...prev,
      completedDays: {
        ...prev.completedDays,
        [day]: !prev.completedDays[day],
      },
    }));
  };

  const handleUpdateMeal = (mealId: string, newMeal: MealItem) => {
    const activeEnv: TrainingEnvironment = profile?.trainingEnvironment || 'gym';
    setPlan((prev) => {
      if (!prev) return prev;
      const updated = {
        ...prev,
        dailyMeals: prev.dailyMeals.map((m) => (m.id === mealId ? newMeal : m)),
      };
      setPlansByEnv((cache) => ({
        ...cache,
        [activeEnv]: updated,
      }));
      return updated;
    });
  };

  const showDashboard = Boolean(profile && plan && !isEditingOnboarding);

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100 flex flex-col">
      {/* Top Bar Contract: Zone 1 (Brand) — Zone 2 (4 Nav Links) — Zone 3 (1 Primary Action) */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#050811]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => {
              if (showDashboard) setActiveTab('workouts');
            }}
            className="font-display text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Form<span className="text-[#FF6B00]">Forge</span>
          </button>

          {showDashboard ? (
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-7 text-sm font-medium"
            >
              {(
                [
                  { id: 'workouts', label: 'Workouts' },
                  { id: 'schedule', label: 'Schedule' },
                  { id: 'nutrition', label: 'Nutrition' },
                  { id: 'profile', label: 'Body Profile' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                    activeTab === item.id
                      ? 'border-[#00D4FF] text-[#00D4FF] font-semibold'
                      : 'border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          ) : (
            <nav
              aria-label="Onboarding overview"
              className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400"
            >
              <span className="whitespace-nowrap shrink-0">Body Scan</span>
              <span className="whitespace-nowrap shrink-0">Goal Figure</span>
              <span className="whitespace-nowrap shrink-0">Gym or Home</span>
              <span className="whitespace-nowrap shrink-0">Meal Plan</span>
            </nav>
          )}

          <div className="flex items-center shrink-0">
            {!accessToken ? (
              <GoogleSignInButton
                onClick={handleGoogleConnect}
                disabled={isGoogleConnecting}
                label={isGoogleConnecting ? 'Connecting...' : 'Sign in with Google'}
              />
            ) : (
              <button
                type="button"
                onClick={handleGoogleDisconnect}
                className="h-10 rounded-lg border border-[#00D4FF]/40 bg-[#0F172A] px-4 text-xs font-semibold text-[#00D4FF] transition-colors hover:border-[#FF6B00] hover:text-white whitespace-nowrap shrink-0"
              >
                Disconnect Google
              </button>
            )}
          </div>
        </div>

        {showDashboard && (
          <nav
            aria-label="Mobile navigation"
            className="grid grid-cols-4 border-t border-slate-800 bg-[#070B16] md:hidden"
          >
            {(
              [
                { id: 'workouts', label: 'Workouts' },
                { id: 'schedule', label: 'Schedule' },
                { id: 'nutrition', label: 'Nutrition' },
                { id: 'profile', label: 'Profile' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-11 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                  activeTab === item.id
                    ? 'border-[#00D4FF] text-[#00D4FF]'
                    : 'border-transparent text-slate-400'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        )}
      </header>

      {authError && (
        <div className="mx-auto mt-4 w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-4 rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs font-medium text-red-200">
            <span>{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="rounded px-2 py-1 text-xs font-semibold text-red-200 hover:bg-red-900/50 whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {!showDashboard ? (
          <OnboardingFlow
            initialEmail={profile?.email || googleUser?.email || ''}
            initialProfile={profile}
            isGoogleConnected={Boolean(accessToken)}
            isGoogleConnecting={isGoogleConnecting}
            onGoogleConnect={handleGoogleConnect}
            onComplete={(nextProfile) =>
              generateProgramForProfile(nextProfile, {
                resetProgress: true,
                clearOtherEnvCache: true,
              })
            }
            isGeneratingPlan={isGeneratingPlan}
            planError={planError}
          />
        ) : (
          profile &&
          plan && (
            <Dashboard
              activeTab={activeTab}
              onTabChange={setActiveTab}
              profile={profile}
              plan={plan}
              progress={progress}
              onToggleExercise={handleToggleExercise}
              onUpdateExerciseWeight={handleUpdateExerciseWeight}
              onToggleDayComplete={handleToggleDayComplete}
              onUpdateMeal={handleUpdateMeal}
              onRegeneratePlan={() =>
                generateProgramForProfile(profile, {
                  resetProgress: false,
                  clearOtherEnvCache: false,
                })
              }
              onSwitchEnvironment={handleSwitchEnvironment}
              onRetryPlan={handleRetryPlan}
              isRegenerating={isGeneratingPlan}
              pendingEnv={pendingTargetEnv}
              planError={planError}
              onClearPlanError={() => setPlanError(null)}
              onEditProfile={() => {
                setPlanError(null);
                setIsEditingOnboarding(true);
              }}
              accessToken={accessToken}
              googleUserEmail={googleUser?.email}
              isGoogleConnecting={isGoogleConnecting}
              onGoogleConnect={handleGoogleConnect}
              onAuthExpired={() => {
                clearCachedAccessToken();
                setAccessToken(null);
                setAuthError(
                  'Your Google session expired. Sign in with Google again to sync Calendar and Tasks.'
                );
              }}
            />
          )
        )}
      </main>

      <footer className="border-t border-slate-800/80 bg-[#050811] py-5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:px-6 lg:px-8">
          <span>FormForge Fitness &amp; Nutrition Planner</span>
          <span className="text-[#00D4FF]/70">Google Calendar &amp; Google Tasks Workspace Sync</span>
        </div>
      </footer>
    </div>
  );
}
