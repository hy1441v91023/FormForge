export type Gender = 'male' | 'female' | 'other';

export type FitnessGoal = 'lose_fat' | 'gain_muscle';

export type TrainingEnvironment = 'gym' | 'home';

export type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export type ShoulderOption = 'narrow' | 'balanced' | 'broad' | 'very_broad';
export type ChestBustOption = 'slim' | 'average' | 'full' | 'broad';
export type WaistOption = 'narrow' | 'athletic' | 'average' | 'wide';
export type HipOption = 'narrow' | 'balanced' | 'wide';
export type ThighOption = 'lean' | 'athletic' | 'muscular' | 'full';

export interface BodyProportions {
  shoulders: ShoulderOption;
  chestBust: ChestBustOption;
  waist: WaistOption;
  hips: HipOption;
  thighs: ThighOption;
}

export interface BodyScanResult {
  accepted: boolean;
  modelUsed?: string;
  isPersonFullBody: boolean;
  isFittedClothing: boolean;
  rejectionReason: string;
  clothingFeedback: string;
  estimatedBodyType: string;
  postureSummary: string;
  proportions: BodyProportions;
  recommendedFocusAreas: string[];
}

export interface GoalFigureOption {
  id: string;
  title: string;
  subtitle: string;
  goal: FitnessGoal;
  genderGroup: 'male' | 'female' | 'all';
  imageUrl?: string;
  silhouettePreset: BodyProportions;
  trainingEmphasis: string;
  targetBodyFatRange: string;
}

export interface ExerciseItem {
  id: string;
  name: string;
  category: string;
  targetMuscle: string;
  sets: string;
  repsOrDuration: string;
  restSeconds: number;
  coachingCue: string;
}

export interface WorkoutDayPlan {
  day: DayOfWeek;
  focus: string;
  isRestDay: boolean;
  durationMinutes: number;
  estimatedCaloriesBurn: number;
  exercises: ExerciseItem[];
}

export interface NutritionTargets {
  dailyCalories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatsGrams: number;
  waterLiters: number;
  strategyNote: string;
}

export interface MealItem {
  id: string;
  slot: string;
  title: string;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatsGrams: number;
  ingredients: string[];
  prepNotes: string;
}

export interface GeneratedFitnessPlan {
  programTitle: string;
  programRationale: string;
  weeklySchedule: WorkoutDayPlan[];
  nutritionTargets: NutritionTargets;
  dailyMeals: MealItem[];
}

export interface UserProfile {
  email: string;
  gender: Gender;
  age: number;
  heightCm: number;
  weightKg: number;
  assessmentMethod: 'scan' | 'manual';
  proportions: BodyProportions;
  scanResult?: BodyScanResult | null;
  goal: FitnessGoal;
  goalFigureId: string;
  goalFigureTitle: string;
  trainingEnvironment: TrainingEnvironment;
  trainingDays: DayOfWeek[];
  preferredTime: string;
  sessionDuration: number;
  dietPreference: string;
  allergies: string;
  mealsPerDay: number;
}

export interface WorkoutProgressLog {
  completedExerciseIds: Record<string, boolean>;
  completedDays: Record<DayOfWeek, boolean>;
  exerciseWeights: Record<string, string>;
}
