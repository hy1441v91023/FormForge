import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Camera,
  Check,
  Flame,
  Home,
  Info,
  Loader2,
  ShieldAlert,
  Sliders,
  Upload,
  Zap,
} from 'lucide-react';
import {
  BodyProportions,
  BodyScanResult,
  DayOfWeek,
  FitnessGoal,
  Gender,
  TrainingEnvironment,
  UserProfile,
} from '../types/fitness';
import {
  CHEST_BUST_OPTIONS,
  DAYS_OF_WEEK,
  DEFAULT_PROPORTIONS,
  DIET_PREFERENCES,
  GOAL_FIGURES,
  HERO_GYM_IMAGE,
  HIP_OPTIONS,
  SHOULDER_OPTIONS,
  THIGH_OPTIONS,
  WAIST_OPTIONS,
} from '../data/presets';
import { BodySilhouette } from './BodySilhouette';
import { GoogleSignInButton } from './GoogleSignInButton';

interface OnboardingFlowProps {
  initialEmail?: string;
  initialProfile?: UserProfile | null;
  isGoogleConnected: boolean;
  isGoogleConnecting: boolean;
  onGoogleConnect: () => Promise<void>;
  onComplete: (profile: UserProfile) => Promise<void>;
  isGeneratingPlan: boolean;
  planError: string | null;
}

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  initialEmail = '',
  initialProfile = null,
  isGoogleConnected,
  isGoogleConnecting,
  onGoogleConnect,
  onComplete,
  isGeneratingPlan,
  planError,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1: Account & Gender
  const [email, setEmail] = useState(initialProfile?.email || initialEmail);
  const [gender, setGender] = useState<Gender>(initialProfile?.gender || 'male');
  const [ageInput, setAgeInput] = useState<string>(String(initialProfile?.age || 26));
  const [heightInput, setHeightInput] = useState<string>(String(initialProfile?.heightCm || 175));
  const [weightInput, setWeightInput] = useState<string>(String(initialProfile?.weightKg || 74));
  const [step1Error, setStep1Error] = useState<string | null>(null);

  // Step 2: Body Scan vs Manual Proportions
  const [assessmentMethod, setAssessmentMethod] = useState<'scan' | 'manual'>(
    initialProfile?.assessmentMethod || 'scan'
  );
  const [proportions, setProportions] = useState<BodyProportions>(
    initialProfile?.proportions || DEFAULT_PROPORTIONS
  );
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [scanResult, setScanResult] = useState<BodyScanResult | null>(
    initialProfile?.scanResult || null
  );
  const [scanApiError, setScanApiError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Step 3: Goal Figure
  const [goal, setGoal] = useState<FitnessGoal>(initialProfile?.goal || 'lose_fat');
  const [goalFigureId, setGoalFigureId] = useState<string>(
    initialProfile?.goalFigureId || 'male_lean_shredded'
  );

  // Step 4: Training Environment, Days & Diet
  const [trainingEnvironment, setTrainingEnvironment] = useState<TrainingEnvironment>(
    initialProfile?.trainingEnvironment || 'gym'
  );
  const [trainingDays, setTrainingDays] = useState<DayOfWeek[]>(
    initialProfile?.trainingDays || ['Mon', 'Wed', 'Fri', 'Sat']
  );
  const [preferredTime, setPreferredTime] = useState<string>(
    initialProfile?.preferredTime || '07:00'
  );
  const [sessionDuration, setSessionDuration] = useState<number>(
    initialProfile?.sessionDuration || 60
  );
  const [dietPreference, setDietPreference] = useState<string>(
    initialProfile?.dietPreference || DIET_PREFERENCES[0]
  );
  const [allergies, setAllergies] = useState<string>(initialProfile?.allergies || '');
  const [mealsPerDay, setMealsPerDay] = useState<number>(
    initialProfile?.mealsPerDay || 4
  );

  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const visibleGoalFigures = GOAL_FIGURES.filter((fig) => {
    const matchesGoal = fig.goal === goal;
    if (!matchesGoal) return false;
    if (gender === 'other') return true;
    return fig.genderGroup === gender;
  });

  const handleGoalChange = (nextGoal: FitnessGoal) => {
    setGoal(nextGoal);
    const matching = GOAL_FIGURES.filter(
      (f) => f.goal === nextGoal && (gender === 'other' || f.genderGroup === gender)
    );
    if (matching.length > 0 && !matching.some((m) => m.id === goalFigureId)) {
      setGoalFigureId(matching[0].id);
    }
  };

  const handleGenderChange = (nextGender: Gender) => {
    setGender(nextGender);
    const matching = GOAL_FIGURES.filter(
      (f) => f.goal === goal && (nextGender === 'other' || f.genderGroup === nextGender)
    );
    if (matching.length > 0) {
      setGoalFigureId(matching[0].id);
    }
  };

  const clampNumber = (val: string, min: number, max: number, fallback: number): number => {
    const parsed = Number(val);
    if (!Number.isFinite(parsed) || val.trim() === '') return fallback;
    return Math.min(max, Math.max(min, Math.round(parsed)));
  };

  const handleStep1Continue = () => {
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setStep1Error('Enter a valid email address to create your training profile.');
      return;
    }
    setAgeInput(String(clampNumber(ageInput, 16, 90, 26)));
    setHeightInput(String(clampNumber(heightInput, 120, 230, 175)));
    setWeightInput(String(clampNumber(weightInput, 35, 220, 74)));
    setStep1Error(null);
    setStep(2);
  };

  const handleFileUpload = async (file: File) => {
    setScanApiError(null);
    setScanResult(null);

    if (!file.type.startsWith('image/')) {
      setScanApiError('Please select a valid JPEG, PNG, or WebP image file.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      setPreviewDataUrl(dataUrl);
      setIsAnalyzing(true);
      try {
        const res = await fetch('/api/analyze-body', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: dataUrl,
            mimeType: file.type,
            gender,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Body scan failed.');
        }
        const parsed = data as BodyScanResult;
        setScanResult(parsed);
        if (parsed.accepted && parsed.proportions) {
          setProportions(parsed.proportions);
        }
      } catch (err) {
        setScanApiError(
          err instanceof Error ? err.message : 'Unable to analyze uploaded image.'
        );
      } finally {
        setIsAnalyzing(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const toggleTrainingDay = (day: DayOfWeek) => {
    setTrainingDays((prev) => {
      if (prev.includes(day)) {
        return prev.length > 1 ? prev.filter((d) => d !== day) : prev;
      }
      const order: DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      return [...prev, day].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    });
  };

  const selectedGoalFigure =
    GOAL_FIGURES.find((g) => g.id === goalFigureId) || visibleGoalFigures[0] || GOAL_FIGURES[0];

  const handleFinish = async () => {
    const profile: UserProfile = {
      email: email.trim(),
      gender,
      age: clampNumber(ageInput, 16, 90, 26),
      heightCm: clampNumber(heightInput, 120, 230, 175),
      weightKg: clampNumber(weightInput, 35, 220, 74),
      assessmentMethod,
      proportions,
      scanResult: assessmentMethod === 'scan' ? scanResult : null,
      goal,
      goalFigureId: selectedGoalFigure.id,
      goalFigureTitle: selectedGoalFigure.title,
      trainingEnvironment,
      trainingDays,
      preferredTime,
      sessionDuration,
      dietPreference,
      allergies: allergies.trim(),
      mealsPerDay,
    };
    await onComplete(profile);
  };

  const canProceedFromStep2 =
    assessmentMethod === 'manual' || (scanResult !== null && scanResult.accepted);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Stepper Header */}
      <div className="mb-8 border-b border-slate-800 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-wide text-[#00D4FF]">
              Step {step} of 4
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-white sm:text-4xl text-balance">
              {step === 1 && 'Create your training profile'}
              {step === 2 && 'Scan your physique or set body proportions'}
              {step === 3 && 'Select your target goal figure'}
              {step === 4 && 'Choose gym or home, schedule & diet'}
            </h1>
          </div>

          <div className="flex items-center gap-2 text-xs font-medium text-slate-400 tabular-nums">
            {[
              { n: 1, label: 'Profile' },
              { n: 2, label: 'Body Structure' },
              { n: 3, label: 'Goal Figure' },
              { n: 4, label: 'Setup & Diet' },
            ].map((item, idx) => (
              <React.Fragment key={item.n}>
                <button
                  type="button"
                  onClick={() => {
                    if (item.n < step) setStep(item.n as 1 | 2 | 3 | 4);
                  }}
                  disabled={item.n > step}
                  className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    step === item.n
                      ? 'font-semibold text-white'
                      : item.n < step
                      ? 'text-sky-400 hover:text-[#FF7E1A] cursor-pointer'
                      : 'text-slate-600 cursor-default'
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-md text-xs font-mono ${
                      step === item.n
                        ? 'bg-[#FF6B00] text-white shadow-[0_0_12px_rgba(255,107,0,0.45)]'
                        : item.n < step
                        ? 'bg-[#00C2FF]/20 text-[#00D4FF] border border-[#00C2FF]/40'
                        : 'bg-slate-800 text-slate-500'
                    }`}
                  >
                    {item.n < step ? <Check className="h-3.5 w-3.5" /> : item.n}
                  </span>
                  <span className="hidden sm:inline">{item.label}</span>
                </button>
                {idx < 3 && (
                  <span className="text-slate-700" aria-hidden="true">
                    /
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>

      {/* STEP 1: Email + Gender + Baseline Metrics */}
      {step === 1 && (
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-6 sm:p-8 lg:col-span-7">
            <h2 className="text-2xl font-bold tracking-tight text-white">
              Account &amp; Biometrics
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Sign up with your email and select your biological profile so exercise splits and macro targets calibrate accurately.
            </p>

            <div className="mt-6 space-y-6">
              <div>
                <label
                  htmlFor="signup-email"
                  className="block text-sm font-semibold text-slate-200"
                >
                  Email address
                </label>
                <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <input
                    id="signup-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="athlete@domain.com"
                    className="h-11 w-full rounded-lg border border-slate-700 bg-[#070B16] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-[#00D4FF] focus:outline-none focus:ring-2 focus:ring-[#00D4FF]/25"
                  />
                  {!isGoogleConnected && (
                    <GoogleSignInButton
                      onClick={onGoogleConnect}
                      disabled={isGoogleConnecting}
                      label={isGoogleConnecting ? 'Connecting...' : 'Use Google'}
                    />
                  )}
                </div>
                {step1Error && (
                  <p className="mt-2 text-xs font-medium text-red-400">{step1Error}</p>
                )}
              </div>

              <div>
                <span className="block text-sm font-semibold text-slate-200">
                  Gender
                </span>
                <div className="mt-2 grid grid-cols-3 gap-3">
                  {(
                    [
                      { value: 'male', label: 'Male' },
                      { value: 'female', label: 'Female' },
                      { value: 'other', label: 'Other' },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => handleGenderChange(option.value)}
                      className={`h-11 rounded-lg border text-sm font-semibold transition-all whitespace-nowrap ${
                        gender === option.value
                          ? 'border-[#FF6B00] bg-[#FF6B00] text-white shadow-[0_0_18px_rgba(255,107,0,0.35)]'
                          : 'border-slate-800 bg-[#0F172A] text-slate-300 hover:border-sky-500/50 hover:text-white'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="metric-age"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Age (years)
                  </label>
                  <input
                    id="metric-age"
                    type="number"
                    min={16}
                    max={90}
                    value={ageInput}
                    onChange={(e) => setAgeInput(e.target.value)}
                    onBlur={() => setAgeInput(String(clampNumber(ageInput, 16, 90, 26)))}
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-700 bg-[#070B16] px-3 font-mono text-sm text-white tabular-nums focus:border-[#00D4FF] focus:outline-none focus:ring-2 focus:ring-[#00D4FF]/25"
                  />
                </div>
                <div>
                  <label
                    htmlFor="metric-height"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Height (cm)
                  </label>
                  <input
                    id="metric-height"
                    type="number"
                    min={120}
                    max={230}
                    value={heightInput}
                    onChange={(e) => setHeightInput(e.target.value)}
                    onBlur={() => setHeightInput(String(clampNumber(heightInput, 120, 230, 175)))}
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-700 bg-[#070B16] px-3 font-mono text-sm text-white tabular-nums focus:border-[#00D4FF] focus:outline-none focus:ring-2 focus:ring-[#00D4FF]/25"
                  />
                </div>
                <div>
                  <label
                    htmlFor="metric-weight"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Weight (kg)
                  </label>
                  <input
                    id="metric-weight"
                    type="number"
                    min={35}
                    max={220}
                    value={weightInput}
                    onChange={(e) => setWeightInput(e.target.value)}
                    onBlur={() => setWeightInput(String(clampNumber(weightInput, 35, 220, 74)))}
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-700 bg-[#070B16] px-3 font-mono text-sm text-white tabular-nums focus:border-[#00D4FF] focus:outline-none focus:ring-2 focus:ring-[#00D4FF]/25"
                  />
                </div>
              </div>
            </div>

            <div className="mt-8 flex items-center justify-end border-t border-slate-800 pt-6">
              <button
                type="button"
                onClick={handleStep1Continue}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#FF6B00] px-6 text-sm font-semibold text-white shadow-[0_0_20px_rgba(255,107,0,0.35)] transition-colors hover:bg-[#FF7E1A] whitespace-nowrap shrink-0"
              >
                Continue to Body Scan
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-[#0B1120] lg:col-span-5 min-h-[320px]">
            {!heroImgFailed ? (
              <img
                src={HERO_GYM_IMAGE}
                alt="Minimalist concrete strength training facility"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#090D1A] to-[#0F172A] p-8 text-slate-300">
                <Flame className="h-12 w-12 text-[#FF6B00]" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#050811] via-[#050811]/55 to-transparent" />
            <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
              <p className="text-xs font-medium text-[#00D4FF]">
                Body Scan · Gym or Home Splits · Macro Nutrition
              </p>
              <h3 className="mt-1.5 text-2xl font-bold leading-tight text-balance">
                Built around your frame, wherever you train.
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                Upload a fitted full-body scan or dial in your shoulder, waist, chest, and thigh proportions, pick your target physique, choose Gym or At Home workouts, and sync to Google Calendar and Tasks.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: Body Scan (Fitted Clothing Required) or Manual Proportion Selector */}
      {step === 2 && (
        <div className="space-y-6">
          <div className="inline-flex rounded-lg border border-slate-800 bg-[#0B1120] p-1">
            <button
              type="button"
              onClick={() => setAssessmentMethod('scan')}
              className={`inline-flex h-10 items-center gap-2 rounded-md px-4 text-sm font-semibold transition-all whitespace-nowrap shrink-0 ${
                assessmentMethod === 'scan'
                  ? 'bg-[#00C2FF]/15 text-[#00D4FF] border border-[#00C2FF]/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Camera className="h-4 w-4" />
              Full-Body Photo Scan
            </button>
            <button
              type="button"
              onClick={() => setAssessmentMethod('manual')}
              className={`inline-flex h-10 items-center gap-2 rounded-md px-4 text-sm font-semibold transition-all whitespace-nowrap shrink-0 ${
                assessmentMethod === 'manual'
                  ? 'bg-[#00C2FF]/15 text-[#00D4FF] border border-[#00C2FF]/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sliders className="h-4 w-4" />
              Choose Body Proportions
            </button>
          </div>

          {assessmentMethod === 'scan' ? (
            <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
              <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-6 sm:p-8 lg:col-span-7">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-white">
                    Fitted Clothing Body Scan
                  </h2>
                  <p className="mt-1 text-sm text-slate-300">
                    Upload a clear head-to-toe photo in fitted athletic clothing so shoulder, waist, chest/bust, and thigh geometry can be measured.
                  </p>
                </div>

                <div className="mt-5 rounded-lg border border-sky-500/25 bg-[#090D1A] p-4">
                  <div className="flex items-start gap-3">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#00D4FF]" />
                    <div className="text-xs leading-relaxed text-slate-300">
                      <span className="font-semibold text-white">
                        Strict Fitted-Attire Requirement:
                      </span>{' '}
                      Wear compression wear, fitted tank tops, sports bras, leggings, or athletic shorts. Photos showing baggy hoodies, oversized tees, jackets, coats, or loose sweatpants will be rejected automatically.
                    </div>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) handleFileUpload(file);
                  }}
                />

                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isAnalyzing}
                    className="flex w-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-[#070B16] px-6 py-10 text-center transition-colors hover:border-[#00D4FF] hover:bg-[#0F172A] disabled:opacity-60"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="h-8 w-8 animate-spin text-[#00D4FF]" />
                        <p className="mt-3 text-sm font-semibold text-white">
                          Analyzing clothing fit &amp; body proportions...
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          Checking silhouette visibility and measuring frame ratios
                        </p>
                      </>
                    ) : (
                      <>
                        <Upload className="h-8 w-8 text-[#00D4FF]" />
                        <p className="mt-3 text-sm font-semibold text-white">
                          {previewDataUrl
                            ? 'Upload a different full-body photo'
                            : 'Click to upload your full-body photo'}
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          JPEG, PNG, or WebP · Good lighting · Neutral standing posture
                        </p>
                      </>
                    )}
                  </button>
                </div>

                {scanApiError && (
                  <div className="mt-5 rounded-lg border border-red-500/40 bg-red-950/40 p-4">
                    <div className="flex items-start gap-3">
                      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
                      <div>
                        <h4 className="text-sm font-semibold text-red-200">
                          Scan Error
                        </h4>
                        <p className="mt-1 text-xs text-red-300">{scanApiError}</p>
                      </div>
                    </div>
                  </div>
                )}

                {scanResult && !scanResult.accepted && (
                  <div className="mt-5 rounded-lg border border-red-500/50 bg-red-950/45 p-4">
                    <div className="flex items-start gap-3">
                      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
                      <div className="space-y-2">
                        <h4 className="text-sm font-bold text-red-200">
                          Photo Rejected — {!scanResult.isFittedClothing ? 'Baggy / Loose Clothing Detected' : 'Full Body Not Clear'}
                        </h4>
                        <p className="text-xs leading-relaxed text-red-200/90">
                          {scanResult.rejectionReason}
                        </p>
                        <p className="text-xs text-red-300">
                          Detected attire note: {scanResult.clothingFeedback}
                        </p>
                        <div className="pt-1 flex flex-wrap gap-3">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="h-9 rounded-lg bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-500 whitespace-nowrap"
                          >
                            Upload Fitted Photo
                          </button>
                          <button
                            type="button"
                            onClick={() => setAssessmentMethod('manual')}
                            className="h-9 rounded-lg border border-red-400/50 bg-slate-900 px-3.5 text-xs font-semibold text-red-200 hover:bg-slate-800 whitespace-nowrap"
                          >
                            Switch to Manual Proportions
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {scanResult && scanResult.accepted && (
                  <div className="mt-5 rounded-lg border border-[#00D4FF]/40 bg-[#00D4FF]/10 p-4">
                    <div className="flex items-start gap-3">
                      <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#00D4FF]" />
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-sky-200">
                          <span className="font-bold text-white text-sm">
                            Scan Accepted · {scanResult.estimatedBodyType}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-200">
                          {scanResult.postureSummary}
                        </p>
                        <p className="text-xs text-[#00D4FF]">
                          Focus areas: {scanResult.recommendedFocusAreas.join(' · ')}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-6 flex flex-col justify-between lg:col-span-5">
                <div>
                  <h3 className="text-lg font-bold text-white">
                    Scan Preview &amp; Frame Map
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Your photo is analyzed strictly on-demand and never stored publicly.
                  </p>
                </div>

                <div className="my-5 grid grid-cols-2 gap-4 items-center">
                  <div className="aspect-[3/4] overflow-hidden rounded-lg border border-slate-800 bg-[#070B16] flex items-center justify-center">
                    {previewDataUrl ? (
                      <img
                        src={previewDataUrl}
                        alt="Uploaded body scan preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="p-4 text-center text-xs text-slate-500">
                        No photo uploaded yet
                      </div>
                    )}
                  </div>
                  <div className="aspect-[3/4] rounded-lg border border-slate-800 bg-[#070B16] p-3 flex flex-col items-center justify-center">
                    <BodySilhouette
                      proportions={proportions}
                      gender={gender}
                      accent={scanResult?.accepted ? 'orange' : 'blue'}
                      className="h-52 w-full"
                    />
                  </div>
                </div>

                <div className="border-t border-slate-800 pt-4 text-xs text-slate-300">
                  <div className="grid grid-cols-2 gap-y-1.5 font-mono tabular-nums">
                    <span>Shoulders: {proportions.shoulders.replace('_', ' ')}</span>
                    <span>Chest/Bust: {proportions.chestBust}</span>
                    <span>Waist: {proportions.waist}</span>
                    <span>Hips: {proportions.hips}</span>
                    <span>Thighs: {proportions.thighs}</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
              <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-6 sm:p-8 lg:col-span-8 space-y-6">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-white">
                    Manual Body Proportion Selector
                  </h2>
                  <p className="mt-1 text-sm text-slate-300">
                    Skip the photo and select your current proportions across shoulders, chest/bust, waist, hips, and thighs.
                  </p>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-300">
                    Shoulder Width
                  </span>
                  <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {SHOULDER_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setProportions((p) => ({ ...p, shoulders: opt.value }))}
                        className={`rounded-lg border p-3 text-left transition-colors ${
                          proportions.shoulders === opt.value
                            ? 'border-[#00D4FF] bg-[#00D4FF]/12 text-white shadow-[0_0_14px_rgba(0,212,255,0.18)]'
                            : 'border-slate-800 bg-[#0F172A] text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-sm font-semibold">{opt.label}</div>
                        <div className="mt-0.5 text-xs text-slate-400">{opt.note}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-300">
                    {gender === 'female' ? 'Bust & Upper Torso' : 'Chest & Ribcage'}
                  </span>
                  <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {CHEST_BUST_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setProportions((p) => ({ ...p, chestBust: opt.value }))}
                        className={`rounded-lg border p-3 text-left transition-colors ${
                          proportions.chestBust === opt.value
                            ? 'border-[#00D4FF] bg-[#00D4FF]/12 text-white shadow-[0_0_14px_rgba(0,212,255,0.18)]'
                            : 'border-slate-800 bg-[#0F172A] text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-sm font-semibold">{opt.label}</div>
                        <div className="mt-0.5 text-xs text-slate-400">{opt.note}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-300">
                    Waist &amp; Midsection
                  </span>
                  <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {WAIST_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setProportions((p) => ({ ...p, waist: opt.value }))}
                        className={`rounded-lg border p-3 text-left transition-colors ${
                          proportions.waist === opt.value
                            ? 'border-[#00D4FF] bg-[#00D4FF]/12 text-white shadow-[0_0_14px_rgba(0,212,255,0.18)]'
                            : 'border-slate-800 bg-[#0F172A] text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-sm font-semibold">{opt.label}</div>
                        <div className="mt-0.5 text-xs text-slate-400">{opt.note}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <div>
                    <span className="block text-xs font-semibold text-slate-300">
                      Hip Structure
                    </span>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {HIP_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setProportions((p) => ({ ...p, hips: opt.value }))}
                          className={`rounded-lg border p-2.5 text-left transition-colors ${
                            proportions.hips === opt.value
                              ? 'border-[#00D4FF] bg-[#00D4FF]/12 text-white'
                              : 'border-slate-800 bg-[#0F172A] text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="text-xs font-semibold">{opt.label}</div>
                          <div className="mt-0.5 text-[11px] text-slate-400">{opt.note}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-slate-300">
                      Thigh Build
                    </span>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {THIGH_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setProportions((p) => ({ ...p, thighs: opt.value }))}
                          className={`rounded-lg border p-2.5 text-left transition-colors ${
                            proportions.thighs === opt.value
                              ? 'border-[#00D4FF] bg-[#00D4FF]/12 text-white'
                              : 'border-slate-800 bg-[#0F172A] text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="text-xs font-semibold">{opt.label}</div>
                          <div className="mt-0.5 text-[11px] text-slate-400">{opt.note}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-6 flex flex-col justify-between lg:col-span-4">
                <div>
                  <h3 className="text-lg font-bold text-white">
                    Current Frame Model
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Updates live as you adjust each segment.
                  </p>
                </div>

                <div className="my-6 flex items-center justify-center rounded-lg border border-slate-800 bg-[#070B16] py-6">
                  <BodySilhouette
                    proportions={proportions}
                    gender={gender}
                    accent="orange"
                    className="h-72 w-48"
                  />
                </div>

                <div className="space-y-1.5 border-t border-slate-800 pt-4 text-xs text-slate-400 font-mono tabular-nums">
                  <div className="flex justify-between">
                    <span>Shoulders</span>
                    <span className="font-semibold text-[#00D4FF]">{proportions.shoulders.replace('_', ' ')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Chest / Bust</span>
                    <span className="font-semibold text-[#00D4FF]">{proportions.chestBust}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Waist</span>
                    <span className="font-semibold text-[#00D4FF]">{proportions.waist}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Hips</span>
                    <span className="font-semibold text-[#00D4FF]">{proportions.hips}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Thighs</span>
                    <span className="font-semibold text-[#00D4FF]">{proportions.thighs}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-6">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-slate-700 bg-[#0F172A] px-5 text-sm font-semibold text-slate-200 hover:border-slate-500 hover:text-white whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <div className="flex items-center gap-3">
              {!canProceedFromStep2 && (
                <span className="text-xs text-slate-400">
                  Upload a valid fitted photo or switch to Manual Proportions to continue
                </span>
              )}
              <button
                type="button"
                disabled={!canProceedFromStep2}
                onClick={() => setStep(3)}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#FF6B00] px-6 text-sm font-semibold text-white shadow-[0_0_20px_rgba(255,107,0,0.35)] transition-colors hover:bg-[#FF7E1A] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                Choose Goal Figure
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: Goal Figure Selection */}
      {step === 3 && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-6 sm:p-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">
                  Target Transformation &amp; Ideal Body Figure
                </h2>
                <p className="mt-1 text-sm text-slate-300">
                  Select whether you want to lose fat or build muscle mass, then pick the physique image that matches your ideal target.
                </p>
              </div>

              <div className="inline-flex rounded-lg border border-slate-800 bg-[#070B16] p-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleGoalChange('lose_fat')}
                  className={`inline-flex h-10 items-center gap-2 rounded-md px-4 text-sm font-semibold transition-all whitespace-nowrap ${
                    goal === 'lose_fat'
                      ? 'bg-[#FF6B00] text-white shadow-[0_0_16px_rgba(255,107,0,0.4)]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Flame className="h-4 w-4" />
                  Lose Fat &amp; Lean Out
                </button>
                <button
                  type="button"
                  onClick={() => handleGoalChange('gain_muscle')}
                  className={`inline-flex h-10 items-center gap-2 rounded-md px-4 text-sm font-semibold transition-all whitespace-nowrap ${
                    goal === 'gain_muscle'
                      ? 'bg-[#0EA5E9] text-white shadow-[0_0_16px_rgba(14,165,233,0.4)]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Zap className="h-4 w-4" />
                  Gain Muscle &amp; Mass
                </button>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2">
              {visibleGoalFigures.map((fig) => {
                const isSelected = fig.id === selectedGoalFigure.id;
                const imgError = failedImages[fig.id];
                return (
                  <button
                    key={fig.id}
                    type="button"
                    onClick={() => setGoalFigureId(fig.id)}
                    className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-all sm:flex-row ${
                      isSelected
                        ? 'border-[#FF6B00] bg-[#FF6B00]/10 ring-2 ring-[#FF6B00]/30 shadow-[0_0_24px_rgba(255,107,0,0.18)]'
                        : 'border-slate-800 bg-[#0F172A] hover:border-sky-500/50'
                    }`}
                  >
                    <div className="relative aspect-[3/4] w-full shrink-0 overflow-hidden bg-[#070B16] sm:w-44">
                      {fig.imageUrl && !imgError ? (
                        <img
                          src={fig.imageUrl}
                          alt={`${fig.title} target physique`}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [fig.id]: true }))
                          }
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-[#070B16] p-4">
                          <BodySilhouette
                            proportions={fig.silhouettePreset}
                            gender={fig.genderGroup === 'female' ? 'female' : 'male'}
                            accent={isSelected ? 'orange' : 'blue'}
                            className="h-48 w-36"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-5">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#00D4FF] tabular-nums">
                            {fig.goal === 'lose_fat' ? 'Fat Loss Protocol' : 'Hypertrophy Protocol'} · {fig.targetBodyFatRange}
                          </span>
                          {isSelected && (
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#FF6B00] text-white">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                        <h3 className="mt-2 text-xl font-bold text-white">
                          {fig.title}
                        </h3>
                        <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                          {fig.subtitle}
                        </p>
                      </div>

                      <div className="mt-4 border-t border-slate-800 pt-3 text-xs text-slate-400">
                        {fig.trainingEmphasis}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 pt-6">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-slate-700 bg-[#0F172A] px-5 text-sm font-semibold text-slate-200 hover:border-slate-500 hover:text-white whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <button
              type="button"
              onClick={() => setStep(4)}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#FF6B00] px-6 text-sm font-semibold text-white shadow-[0_0_20px_rgba(255,107,0,0.35)] transition-colors hover:bg-[#FF7E1A] whitespace-nowrap"
            >
              Set Environment, Schedule &amp; Diet
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Gym vs At-Home Environment, Training Days & Dietary Preferences */}
      {step === 4 && (
        <div className="space-y-6">
          {/* Training Environment Selector (Gym vs At Home) */}
          <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-6 sm:p-8">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-semibold text-[#00D4FF]">
                  Training Location
                </p>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
                  Where will you do your workouts?
                </h2>
                <p className="mt-1 text-sm text-slate-300">
                  We will customize every exercise in your program specifically for commercial gym equipment or zero-machine at-home training.
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setTrainingEnvironment('gym')}
                className={`flex items-start gap-4 rounded-xl border p-5 text-left transition-all ${
                  trainingEnvironment === 'gym'
                    ? 'border-[#00D4FF] bg-[#00D4FF]/12 ring-2 ring-[#00D4FF]/25 shadow-[0_0_22px_rgba(0,212,255,0.2)]'
                    : 'border-slate-800 bg-[#0F172A] hover:border-slate-600'
                }`}
              >
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${
                    trainingEnvironment === 'gym'
                      ? 'bg-[#00D4FF] text-[#050811]'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  <Building2 className="h-5 w-5" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base font-bold text-white">
                      Gym Workouts
                    </span>
                    {trainingEnvironment === 'gym' && (
                      <Check className="h-4 w-4 text-[#00D4FF]" />
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    Barbells, squat racks, cable stacks, dumbbells, lat pulldowns, stairmasters, and incline treadmills.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTrainingEnvironment('home')}
                className={`flex items-start gap-4 rounded-xl border p-5 text-left transition-all ${
                  trainingEnvironment === 'home'
                    ? 'border-[#FF6B00] bg-[#FF6B00]/12 ring-2 ring-[#FF6B00]/25 shadow-[0_0_22px_rgba(255,107,0,0.2)]'
                    : 'border-slate-800 bg-[#0F172A] hover:border-slate-600'
                }`}
              >
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${
                    trainingEnvironment === 'home'
                      ? 'bg-[#FF6B00] text-white'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  <Home className="h-5 w-5" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base font-bold text-white">
                      At-Home Workouts
                    </span>
                    {trainingEnvironment === 'home' && (
                      <Check className="h-4 w-4 text-[#FF6B00]" />
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    Bodyweight calisthenics, plyometrics, HIIT floor drills, tempo push-ups, split squats, and zero-machine training.
                  </p>
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Training Days & Time */}
            <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-6 sm:p-8 lg:col-span-6 space-y-6">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">
                  Weekly Training Schedule
                </h2>
                <p className="mt-1 text-sm text-slate-300">
                  Select the exact days you plan to exercise. Your splits and Google Calendar events will align to these days.
                </p>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-300">
                  Active Workout Days ({trainingDays.length} days / week)
                </span>
                <div className="mt-2.5 grid grid-cols-7 gap-2">
                  {DAYS_OF_WEEK.map((d) => {
                    const active = trainingDays.includes(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => toggleTrainingDay(d.key)}
                        className={`h-12 rounded-lg border text-xs font-semibold transition-all ${
                          active
                            ? 'border-[#FF6B00] bg-[#FF6B00] text-white shadow-[0_0_14px_rgba(255,107,0,0.35)]'
                            : 'border-slate-800 bg-[#0F172A] text-slate-400 hover:border-sky-500/50 hover:text-white'
                        }`}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="preferred-time"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Preferred Workout Time
                  </label>
                  <input
                    id="preferred-time"
                    type="time"
                    value={preferredTime}
                    onChange={(e) => setPreferredTime(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-700 bg-[#070B16] px-3 font-mono text-sm text-white tabular-nums focus:border-[#00D4FF] focus:outline-none focus:ring-2 focus:ring-[#00D4FF]/25"
                  />
                </div>
                <div>
                  <span className="block text-xs font-semibold text-slate-300">
                    Session Duration
                  </span>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {[45, 60, 75].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => setSessionDuration(mins)}
                        className={`h-11 rounded-lg border font-mono text-xs font-semibold tabular-nums transition-colors ${
                          sessionDuration === mins
                            ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-[#00D4FF]'
                            : 'border-slate-800 bg-[#0F172A] text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        {mins}m
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Diet & Nutrition Preferences */}
            <div className="rounded-xl border border-slate-800 bg-[#0B1120] p-6 sm:p-8 lg:col-span-6 space-y-6">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">
                  Nutrition &amp; Diet Preferences
                </h2>
                <p className="mt-1 text-sm text-slate-300">
                  Choose your preferred eating style so daily macro meals support {goal === 'lose_fat' ? 'sustainable fat loss' : 'lean muscle hypertrophy'}.
                </p>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-300">
                  Dietary Style
                </span>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {DIET_PREFERENCES.map((diet) => (
                    <button
                      key={diet}
                      type="button"
                      onClick={() => setDietPreference(diet)}
                      className={`h-11 rounded-lg border px-3 text-left text-xs font-semibold transition-colors truncate ${
                        dietPreference === diet
                          ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-white'
                          : 'border-slate-800 bg-[#0F172A] text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {diet}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="allergies-input"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Allergies or Excluded Foods
                  </label>
                  <input
                    id="allergies-input"
                    type="text"
                    value={allergies}
                    onChange={(e) => setAllergies(e.target.value)}
                    placeholder="e.g., peanuts, dairy, shellfish"
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-700 bg-[#070B16] px-3 text-sm text-white placeholder:text-slate-500 focus:border-[#00D4FF] focus:outline-none focus:ring-2 focus:ring-[#00D4FF]/25"
                  />
                </div>
                <div>
                  <span className="block text-xs font-semibold text-slate-300">
                    Meals per Day
                  </span>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {[3, 4, 5].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setMealsPerDay(count)}
                        className={`h-11 rounded-lg border font-mono text-xs font-semibold tabular-nums transition-colors ${
                          mealsPerDay === count
                            ? 'border-[#00D4FF] bg-[#00D4FF]/15 text-[#00D4FF]'
                            : 'border-slate-800 bg-[#0F172A] text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        {count} Meals
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {planError && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/40 p-4 text-sm text-red-200">
              {planError}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-800 pt-6">
            <button
              type="button"
              onClick={() => setStep(3)}
              disabled={isGeneratingPlan}
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-slate-700 bg-[#0F172A] px-5 text-sm font-semibold text-slate-200 hover:border-slate-500 hover:text-white disabled:opacity-50 whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <button
              type="button"
              onClick={handleFinish}
              disabled={isGeneratingPlan}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#FF6B00] px-6 text-sm font-semibold text-white shadow-[0_0_22px_rgba(255,107,0,0.4)] transition-colors hover:bg-[#FF7E1A] disabled:opacity-70 whitespace-nowrap"
            >
              {isGeneratingPlan ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Building Your {trainingEnvironment === 'home' ? 'At-Home' : 'Gym'} Program...
                </>
              ) : (
                <>
                  Generate {trainingEnvironment === 'home' ? 'At-Home' : 'Gym'} Training &amp; Diet Plan
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
