import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '15mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getErrorStatus(err: unknown): number | undefined {
  return (
    (err as { status?: number; code?: number })?.status ??
    (err as { code?: number })?.code
  );
}

function isModelFallbackEligible(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  const status = getErrorStatus(err);
  return (
    status === 429 ||
    status === 403 ||
    status === 404 ||
    status === 503 ||
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('NOT_FOUND') ||
    message.includes('UNAVAILABLE') ||
    message.includes('quota') ||
    message.includes('billing') ||
    message.includes('paid')
  );
}

function isTransientRetryableError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  const status = getErrorStatus(err);
  return (
    status === 503 ||
    status === 500 ||
    status === 429 ||
    message.includes('UNAVAILABLE') ||
    message.includes('high demand') ||
    message.includes('overloaded') ||
    message.includes('ETIMEDOUT') ||
    message.includes('ECONNRESET')
  );
}

function extractReadableError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err || fallback);
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string }; message?: string };
    if (parsed?.error?.message) return parsed.error.message;
    if (parsed?.message) return parsed.message;
  } catch {
    // Not a JSON string
  }
  return raw || fallback;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function generateWithFallbackAndRetry(
  ai: GoogleGenAI,
  params: {
    models: string[];
    contents: unknown;
    responseSchema: Record<string, unknown>;
  }
) {
  let lastError: unknown;

  for (const model of params.models) {
    const isPaidOnly = model === 'gemini-4-neon';
    const maxAttempts = isPaidOnly ? 1 : 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const config: Record<string, unknown> = {
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        };
        if (model === 'gemini-4-hydrogen' || model === 'gemini-4-neon') {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }

        const response = await ai.models.generateContent({
          model,
          contents: params.contents as Parameters<typeof ai.models.generateContent>[0]['contents'],
          config,
        });

        return { response, modelUsed: model };
      } catch (err) {
        lastError = err;
        console.warn(
          `[Gemini] model=${model} attempt=${attempt}/${maxAttempts} failed:`,
          extractReadableError(err, 'Unknown error')
        );

        if (isPaidOnly && isModelFallbackEligible(err)) {
          break;
        }

        if (attempt < maxAttempts && isTransientRetryableError(err)) {
          await sleep(700 * attempt);
          continue;
        }

        if (isModelFallbackEligible(err) || isTransientRetryableError(err)) {
          break;
        }

        throw err;
      }
    }
  }

  throw lastError;
}

function parseGeminiJson<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const stripped = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(stripped) as T;
}

const VALID_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
type ValidDay = (typeof VALID_DAYS)[number];

function normalizeDay(day: string | undefined, fallbackIdx: number): ValidDay {
  if (!day) return VALID_DAYS[fallbackIdx % 7];
  const lower = day.trim().toLowerCase();
  const match = VALID_DAYS.find(
    (d) => lower === d.toLowerCase() || lower.startsWith(d.toLowerCase())
  );
  return match ?? VALID_DAYS[fallbackIdx % 7];
}

function normalizeProportionValue<T extends string>(
  val: string | undefined,
  allowed: readonly T[],
  fallback: T
): T {
  if (!val) return fallback;
  const cleaned = val.trim().toLowerCase().replace(/[\s-]+/g, '_');
  const found = allowed.find((opt) => opt === cleaned);
  return found ?? fallback;
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post('/api/analyze-body', async (req: Request, res: Response) => {
  try {
    const { imageBase64, mimeType, gender } = req.body as {
      imageBase64?: string;
      mimeType?: string;
      gender?: string;
    };

    if (!imageBase64 || !mimeType) {
      res.status(400).json({ error: 'Image data and MIME type are required.' });
      return;
    }

    const ai = getGeminiClient();
    const cleanedBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;

    const prompt = `You are a strict computer-vision physique and posture assessment coach for a fitness training platform.
Analyze the uploaded photo for a user identifying as "${gender || 'unspecified'}".

CRITICAL VALIDATION RULES:
1. Full Body Check (isPersonFullBody): Determine if the image shows a clear full-body (or head-to-mid-calf/ankle) view of a single human standing upright so shoulder, chest/bust, waist, hip, and thigh proportions can be measured. If it is a close-up face selfie, non-human object, heavily cropped torso, or blurry/dark silhouette, set isPersonFullBody to false.
2. Fitted Clothing Check (isFittedClothing): You MUST strictly reject baggy, loose, oversized, or layered outer clothing!
   - ACCEPT ONLY: Fitted athletic wear (compression shirts, fitted tees, tank tops, sports bras, fitted leggings, athletic shorts, swimwear) where shoulder width, waist taper, hip line, and thigh build are clearly visible.
   - REJECT (set isFittedClothing = false): Baggy hoodies, oversized sweatshirts, winter coats, jackets, loose boxy t-shirts that hide the waist, wide-leg sweatpants, baggy cargo pants, or robes.
3. If either isPersonFullBody is false OR isFittedClothing is false, provide a clear, specific rejectionReason telling the user exactly what garment or framing issue was detected and what to wear/adjust instead.
4. Only when BOTH isPersonFullBody and isFittedClothing are true, assess their current proportions accurately into these exact discrete categories:
   - shoulders: "narrow" | "balanced" | "broad" | "very_broad"
   - chestBust: "slim" | "average" | "full" | "broad"
   - waist: "narrow" | "athletic" | "average" | "wide"
   - hips: "narrow" | "balanced" | "wide"
   - thighs: "lean" | "athletic" | "muscular" | "full"
   Also provide estimatedBodyType, postureSummary, clothingFeedback, and 3 concrete recommendedFocusAreas for training.`;

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        isPersonFullBody: { type: Type.BOOLEAN },
        isFittedClothing: { type: Type.BOOLEAN },
        rejectionReason: { type: Type.STRING },
        clothingFeedback: { type: Type.STRING },
        estimatedBodyType: { type: Type.STRING },
        postureSummary: { type: Type.STRING },
        proportions: {
          type: Type.OBJECT,
          properties: {
            shoulders: {
              type: Type.STRING,
              enum: ['narrow', 'balanced', 'broad', 'very_broad'],
            },
            chestBust: {
              type: Type.STRING,
              enum: ['slim', 'average', 'full', 'broad'],
            },
            waist: {
              type: Type.STRING,
              enum: ['narrow', 'athletic', 'average', 'wide'],
            },
            hips: {
              type: Type.STRING,
              enum: ['narrow', 'balanced', 'wide'],
            },
            thighs: {
              type: Type.STRING,
              enum: ['lean', 'athletic', 'muscular', 'full'],
            },
          },
          required: ['shoulders', 'chestBust', 'waist', 'hips', 'thighs'],
        },
        recommendedFocusAreas: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: [
        'isPersonFullBody',
        'isFittedClothing',
        'rejectionReason',
        'clothingFeedback',
        'estimatedBodyType',
        'postureSummary',
        'proportions',
        'recommendedFocusAreas',
      ],
    };

    const contents = {
      parts: [
        {
          inlineData: {
            mimeType,
            data: cleanedBase64,
          },
        },
        { text: prompt },
      ],
    };

    const { response, modelUsed } = await generateWithFallbackAndRetry(ai, {
      models: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
      contents,
      responseSchema,
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new Error('Empty response received from Gemini image analyzer.');
    }

    const parsed = parseGeminiJson<{
      isPersonFullBody: boolean;
      isFittedClothing: boolean;
      rejectionReason: string;
      clothingFeedback: string;
      estimatedBodyType: string;
      postureSummary: string;
      proportions?: Record<string, string>;
      recommendedFocusAreas?: string[];
    }>(rawText);

    const accepted = Boolean(parsed.isPersonFullBody && parsed.isFittedClothing);
    const normalizedProportions = {
      shoulders: normalizeProportionValue(
        parsed.proportions?.shoulders,
        ['narrow', 'balanced', 'broad', 'very_broad'] as const,
        'balanced'
      ),
      chestBust: normalizeProportionValue(
        parsed.proportions?.chestBust,
        ['slim', 'average', 'full', 'broad'] as const,
        'average'
      ),
      waist: normalizeProportionValue(
        parsed.proportions?.waist,
        ['narrow', 'athletic', 'average', 'wide'] as const,
        'average'
      ),
      hips: normalizeProportionValue(
        parsed.proportions?.hips,
        ['narrow', 'balanced', 'wide'] as const,
        'balanced'
      ),
      thighs: normalizeProportionValue(
        parsed.proportions?.thighs,
        ['lean', 'athletic', 'muscular', 'full'] as const,
        'athletic'
      ),
    };

    res.json({
      accepted,
      modelUsed,
      isPersonFullBody: Boolean(parsed.isPersonFullBody),
      isFittedClothing: Boolean(parsed.isFittedClothing),
      rejectionReason: parsed.rejectionReason || '',
      clothingFeedback: parsed.clothingFeedback || '',
      estimatedBodyType: parsed.estimatedBodyType || 'Balanced Frame',
      postureSummary: parsed.postureSummary || '',
      proportions: normalizedProportions,
      recommendedFocusAreas: Array.isArray(parsed.recommendedFocusAreas)
        ? parsed.recommendedFocusAreas
        : [],
    });
  } catch (error) {
    console.error('Body analysis error:', error);
    const message = extractReadableError(error, 'Failed to analyze body image.');
    res.status(500).json({ error: message });
  }
});

app.post('/api/generate-plan', async (req: Request, res: Response) => {
  try {
    const {
      gender = 'other',
      age = 26,
      heightCm = 175,
      weightKg = 74,
      proportions,
      scanSummary,
      goal,
      goalFigureTitle = 'Target Physique',
      trainingEnvironment = 'gym',
      trainingDays,
      sessionDuration = 60,
      dietPreference = 'Balanced High-Protein (Omnivore)',
      allergies = '',
      mealsPerDay = 4,
    } = req.body;

    if (!proportions || !goal) {
      res.status(400).json({ error: 'Body proportions and fitness goal are required.' });
      return;
    }

    if (!trainingDays || !Array.isArray(trainingDays) || trainingDays.length === 0) {
      res.status(400).json({ error: 'Please select at least one training day.' });
      return;
    }

    const ai = getGeminiClient();
    const isHomeWorkout = trainingEnvironment === 'home';

    const prompt = `Design a precision weekly fitness training program and daily nutrition plan.
User Profile:
- Gender: ${gender}
- Age: ${age}
- Height: ${heightCm} cm, Weight: ${weightKg} kg
- Body Structure Proportions: Shoulders=${proportions.shoulders}, Chest/Bust=${proportions.chestBust}, Waist=${proportions.waist}, Hips=${proportions.hips}, Thighs=${proportions.thighs}
${scanSummary ? `- Vision Scan Notes: ${scanSummary}` : ''}
- Primary Fitness Goal: ${goal === 'lose_fat' ? 'Lose Fat & Lean Out (caloric deficit, metabolic conditioning, HIIT cardio + resistance maintenance)' : 'Gain Muscle & Build Mass (caloric surplus, progressive overload hypertrophy splits, compound lifts)'}
- Target Goal Figure: ${goalFigureTitle}
- Workout Environment: ${isHomeWorkout ? 'AT HOME (strictly bodyweight, calisthenics, floor/wall drills, stair/backpack/resistance-band movements — DO NOT suggest barbells, cable machines, leg presses, treadmills, or commercial gym machines)' : 'COMMERCIAL GYM (full barbell, squat rack, dumbbell, cable stack, machine, and cardio machine equipment)'}
- Selected Workout Days: ${trainingDays.join(', ')} (Total ${trainingDays.length} days/week)
- Session Duration: ${sessionDuration} minutes
- Dietary Preference: ${dietPreference}
- Allergies / Exclusions: ${allergies || 'None'}
- Daily Meal Structure: ${mealsPerDay} meals per day

REQUIREMENTS:
1. Build a 7-day weeklySchedule array covering Monday through Sunday in exact order using short day keys: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].
2. For days IN [${trainingDays.join(', ')}], set isRestDay=false and populate 5-6 specific exercises strictly matched to BOTH their goal AND their "${isHomeWorkout ? 'At Home' : 'Gym'}" environment:
   - ${isHomeWorkout
      ? 'At-Home Exercises: e.g., if Lose Fat -> burpees, high knees, mountain climbers, jump squats, plank jacks, shadowboxing circuits; if Gain Muscle -> tempo push-ups, pike push-ups, Bulgarian split squats, single-leg glute bridges, towel/doorway/backpack rows, slow-eccentric pistol progressions and dips.'
      : 'Gym Exercises: e.g., if Lose Fat -> incline treadmill sprints, rowing ergometer intervals, stairmaster climb, kettlebell complexes, cable/barbell metabolic circuits; if Gain Muscle -> barbell bench press, back squats, Romanian deadlifts, overhead press, lat pulldowns, cable flyes, and targeted volume for their body proportions.'}
3. For days NOT in [${trainingDays.join(', ')}], set isRestDay=true with 1-2 light active recovery mobility tasks (e.g. 20 min walk, foam rolling/stretching) and estimatedCaloriesBurn around 150.
4. Provide realistic calorie and macro targets (dailyCalories, proteinGrams, carbsGrams, fatsGrams, waterLiters) mathematically consistent with their weight and goal.
5. Provide exactly ${mealsPerDay} concrete meals in dailyMeals matching "${dietPreference}" and excluding "${allergies || 'none'}", with accurate macro totals.`;

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        programTitle: { type: Type.STRING },
        programRationale: { type: Type.STRING },
        weeklySchedule: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              day: {
                type: Type.STRING,
                enum: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
              },
              focus: { type: Type.STRING },
              isRestDay: { type: Type.BOOLEAN },
              durationMinutes: { type: Type.INTEGER },
              estimatedCaloriesBurn: { type: Type.INTEGER },
              exercises: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    name: { type: Type.STRING },
                    category: { type: Type.STRING },
                    targetMuscle: { type: Type.STRING },
                    sets: { type: Type.STRING },
                    repsOrDuration: { type: Type.STRING },
                    restSeconds: { type: Type.INTEGER },
                    coachingCue: { type: Type.STRING },
                  },
                  required: [
                    'id',
                    'name',
                    'category',
                    'targetMuscle',
                    'sets',
                    'repsOrDuration',
                    'restSeconds',
                    'coachingCue',
                  ],
                },
              },
            },
            required: [
              'day',
              'focus',
              'isRestDay',
              'durationMinutes',
              'estimatedCaloriesBurn',
              'exercises',
            ],
          },
        },
        nutritionTargets: {
          type: Type.OBJECT,
          properties: {
            dailyCalories: { type: Type.INTEGER },
            proteinGrams: { type: Type.INTEGER },
            carbsGrams: { type: Type.INTEGER },
            fatsGrams: { type: Type.INTEGER },
            waterLiters: { type: Type.NUMBER },
            strategyNote: { type: Type.STRING },
          },
          required: [
            'dailyCalories',
            'proteinGrams',
            'carbsGrams',
            'fatsGrams',
            'waterLiters',
            'strategyNote',
          ],
        },
        dailyMeals: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              slot: { type: Type.STRING },
              title: { type: Type.STRING },
              calories: { type: Type.INTEGER },
              proteinGrams: { type: Type.INTEGER },
              carbsGrams: { type: Type.INTEGER },
              fatsGrams: { type: Type.INTEGER },
              ingredients: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              prepNotes: { type: Type.STRING },
            },
            required: [
              'id',
              'slot',
              'title',
              'calories',
              'proteinGrams',
              'carbsGrams',
              'fatsGrams',
              'ingredients',
              'prepNotes',
            ],
          },
        },
      },
      required: ['programTitle', 'programRationale', 'weeklySchedule', 'nutritionTargets', 'dailyMeals'],
    };

    const { response } = await generateWithFallbackAndRetry(ai, {
      models: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
      contents: prompt,
      responseSchema,
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new Error('Empty response received while generating workout & nutrition plan.');
    }

    const parsed = parseGeminiJson<{
      programTitle: string;
      programRationale: string;
      weeklySchedule: Array<{
        day: string;
        focus: string;
        isRestDay: boolean;
        durationMinutes: number;
        estimatedCaloriesBurn: number;
        exercises: Array<Record<string, unknown>>;
      }>;
      nutritionTargets: Record<string, unknown>;
      dailyMeals: Array<Record<string, unknown>>;
    }>(rawText);

    const normalizedSchedule = VALID_DAYS.map((expectedDay, idx) => {
      const found =
        parsed.weeklySchedule?.find(
          (item, itemIdx) => normalizeDay(item.day, itemIdx) === expectedDay
        ) || parsed.weeklySchedule?.[idx];

      if (!found) {
        const isTrainingDay = trainingDays.includes(expectedDay);
        return {
          day: expectedDay,
          focus: isTrainingDay ? 'Full Body Conditioning' : 'Active Recovery',
          isRestDay: !isTrainingDay,
          durationMinutes: isTrainingDay ? sessionDuration : 20,
          estimatedCaloriesBurn: isTrainingDay ? 350 : 120,
          exercises: [],
        };
      }

      return {
        day: expectedDay,
        focus: typeof found.focus === 'string' && found.focus ? found.focus : 'Training Session',
        isRestDay: Boolean(found.isRestDay),
        durationMinutes: Number(found.durationMinutes) || sessionDuration,
        estimatedCaloriesBurn: Number(found.estimatedCaloriesBurn) || 300,
        exercises: Array.isArray(found.exercises)
          ? found.exercises.map((ex, exIdx) => ({
              id: typeof ex.id === 'string' && ex.id ? ex.id : `${expectedDay}_ex_${exIdx}`,
              name: typeof ex.name === 'string' ? ex.name : 'Exercise',
              category: typeof ex.category === 'string' ? ex.category : 'Strength',
              targetMuscle: typeof ex.targetMuscle === 'string' ? ex.targetMuscle : 'Full Body',
              sets: typeof ex.sets === 'string' ? ex.sets : String(ex.sets ?? '3'),
              repsOrDuration:
                typeof ex.repsOrDuration === 'string'
                  ? ex.repsOrDuration
                  : String(ex.repsOrDuration ?? '10-12 reps'),
              restSeconds: Number(ex.restSeconds) || 60,
              coachingCue:
                typeof ex.coachingCue === 'string'
                  ? ex.coachingCue
                  : 'Maintain controlled tempo and full range of motion.',
            }))
          : [],
      };
    });

    const rawTargets = parsed.nutritionTargets || {};
    const normalizedTargets = {
      dailyCalories: Number(rawTargets.dailyCalories) || 2100,
      proteinGrams: Number(rawTargets.proteinGrams) || 150,
      carbsGrams: Number(rawTargets.carbsGrams) || 210,
      fatsGrams: Number(rawTargets.fatsGrams) || 65,
      waterLiters: Number(rawTargets.waterLiters) || 3.0,
      strategyNote:
        typeof rawTargets.strategyNote === 'string'
          ? rawTargets.strategyNote
          : 'Stay consistent with daily protein intake and hydration.',
    };

    const normalizedMeals = (Array.isArray(parsed.dailyMeals) ? parsed.dailyMeals : []).map(
      (meal, idx) => ({
        id:
          typeof meal.id === 'string' && meal.id
            ? `${meal.id}_${idx}`
            : `meal_${Date.now()}_${idx}`,
        slot: typeof meal.slot === 'string' ? meal.slot : `Meal ${idx + 1}`,
        title: typeof meal.title === 'string' ? meal.title : 'Balanced High-Protein Meal',
        calories: Number(meal.calories) || 500,
        proteinGrams: Number(meal.proteinGrams) || 35,
        carbsGrams: Number(meal.carbsGrams) || 50,
        fatsGrams: Number(meal.fatsGrams) || 15,
        ingredients: Array.isArray(meal.ingredients)
          ? meal.ingredients.map((item) => String(item))
          : [],
        prepNotes: typeof meal.prepNotes === 'string' ? meal.prepNotes : '',
      })
    );

    res.json({
      programTitle:
        typeof parsed.programTitle === 'string' && parsed.programTitle
          ? parsed.programTitle
          : `${isHomeWorkout ? 'At-Home' : 'Gym'} Transformation Split`,
      programRationale:
        typeof parsed.programRationale === 'string' ? parsed.programRationale : '',
      weeklySchedule: normalizedSchedule,
      nutritionTargets: normalizedTargets,
      dailyMeals: normalizedMeals,
    });
  } catch (error) {
    console.error('Plan generation error:', error);
    const message = extractReadableError(error, 'Failed to generate training plan.');
    res.status(500).json({ error: message });
  }
});

app.post('/api/swap-meal', async (req: Request, res: Response) => {
  try {
    const { currentMeal, dietPreference, allergies, goal } = req.body;
    if (!currentMeal || !currentMeal.slot) {
      res.status(400).json({ error: 'Current meal details are required to swap.' });
      return;
    }

    const ai = getGeminiClient();

    const prompt = `Generate one distinct replacement meal for the "${currentMeal.slot}" slot.
Current meal to replace: "${currentMeal.title}".
Target Macros: ~${currentMeal.calories} kcal, ${currentMeal.proteinGrams}g protein, ${currentMeal.carbsGrams}g carbs, ${currentMeal.fatsGrams}g fats.
Diet Preference: ${dietPreference}
Allergies/Exclusions: ${allergies || 'None'}
Fitness Goal: ${goal === 'lose_fat' ? 'Fat loss (high satiety, lean protein)' : 'Muscle gain (nutrient-dense, hypertrophy support)'}
Return a completely different dish with exact ingredients and concise prep notes.`;

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        id: { type: Type.STRING },
        slot: { type: Type.STRING },
        title: { type: Type.STRING },
        calories: { type: Type.INTEGER },
        proteinGrams: { type: Type.INTEGER },
        carbsGrams: { type: Type.INTEGER },
        fatsGrams: { type: Type.INTEGER },
        ingredients: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        prepNotes: { type: Type.STRING },
      },
      required: [
        'id',
        'slot',
        'title',
        'calories',
        'proteinGrams',
        'carbsGrams',
        'fatsGrams',
        'ingredients',
        'prepNotes',
      ],
    };

    const { response } = await generateWithFallbackAndRetry(ai, {
      models: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
      contents: prompt,
      responseSchema,
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new Error('Empty response when swapping meal.');
    }

    const parsed = parseGeminiJson<Record<string, unknown>>(rawText);
    res.json({
      ...parsed,
      id: `meal_${Date.now()}`,
      slot: currentMeal.slot,
    });
  } catch (error) {
    console.error('Swap meal error:', error);
    const message = extractReadableError(error, 'Failed to swap meal.');
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FormForge server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
