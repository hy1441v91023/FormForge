import {
  BodyProportions,
  ChestBustOption,
  DayOfWeek,
  GoalFigureOption,
  HipOption,
  ShoulderOption,
  ThighOption,
  WaistOption,
} from '../types/fitness';

export const HERO_GYM_IMAGE = '/src/assets/images/hero_gym_editorial_1796123366981.jpg';
export const NUTRITION_BOWL_IMAGE = '/src/assets/images/nutrition_macro_bowl_1796123368659.jpg';

export const DAYS_OF_WEEK: { key: DayOfWeek; label: string; short: string }[] = [
  { key: 'Mon', label: 'Monday', short: 'Mon' },
  { key: 'Tue', label: 'Tuesday', short: 'Tue' },
  { key: 'Wed', label: 'Wednesday', short: 'Wed' },
  { key: 'Thu', label: 'Thursday', short: 'Thu' },
  { key: 'Fri', label: 'Friday', short: 'Fri' },
  { key: 'Sat', label: 'Saturday', short: 'Sat' },
  { key: 'Sun', label: 'Sunday', short: 'Sun' },
];

export const SHOULDER_OPTIONS: { value: ShoulderOption; label: string; note: string }[] = [
  { value: 'narrow', label: 'Narrow', note: 'Compact clavicles' },
  { value: 'balanced', label: 'Balanced', note: 'Even frame width' },
  { value: 'broad', label: 'Broad', note: 'Wide upper frame' },
  { value: 'very_broad', label: 'Very Broad', note: 'Pronounced V-taper base' },
];

export const CHEST_BUST_OPTIONS: { value: ChestBustOption; label: string; note: string }[] = [
  { value: 'slim', label: 'Slim', note: 'Lean upper torso' },
  { value: 'average', label: 'Average', note: 'Proportional chest' },
  { value: 'full', label: 'Full', note: 'Developed upper torso' },
  { value: 'broad', label: 'Broad', note: 'Thick ribcage & chest' },
];

export const WAIST_OPTIONS: { value: WaistOption; label: string; note: string }[] = [
  { value: 'narrow', label: 'Narrow', note: 'Tight tapered waist' },
  { value: 'athletic', label: 'Athletic', note: 'Firm braced core' },
  { value: 'average', label: 'Average', note: 'Neutral midsection' },
  { value: 'wide', label: 'Wide', note: 'Holding extra midsection mass' },
];

export const HIP_OPTIONS: { value: HipOption; label: string; note: string }[] = [
  { value: 'narrow', label: 'Narrow', note: 'Slim pelvic structure' },
  { value: 'balanced', label: 'Balanced', note: 'Proportional glute/hip line' },
  { value: 'wide', label: 'Wide', note: 'Full lower-frame curve' },
];

export const THIGH_OPTIONS: { value: ThighOption; label: string; note: string }[] = [
  { value: 'lean', label: 'Lean', note: 'Slender leg build' },
  { value: 'athletic', label: 'Athletic', note: 'Toned quads & hamstrings' },
  { value: 'muscular', label: 'Muscular', note: 'Thick developed quads' },
  { value: 'full', label: 'Full', note: 'Heavy lower-body mass' },
];

export const DEFAULT_PROPORTIONS: BodyProportions = {
  shoulders: 'balanced',
  chestBust: 'average',
  waist: 'average',
  hips: 'balanced',
  thighs: 'athletic',
};

export const GOAL_FIGURES: GoalFigureOption[] = [
  {
    id: 'male_lean_shredded',
    title: 'Lean & Defined',
    subtitle: 'Visible core definition, sharp shoulder taper, and low body fat.',
    goal: 'lose_fat',
    genderGroup: 'male',
    imageUrl: '/src/assets/images/goal_male_lean_1796123366374.jpg',
    silhouettePreset: {
      shoulders: 'broad',
      chestBust: 'average',
      waist: 'narrow',
      hips: 'narrow',
      thighs: 'athletic',
    },
    trainingEmphasis: 'HIIT Conditioning · Metabolic Circuits · High-Rep Compound Maintenance',
    targetBodyFatRange: '10% – 13% body fat',
  },
  {
    id: 'male_runner_cut',
    title: 'Endurance Lean',
    subtitle: 'Streamlined, agile frame built for speed, stamina, and leanness.',
    goal: 'lose_fat',
    genderGroup: 'male',
    silhouettePreset: {
      shoulders: 'balanced',
      chestBust: 'slim',
      waist: 'narrow',
      hips: 'narrow',
      thighs: 'lean',
    },
    trainingEmphasis: 'Zone 2 Running · Tempo Intervals · Bodyweight Calisthenics',
    targetBodyFatRange: '9% – 12% body fat',
  },
  {
    id: 'male_hypertrophy_mass',
    title: 'Athletic Hypertrophy',
    subtitle: 'Broad shoulders, dense chest and arms, and strong balanced legs.',
    goal: 'gain_muscle',
    genderGroup: 'male',
    imageUrl: '/src/assets/images/goal_male_muscle_1796123367406.jpg',
    silhouettePreset: {
      shoulders: 'very_broad',
      chestBust: 'broad',
      waist: 'athletic',
      hips: 'balanced',
      thighs: 'muscular',
    },
    trainingEmphasis: 'Progressive Overload · Push/Pull/Legs · Heavy Compound Lifts',
    targetBodyFatRange: '12% – 16% body fat',
  },
  {
    id: 'male_power_frame',
    title: 'Power & Density',
    subtitle: 'Maximum muscular fullness, thick back, and heavy lower-body drive.',
    goal: 'gain_muscle',
    genderGroup: 'male',
    silhouettePreset: {
      shoulders: 'very_broad',
      chestBust: 'full',
      waist: 'athletic',
      hips: 'balanced',
      thighs: 'full',
    },
    trainingEmphasis: 'Barbell Strength · 5x5 Compound Progression · Accessory Volume',
    targetBodyFatRange: '14% – 18% body fat',
  },
  {
    id: 'female_lean_toned',
    title: 'Lean & Toned',
    subtitle: 'Sculpted midsection, defined shoulders, and lean athletic legs.',
    goal: 'lose_fat',
    genderGroup: 'female',
    imageUrl: '/src/assets/images/goal_female_lean_1796123367017.jpg',
    silhouettePreset: {
      shoulders: 'balanced',
      chestBust: 'average',
      waist: 'narrow',
      hips: 'balanced',
      thighs: 'athletic',
    },
    trainingEmphasis: 'Incline Cardio · Full-Body Circuits · Core & Glute Conditioning',
    targetBodyFatRange: '17% – 20% body fat',
  },
  {
    id: 'female_runner_slender',
    title: 'Agile & Slender',
    subtitle: 'Light, conditioned physique focused on fat reduction and endurance.',
    goal: 'lose_fat',
    genderGroup: 'female',
    silhouettePreset: {
      shoulders: 'narrow',
      chestBust: 'slim',
      waist: 'narrow',
      hips: 'narrow',
      thighs: 'lean',
    },
    trainingEmphasis: 'Rowing & Cycling HIIT · Pilates Core · Metabolic Supersets',
    targetBodyFatRange: '16% – 19% body fat',
  },
  {
    id: 'female_strong_sculpted',
    title: 'Strong & Sculpted',
    subtitle: 'Capped shoulders, athletic upper back, and powerful glutes & quads.',
    goal: 'gain_muscle',
    genderGroup: 'female',
    imageUrl: '/src/assets/images/goal_female_muscle_1796123367556.jpg',
    silhouettePreset: {
      shoulders: 'broad',
      chestBust: 'average',
      waist: 'narrow',
      hips: 'wide',
      thighs: 'muscular',
    },
    trainingEmphasis: 'Lower/Upper Split · Hip Thrusts & Squats · Shoulder Hypertrophy',
    targetBodyFatRange: '19% – 23% body fat',
  },
  {
    id: 'female_hourglass_build',
    title: 'Athletic Curves & Strength',
    subtitle: 'Defined upper-body posture paired with glute and lower-body muscle mass.',
    goal: 'gain_muscle',
    genderGroup: 'female',
    silhouettePreset: {
      shoulders: 'balanced',
      chestBust: 'full',
      waist: 'narrow',
      hips: 'wide',
      thighs: 'muscular',
    },
    trainingEmphasis: 'Glute & Hamstring Overload · Back Width · Controlled Tempo Lifts',
    targetBodyFatRange: '20% – 24% body fat',
  },
];

export const DIET_PREFERENCES = [
  'Balanced High-Protein (Omnivore)',
  'High-Protein Vegetarian',
  'Vegan / Plant-Based',
  'Low-Carb / Ketogenic',
  'Mediterranean Athlete',
  'Pescatarian',
];
