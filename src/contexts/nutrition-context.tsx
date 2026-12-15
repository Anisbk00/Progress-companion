"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo, startTransition } from 'react';
import { useSupabaseAuth } from '@/lib/supabase/auth-context';
import {
  type PersonalizedTargets,
  calculatePersonalizedTargets,
  type UserProfileInput,
} from '@/lib/personalized-targets';
import { unifiedDataService } from '@/lib/unified-data-service';
import { apiFetch } from '@/lib/mobile-api';
import { supplementRange } from '@/lib/food-log-helpers';
import { getLocalTodayString, getLocalDayStartISO, getLocalDayEndISO, isoToLocalDateString } from '@/lib/utils';
import { generateTempId } from '@/lib/offline-storage';
import { toast } from '@/hooks/use-toast';
import { contextRegistry, markActionTaken, incrementDataVersion } from './context-registry';
import { toFiniteNumber } from './app-context';

// Re-export types
export type {
  NutritionData,
  FoodLogEntry,
} from './app-context';

import type {
  NutritionData,
  FoodLogEntry,
} from './app-context';

// ═══════════════════════════════════════════════════════════════
// Internal types
// ═══════════════════════════════════════════════════════════════

interface BodyMetricRow {
  id?: string;
  user_id?: string;
  metric_type?: string;
  value: number;
  unit?: string;
  captured_at?: string;
  source?: string;
  notes?: string;
  created_at?: string;
}

interface GoalRow {
  id?: string;
  user_id?: string;
  goal_type?: string;
  goalType?: string;
  target_value?: number;
  targetValue?: number;
  calories_target?: number;
  caloriesTarget?: number;
  protein_target_g?: number;
  proteinTargetG?: number;
  carbs_target_g?: number;
  carbsTargetG?: number;
  fat_target_g?: number;
  fatTargetG?: number;
  water_target_ml?: number;
  waterTargetMl?: number;
  steps_target?: number;
  stepsTarget?: number;
  created_at?: string;
}

interface FoodLogRow {
  id?: string;
  user_id?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
  sugar?: number;
  sodium?: number;
  logged_at?: string;
  meal_type?: string;
  food_name?: string;
}

// ═══════════════════════════════════════════════════════════════
// Default Values
// ═══════════════════════════════════════════════════════════════

const DEFAULT_TARGETS = {
  calories: 2200,
  protein: 165,
  carbs: 220,
  fat: 75,
  fiber: 28,
  sugar: 50,
  sodium: 2300,
  water: 2500,
};

const DEFAULT_NUTRITION: NutritionData = {
  calories: { current: 0, target: DEFAULT_TARGETS.calories },
  protein: { current: 0, target: DEFAULT_TARGETS.protein },
  carbs: { current: 0, target: DEFAULT_TARGETS.carbs },
  fat: { current: 0, target: DEFAULT_TARGETS.fat },
  fiber: { current: 0, target: DEFAULT_TARGETS.fiber },
  sugar: { current: 0, target: DEFAULT_TARGETS.sugar },
  sodium: { current: 0, target: DEFAULT_TARGETS.sodium },
};

const DEFAULT_PERSONALIZED_TARGETS: PersonalizedTargets = {
  bmr: 1650,
  tdee: 2200,
  dailyCalories: 2000,
  calories: 2000,
  calorieAdjustment: 0,
  protein: 120,
  carbs: 200,
  fat: 67,
  fiber: 28,
  sugar: 50,
  sodium: 2300,
  waterMl: 2500,
  waterGlasses: 10,
  workoutDaysPerWeek: 3,
  restDaysPerWeek: 4,
  weeklyWeightChange: 0,
  daysToGoal: null,
  primaryGoal: 'maintenance',
  steps: 10000,
  calculationMethod: 'default',
  confidence: 0,
  warnings: ['Complete your profile for personalized targets'],
};

// ═══════════════════════════════════════════════════════════════
// Context Type
// ═══════════════════════════════════════════════════════════════

interface NutritionContextType {
  // Targets
  targets: PersonalizedTargets | null;
  targetsLoading: boolean;
  refetchTargets: () => Promise<void>;

  // Nutrition
  nutrition: NutritionData;
  nutritionLoading: boolean;
  refetchNutrition: () => Promise<void>;
  addNutrition: (calories: number, protein: number, carbs: number, fat: number, fiber?: number, sugar?: number, sodium?: number) => void;
  removeNutrition: (calories: number, protein: number, carbs: number, fat: number, fiber?: number, sugar?: number, sodium?: number) => void;

  // Food Log
  foodLogEntries: FoodLogEntry[];
  foodLogLoading: boolean;
  foodLogSyncing: boolean;
  refetchFoodLog: () => Promise<void>;
  addFoodEntry: (entry: Partial<FoodLogEntry> & { foodName?: string }) => Promise<void>;
  updateFoodEntry: (id: string, entry: Partial<FoodLogEntry> & { foodName?: string }) => Promise<void>;
  deleteFoodEntry: (id: string) => Promise<void>;

  // Food Log Date Navigation
  selectedFoodDate: string;
  setSelectedFoodDate: (date: string) => void;
  goToToday: () => void;

  // Internal: set targets (for cross-context use like updateWaterTarget)
  _setTargets: React.Dispatch<React.SetStateAction<PersonalizedTargets | null>>;
  _targetsRef: React.MutableRefObject<PersonalizedTargets | null>;

  // Internal: force stop loading
  _forceStopLoading: () => void;
}

// ═══════════════════════════════════════════════════════════════
// Context
// ═══════════════════════════════════════════════════════════════

const NutritionContext = createContext<NutritionContextType | null>(null);

// ═══════════════════════════════════════════════════════════════
// Provider
// ═══════════════════════════════════════════════════════════════

export function NutritionProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading: authLoading, user: authUser, profile: authProfile } = useSupabaseAuth();

  // Targets State
  const [targets, setTargets] = useState<PersonalizedTargets | null>(null);
  const [targetsLoading, setTargetsLoading] = useState(true);

  // Nutrition State
  const [nutrition, setNutrition] = useState<NutritionData>(DEFAULT_NUTRITION);
  const [nutritionLoading, setNutritionLoading] = useState(true);

  // Food Log State
  const [foodLogEntries, setFoodLogEntries] = useState<FoodLogEntry[]>([]);
  const [foodLogLoading, setFoodLogLoading] = useState(true);
  const [foodLogSyncing, setFoodLogSyncing] = useState(false);
  const foodLogEntriesRef = useRef<FoodLogEntry[]>([]);
  useEffect(() => { foodLogEntriesRef.current = foodLogEntries; }, [foodLogEntries]);

  // Food Log Date Navigation
  const [selectedFoodDate, setSelectedFoodDate] = useState<string>(() => getLocalTodayString());
  const selectedFoodDateRef = useRef(selectedFoodDate);
  // Keep ref in sync with state (for use in async callbacks)
  useEffect(() => { selectedFoodDateRef.current = selectedFoodDate; }, [selectedFoodDate]);

  // ═══════════════════════════════════════════════════════════════
  // CRITICAL FIX: Clear stale data when selected date changes
  //
  // Root cause of "food moves to yesterday" bug:
  //   1. User navigates from today → yesterday
  //   2. setSelectedFoodDate('yesterday') triggers state update
  //   3. AppContextInner effect calls fetchFoodLog() immediately
  //   4. BUT selectedFoodDateRef still holds 'today' (old value)
  //      because the ref-update useEffect hasn't run yet
  //   5. fetchFoodLog reads ref = 'today', fetches TODAY's entries
  //   6. UI shows today's food under yesterday's date → BUG
  //
  // Fix: Update selectedFoodDateRef SYNCHRONOUSLY in this setter,
  // not in a useEffect. This guarantees fetchFoodLog always reads
  // the correct date.
  // ═══════════════════════════════════════════════════════════════
  const setSelectedFoodDateSafe = useCallback((date: string) => {
    // SYNCHRONOUSLY update the ref so fetchFoodLog reads the correct date
    if (date === selectedFoodDateRef.current) return;
    selectedFoodDateRef.current = date;
    // Batch state updates as a single transition to reduce re-renders from 3 to 1
    startTransition(() => {
      // Clear stale entries BEFORE the date change to prevent flash of wrong data
      setFoodLogEntries([]);
      // Reset nutrition totals to 0 until the fetch for the new date completes
      setNutrition(prev => ({
        calories: { ...prev.calories, current: 0 },
        protein: { ...prev.protein, current: 0 },
        carbs: { ...prev.carbs, current: 0 },
        fat: { ...prev.fat, current: 0 },
        fiber: { ...prev.fiber, current: 0 },
        sugar: { ...prev.sugar, current: 0 },
        sodium: { ...prev.sodium, current: 0 },
      }));
      setSelectedFoodDate(date);
    });
  }, []);

  const goToToday = useCallback(() => {
    setSelectedFoodDateSafe(getLocalTodayString());
  }, [setSelectedFoodDateSafe]);

  // Refs for user data (read from UserContext via auth since they share the same auth provider)
  const userIdRef = useRef<string | null>(null);

  // Get user.id from auth
  useEffect(() => {
    if (isAuthenticated && authUser?.id) {
      userIdRef.current = authUser.id;
    } else {
      userIdRef.current = null;
    }
  }, [isAuthenticated, authUser?.id]);

  // Refs for profile data needed by fetchTargets
  const userProfileRef = useRef<any>(null);
  const userSettingsRef = useRef<any>(null);

  // Track if mounted
  const isMounted = useRef(true);
  useEffect(() => { isMounted.current = true; return () => { isMounted.current = false; }; }, []);

  // Store targets in ref
  const targetsRef = useRef(targets);
  useEffect(() => { targetsRef.current = targets; }, [targets]);

  // Race condition fix: Nutrition update queue
  const nutritionUpdateQueue = useRef<Array<{
    type: 'add' | 'remove';
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
    sugar: number;
    sodium: number;
  }>>([]);
  const nutritionUpdateLock = useRef(false);

  const processNutritionQueue = useCallback(() => {
    if (nutritionUpdateLock.current || nutritionUpdateQueue.current.length === 0) return;
    nutritionUpdateLock.current = true;

    const updates = nutritionUpdateQueue.current.splice(0);
    const totalDelta = updates.reduce((acc, update) => {
      const multiplier = update.type === 'add' ? 1 : -1;
      acc.calories += update.calories * multiplier;
      acc.protein += update.protein * multiplier;
      acc.carbs += update.carbs * multiplier;
      acc.fat += update.fat * multiplier;
      acc.fiber += update.fiber * multiplier;
      acc.sugar += update.sugar * multiplier;
      acc.sodium += update.sodium * multiplier;
      return acc;
    }, { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0 });

    setNutrition(prev => ({
      calories: { ...prev.calories, current: Math.max(0, toFiniteNumber(prev.calories.current) + totalDelta.calories) },
      protein: { ...prev.protein, current: Math.max(0, toFiniteNumber(prev.protein.current) + totalDelta.protein) },
      carbs: { ...prev.carbs, current: Math.max(0, toFiniteNumber(prev.carbs.current) + totalDelta.carbs) },
      fat: { ...prev.fat, current: Math.max(0, toFiniteNumber(prev.fat.current) + totalDelta.fat) },
      fiber: { ...prev.fiber, current: Math.max(0, toFiniteNumber(prev.fiber.current) + totalDelta.fiber) },
      sugar: { ...prev.sugar, current: Math.max(0, toFiniteNumber(prev.sugar.current) + totalDelta.sugar) },
      sodium: { ...prev.sodium, current: Math.max(0, toFiniteNumber(prev.sodium.current) + totalDelta.sodium) },
    }));

    nutritionUpdateLock.current = false;
    if (nutritionUpdateQueue.current.length > 0) {
      queueMicrotask(() => processNutritionQueue());
    }
  }, []);

  // Stop loading for unauthenticated users
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      setNutritionLoading(false);
      setTargetsLoading(false);
      setFoodLogLoading(false);
    }
  }, [authLoading, isAuthenticated]);

  // ═══════════════════════════════════════════════════════════════
  // Fetch Functions
  // ═══════════════════════════════════════════════════════════════

  const fetchTargets = useCallback(async () => {
    if (!userIdRef.current) {
      setTargetsLoading(false);
      return;
    }
    try {
      setTargetsLoading(true);

      let apiProfileData: any = null;
      try {
        const profileResponse = await apiFetch('/api/profile', { credentials: 'include' });
        if (profileResponse.ok) {
          apiProfileData = await profileResponse.json();
        }
      } catch (profileFetchError) {
      }

      // Update refs with fresh profile/settings data
      if (apiProfileData?.profile) {
        userProfileRef.current = apiProfileData.profile;
      }
      if (apiProfileData?.settings) {
        userSettingsRef.current = apiProfileData.settings;
      }

      let freshGoals: GoalRow[] | null = null;
      try {
        const targetsResponse = await apiFetch('/api/targets', { credentials: 'include' });
        if (targetsResponse.ok) {
          const targetsData = await targetsResponse.json();
          freshGoals = (targetsData.goals ?? targetsData.targets ?? []) as GoalRow[];
        }
      } catch (targetsFetchError) {
      }

      const [goals, latestWeights] = await Promise.all([
        unifiedDataService.getAll('goals', {
          filters: { user_id: userIdRef.current },
          orderBy: { field: 'created_at', direction: 'desc' },
          limit: 25
        }),
        unifiedDataService.getAll('body_metrics', {
          filters: { user_id: userIdRef.current, metric_type: 'weight' },
          orderBy: { field: 'captured_at', direction: 'desc' },
          limit: 1,
        }),
      ]);

      const latestWeightRows = latestWeights as BodyMetricRow[];
      const apiLatestWeightValue = toFiniteNumber(apiProfileData?.latestWeight?.value, NaN);
      const latestWeightValue = Number.isFinite(apiLatestWeightValue) && apiLatestWeightValue > 0
        ? apiLatestWeightValue
        : toFiniteNumber(latestWeightRows?.[0]?.value, NaN);

      const profileSnapshot = apiProfileData?.profile
        ? {
            birthDate: apiProfileData.profile.birthDate ?? null,
            sex: apiProfileData.profile.biologicalSex ?? null,
            heightCm: apiProfileData.profile.heightCm ?? null,
            targetWeightKg: apiProfileData.profile.targetWeightKg ?? null,
            activityLevel: apiProfileData.profile.activityLevel ?? 'moderate',
            fitnessLevel: apiProfileData.profile.fitnessLevel ?? 'beginner',
            primaryGoal: apiProfileData.profile.primaryGoal ?? 'maintenance',
            targetDate: apiProfileData.profile.targetDate ?? null,
          }
        : userProfileRef.current;

      const settingsSnapshot = apiProfileData?.settings
        ? {
            ...userSettingsRef.current,
            customCalorieTarget: Number(apiProfileData.settings.customCalorieTarget ?? NaN) > 0
              ? Math.round(Number(apiProfileData.settings.customCalorieTarget))
              : null,
            customProteinTarget: Number(apiProfileData.settings.customProteinTarget ?? NaN) > 0
              ? Math.round(Number(apiProfileData.settings.customProteinTarget))
              : null,
            customCarbsTarget: Number(apiProfileData.settings.customCarbsTarget ?? NaN) > 0
              ? Math.round(Number(apiProfileData.settings.customCarbsTarget))
              : null,
            customFatTarget: Number(apiProfileData.settings.customFatTarget ?? NaN) > 0
              ? Math.round(Number(apiProfileData.settings.customFatTarget))
              : null,
            customWaterTarget: Number(apiProfileData.settings.customWaterTarget ?? NaN) > 0
              ? Math.round(Number(apiProfileData.settings.customWaterTarget))
              : null,
          }
        : userSettingsRef.current;

      const sourceGoals: GoalRow[] = (freshGoals && freshGoals.length > 0)
        ? freshGoals
        : (Array.isArray(apiProfileData?.goals) && apiProfileData.goals.length > 0
          ? apiProfileData.goals as GoalRow[]
          : (goals as GoalRow[]));

      const customCaloriesFromSettings = Number(settingsSnapshot?.customCalorieTarget ?? NaN);
      const hasCustomCaloriesOverride = Number.isFinite(customCaloriesFromSettings) && customCaloriesFromSettings > 0;
      const customCaloriesOverride = hasCustomCaloriesOverride ? Math.round(customCaloriesFromSettings) : null;

      const fallbackInput: UserProfileInput | null = Number.isFinite(latestWeightValue) && latestWeightValue > 0
        ? {
            weightKg: latestWeightValue,
            heightCm: profileSnapshot?.heightCm ?? null,
            birthDate: profileSnapshot?.birthDate ?? null,
            biologicalSex: profileSnapshot?.sex === 'male' || profileSnapshot?.sex === 'female' ? profileSnapshot.sex : 'female',
            activityLevel: profileSnapshot?.activityLevel ?? 'moderate',
            fitnessLevel: profileSnapshot?.fitnessLevel ?? 'beginner',
            primaryGoal: profileSnapshot?.primaryGoal ?? 'maintenance',
            targetWeightKg: profileSnapshot?.targetWeightKg ?? null,
            targetDate: profileSnapshot?.targetDate ?? null,
            customCalorieTarget: Number(settingsSnapshot?.customCalorieTarget ?? NaN) > 0
              ? Math.round(Number(settingsSnapshot?.customCalorieTarget))
              : null,
          }
        : null;

      const calculatedFallbackTargets = fallbackInput ? calculatePersonalizedTargets(fallbackInput) : null;

      if (isMounted.current) {
        if (sourceGoals.length > 0 || calculatedFallbackTargets) {
          // ── STRATEGY: Smart-calculated targets are the BASE, custom overrides layer on top ──
          // 1. Start from smart formula (calculatedFallbackTargets) or DEFAULT
          // 2. Overlay ONLY truly custom user overrides (customCalorieTarget from settings, custom macros)
          // 3. Do NOT overlay auto-calculated goal wide columns — those are stale snapshots
          //    of previous calculations and should not override fresh smart formulas

          const base = calculatedFallbackTargets
            ? { ...calculatedFallbackTargets }
            : { ...DEFAULT_PERSONALIZED_TARGETS };

          // Extract the primaryGoal from the goals table (user's active goal selection)
          const latestGoal = sourceGoals?.[0];
          if (latestGoal) {
            const goalType = String(latestGoal?.goal_type ?? latestGoal?.goalType ?? '').toLowerCase();
            // Map DB goal types to internal types
            if (goalType === 'weight_loss' || goalType === 'fat_loss') base.primaryGoal = 'fat_loss';
            else if (goalType === 'muscle_gain') base.primaryGoal = 'muscle_gain';
            else if (goalType === 'recomposition' || goalType === 'recompose') base.primaryGoal = 'recomposition';
            else if (goalType === 'maintenance') base.primaryGoal = 'maintenance';
          }

          // Custom calorie override from user settings (explicitly set by user)
          if (hasCustomCaloriesOverride && customCaloriesOverride) {
            base.calories = customCaloriesOverride;
            base.dailyCalories = customCaloriesOverride;
            base.customCaloriesApplied = true;
          }

          // Apply custom macro overrides from settings (explicitly set by user)
          // These are stored in user_settings.map_storage as custom_protein_target_g etc.
          const customProteinFromSettings = Number(settingsSnapshot?.customProteinTarget ?? NaN);
          const customCarbsFromSettings = Number(settingsSnapshot?.customCarbsTarget ?? NaN);
          const customFatFromSettings = Number(settingsSnapshot?.customFatTarget ?? NaN);
          if (Number.isFinite(customProteinFromSettings) && customProteinFromSettings > 0) base.protein = Math.round(customProteinFromSettings);
          if (Number.isFinite(customCarbsFromSettings) && customCarbsFromSettings > 0) base.carbs = Math.round(customCarbsFromSettings);
          if (Number.isFinite(customFatFromSettings) && customFatFromSettings > 0) base.fat = Math.round(customFatFromSettings);

          // Apply custom water target (explicitly set by user via updateWaterTarget)
          // Priority: 1) water_target_ml wide column on any goal row, 2) target_value on water goal row, 3) customWaterTarget from settings
          let customWaterTarget: number | null = null;

          // Source 1: water_target_ml wide column on any goal row (cross-type propagated)
          const wideColumnWaterTarget = sourceGoals
            .map(g => toFiniteNumber(g.water_target_ml ?? g.waterTargetMl, NaN))
            .find(v => Number.isFinite(v) && v > 0);
          if (wideColumnWaterTarget && wideColumnWaterTarget >= 500 && wideColumnWaterTarget <= 5000) {
            customWaterTarget = Math.round(wideColumnWaterTarget);
          }

          // Source 2: target_value on goal_type='water' row (fallback if wide column not propagated)
          if (!customWaterTarget) {
            const waterGoalRow = sourceGoals.find(g => {
              const gt = String(g.goal_type ?? g.goalType ?? '').toLowerCase();
              return gt === 'water' || gt === 'hydration';
            });
            if (waterGoalRow) {
              const waterGoalTarget = toFiniteNumber(waterGoalRow.target_value ?? waterGoalRow.targetValue, NaN);
              if (Number.isFinite(waterGoalTarget) && waterGoalTarget >= 500 && waterGoalTarget <= 5000) {
                customWaterTarget = Math.round(waterGoalTarget);
              }
            }
          }

          // Source 3: customWaterTarget from user_settings (persisted as backup)
          if (!customWaterTarget) {
            const settingsWaterTarget = toFiniteNumber(
              (settingsSnapshot as any)?.customWaterTarget ?? NaN, NaN
            );
            if (Number.isFinite(settingsWaterTarget) && settingsWaterTarget >= 500 && settingsWaterTarget <= 5000) {
              customWaterTarget = Math.round(settingsWaterTarget);
            }
          }

          if (customWaterTarget) {
            base.waterMl = customWaterTarget;
            base.waterGlasses = Math.round(customWaterTarget / 250);
          }

          const nextTargets: PersonalizedTargets = {
            ...base,
            calories: toFiniteNumber(base.calories, DEFAULT_PERSONALIZED_TARGETS.calories),
            dailyCalories: toFiniteNumber(base.dailyCalories, base.calories),
            protein: toFiniteNumber(base.protein, DEFAULT_PERSONALIZED_TARGETS.protein),
            carbs: toFiniteNumber(base.carbs, DEFAULT_PERSONALIZED_TARGETS.carbs),
            fat: toFiniteNumber(base.fat, DEFAULT_PERSONALIZED_TARGETS.fat),
            fiber: toFiniteNumber(base.fiber, DEFAULT_PERSONALIZED_TARGETS.fiber),
            sugar: toFiniteNumber(base.sugar, DEFAULT_PERSONALIZED_TARGETS.sugar),
            sodium: toFiniteNumber(base.sodium, DEFAULT_PERSONALIZED_TARGETS.sodium),
            waterMl: toFiniteNumber(base.waterMl, DEFAULT_PERSONALIZED_TARGETS.waterMl),
            steps: toFiniteNumber(base.steps, DEFAULT_PERSONALIZED_TARGETS.steps),
          };

          setTargets(nextTargets);
        } else {
          if (calculatedFallbackTargets && hasCustomCaloriesOverride && customCaloriesOverride) {
            const fb = calculatedFallbackTargets as PersonalizedTargets;
            setTargets({ ...fb, calories: customCaloriesOverride, dailyCalories: customCaloriesOverride, customCaloriesApplied: true });
          } else {
            setTargets(calculatedFallbackTargets ?? DEFAULT_PERSONALIZED_TARGETS);
          }
        }
      }
    } catch (err) {
      if (isMounted.current) {
        setTargets(DEFAULT_PERSONALIZED_TARGETS);
      }
    } finally {
      if (isMounted.current) setTargetsLoading(false);
    }
  }, []); // Stable — userIdRef read from ref

  const nutritionRequest = useRef(0);
  const foodRequest = useRef(0);
  const fetchNutrition = useCallback(async (showLoading = true) => {
    if (!userIdRef.current) {
      setNutritionLoading(false);
      return;
    }
    const request = ++nutritionRequest.current;
    const owner = userIdRef.current;
    const selectedDate = selectedFoodDateRef.current;
    const current = () => isMounted.current && request === nutritionRequest.current &&
      owner === userIdRef.current && selectedDate === selectedFoodDateRef.current;
    try {
      if (showLoading) setNutritionLoading(true);

      const dateStart = getLocalDayStartISO(selectedDate);
      const dateEnd = getLocalDayEndISO(selectedDate);

      const [foodLogs, suppResponse] = await Promise.all([
        unifiedDataService.getAll('food_logs', {
          filters: { user_id: userIdRef.current },
          startDate: dateStart,
          endDate: dateEnd,
          dateField: 'logged_at', useCache: false
        }) as Promise<FoodLogRow[]>,
        apiFetch(supplementRange(selectedDate)).then(r => r.ok ? r.json() : { entries: [] }).catch(() => ({ entries: [] }))
      ]);

      const totals = foodLogs.reduce((acc, log) => {
        const logDate = isoToLocalDateString(log.logged_at!);
        if (log.user_id === owner && logDate === selectedDate) {
          acc.calories += toFiniteNumber(log.calories);
          acc.protein += toFiniteNumber(log.protein);
          acc.carbs += toFiniteNumber(log.carbs);
          acc.fat += toFiniteNumber(log.fat);
          acc.fiber += toFiniteNumber(log.fiber);
          acc.sugar += toFiniteNumber(log.sugar);
          acc.sodium += toFiniteNumber(log.sodium);
        }
        return acc;
      }, { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0 } as { calories: number; protein: number; carbs: number; fat: number; fiber: number; sugar: number; sodium: number });

      const suppEntries = suppResponse.entries || [];
      for (const entry of suppEntries) {
        if (!entry.logged_at || isoToLocalDateString(entry.logged_at) !== selectedDate) continue;
        totals.calories += toFiniteNumber(entry.calories);
        totals.protein += toFiniteNumber(entry.protein);
        totals.carbs += toFiniteNumber(entry.carbs);
        totals.fat += toFiniteNumber(entry.fat);
      }

      const t = targetsRef.current || DEFAULT_PERSONALIZED_TARGETS;

      if (current()) {
        setNutrition({
          calories: { current: Math.round(toFiniteNumber(totals.calories)), target: toFiniteNumber(t.dailyCalories, DEFAULT_PERSONALIZED_TARGETS.dailyCalories) },
          protein: { current: Math.round(toFiniteNumber(totals.protein)), target: toFiniteNumber(t.protein, DEFAULT_PERSONALIZED_TARGETS.protein) },
          carbs: { current: Math.round(toFiniteNumber(totals.carbs)), target: toFiniteNumber(t.carbs, DEFAULT_PERSONALIZED_TARGETS.carbs) },
          fat: { current: Math.round(toFiniteNumber(totals.fat)), target: toFiniteNumber(t.fat, DEFAULT_PERSONALIZED_TARGETS.fat) },
          fiber: { current: Math.round(toFiniteNumber(totals.fiber)), target: toFiniteNumber(t.fiber, DEFAULT_PERSONALIZED_TARGETS.fiber) },
          sugar: { current: Math.round(toFiniteNumber(totals.sugar)), target: toFiniteNumber(t.sugar, DEFAULT_PERSONALIZED_TARGETS.sugar) },
          sodium: { current: Math.round(toFiniteNumber(totals.sodium)), target: toFiniteNumber(t.sodium, DEFAULT_PERSONALIZED_TARGETS.sodium) },
        });
      }
    } catch (err) {
    } finally {
      if (current()) setNutritionLoading(false);
    }
  }, []);

  const fetchFoodLog = useCallback(async (showLoading = true) => {
    if (!userIdRef.current) {
      setFoodLogLoading(false);
      return;
    }
    const request = ++foodRequest.current;
    const owner = userIdRef.current;
    const selectedDate = selectedFoodDateRef.current;
    const current = () => isMounted.current && request === foodRequest.current &&
      owner === userIdRef.current && selectedDate === selectedFoodDateRef.current;
    try {
      if (showLoading) setFoodLogLoading(true);
      const dateStart = getLocalDayStartISO(selectedDate);
      const dateEnd = getLocalDayEndISO(selectedDate);

      const logs = await unifiedDataService.getAll('food_logs', {
        filters: { user_id: userIdRef.current },
        startDate: dateStart,
        endDate: dateEnd,
        dateField: 'logged_at',
        orderBy: { field: 'logged_at', direction: 'desc' },
        limit: 200,
        useCache: false,
        columns: 'id,user_id,food_id,food_name,quantity,unit,calories,protein,carbs,fat,fiber,sugar,sodium,meal_type,logged_at,source,created_at',
      }) as FoodLogRow[];

      const dateLogs = logs
        .filter((log: any) => log.user_id === owner && isoToLocalDateString(log.logged_at!) === selectedDate)
        .map((log: any) => ({
          id: log.id,
          foodId: (log as any).food_id,
          foodName: log.food_name,
          quantity: toFiniteNumber((log as any).quantity, 1),
          unit: (log as any).unit,
          calories: toFiniteNumber(log.calories),
          protein: toFiniteNumber(log.protein),
          carbs: toFiniteNumber(log.carbs),
          fat: toFiniteNumber(log.fat),
          fiber: toFiniteNumber(log.fiber),
          sugar: toFiniteNumber(log.sugar),
          sodium: toFiniteNumber(log.sodium),
          source: (log as any).source,
          mealType: log.meal_type,
          loggedAt: log.logged_at,
          food: null,
        }));

      if (current()) {
        setFoodLogEntries(dateLogs as any);
      }
    } catch (err) {
    } finally {
      if (current()) {
        setFoodLogLoading(false);
        setFoodLogSyncing(false);
      }
    }
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // Sync effects
  // ═══════════════════════════════════════════════════════════════

  // Sync hydration.target from targets.waterMl (cross-context effect - hydration is in WellnessContext)
  // We still set targets.waterMl here so the wellness context can read it via contextRegistry or targetsRef
  // The actual hydration.target sync happens in the composite AppContext

  // Re-compute nutrition targets when personalized targets update
  useEffect(() => {
    if (!targets) return;
    setNutrition(prev => {
      if (!prev) return prev;
      const updated = {
        calories: { ...prev.calories, target: targets.dailyCalories || prev.calories.target },
        protein: { ...prev.protein, target: targets.protein || prev.protein.target },
        carbs: { ...prev.carbs, target: targets.carbs || prev.carbs.target },
        fat: { ...prev.fat, target: targets.fat || prev.fat.target },
        fiber: { ...prev.fiber, target: targets.fiber || prev.fiber.target },
        sugar: { ...prev.sugar, target: targets.sugar || prev.sugar.target },
        sodium: { ...prev.sodium, target: targets.sodium || prev.sodium.target },
      };
      if (
        updated.calories.target === prev.calories.target &&
        updated.protein.target === prev.protein.target &&
        updated.carbs.target === prev.carbs.target &&
        updated.fat.target === prev.fat.target &&
        updated.fiber.target === prev.fiber.target &&
        updated.sugar.target === prev.sugar.target &&
        updated.sodium.target === prev.sodium.target
      ) return prev;
      return updated;
    });
  }, [targets?.dailyCalories, targets?.protein, targets?.carbs, targets?.fat, targets?.fiber, targets?.sugar, targets?.sodium]);

  // ═══════════════════════════════════════════════════════════════
  // Action Functions
  // ═══════════════════════════════════════════════════════════════

  const addNutrition = useCallback((calories: number, protein: number, carbs: number, fat: number, fiber: number = 0, sugar: number = 0, sodium: number = 0) => {
    nutritionUpdateQueue.current.push({
      type: 'add',
      calories: toFiniteNumber(calories),
      protein: toFiniteNumber(protein),
      carbs: toFiniteNumber(carbs),
      fat: toFiniteNumber(fat),
      fiber: toFiniteNumber(fiber),
      sugar: toFiniteNumber(sugar),
      sodium: toFiniteNumber(sodium),
    });
    processNutritionQueue();
  }, [processNutritionQueue]);

  const removeNutrition = useCallback((calories: number, protein: number, carbs: number, fat: number, fiber: number = 0, sugar: number = 0, sodium: number = 0) => {
    nutritionUpdateQueue.current.push({
      type: 'remove',
      calories: toFiniteNumber(calories),
      protein: toFiniteNumber(protein),
      carbs: toFiniteNumber(carbs),
      fat: toFiniteNumber(fat),
      fiber: toFiniteNumber(fiber),
      sugar: toFiniteNumber(sugar),
      sodium: toFiniteNumber(sodium),
    });
    processNutritionQueue();
  }, [processNutritionQueue]);

  const addFoodEntry = useCallback(async (entry: Partial<FoodLogEntry> & { foodName?: string }) => {
    const owner = userIdRef.current;
    const day = selectedFoodDateRef.current;
    if (!owner) throw new Error('Sign in required');

    let finalFoodName = entry.foodName;
    if ((!finalFoodName || finalFoodName === 'Unknown Food') && entry.foodId) {
      try {
        const userFood = await unifiedDataService.get('foods', entry.foodId);
        if (userFood?.name) {
          finalFoodName = userFood.name;
        } else {
          try {
            const globalFood = await unifiedDataService.get('global_foods', entry.foodId);
            if (globalFood?.name) {
              finalFoodName = globalFood.name;
            }
          } catch (e) { /* ignore */ }
        }
      } catch (e) {
      }
    }

    const tempId = generateTempId();

    let loggedAtIso: string;
    if (entry.loggedAt) {
      loggedAtIso = typeof entry.loggedAt === 'string' ? entry.loggedAt : new Date(entry.loggedAt).toISOString();
    } else {
      // SECURITY: Food entries are ALWAYS logged as TODAY, regardless of which
      // date the user is viewing. This prevents food from being assigned to past
      // dates when the user navigates away from today after adding food.
      const now = new Date();

      loggedAtIso = now.toISOString();
    }

    if (owner !== userIdRef.current || selectedFoodDateRef.current !== day || isoToLocalDateString(loggedAtIso) !== day)
      throw new Error('Food date changed');
    const calories = entry.calories || 0;
    const protein = entry.protein || 0;
    const carbs = entry.carbs || 0;
    const fat = entry.fat || 0;
    const fiber = entry.fiber || 0;
    const sugar = entry.sugar || 0;
    const sodium = entry.sodium || 0;

    const newEntry: FoodLogEntry = {
      ...entry,
      id: tempId,
      loggedAt: loggedAtIso,
      calories,
      protein,
      carbs,
      fat,
      fiber,
      sugar,
      sodium,
      quantity: entry.quantity || 1,
      unit: entry.unit || 'serving',
      source: entry.source || 'manual',
      food: entry.foodId ? { id: entry.foodId, name: finalFoodName || 'Unknown Food' } : null
    } as FoodLogEntry;

    setFoodLogEntries(prev => [newEntry, ...prev]);
    addNutrition(calories, protein, carbs, fat, fiber, sugar, sodium);

    try {
      let queued = false;
      const createdRecord = await unifiedDataService.create('food_logs', {
        food_id: entry.foodId ?? null,
        food_name: finalFoodName || 'Unknown Food',
        quantity: entry.quantity || 1,
        unit: entry.unit || 'serving',
        calories,
        protein,
        carbs,
        fat,
        fiber,
        sugar,
        sodium,
        source: entry.source || 'manual',
        meal_type: entry.mealType || 'snack',
        logged_at: loggedAtIso
      }, { immediate: true, onQueued: () => { queued = true; } });
      setFoodLogEntries(prev => prev.map(e => e.id === tempId ? { ...e, id: createdRecord.id } : e));
      incrementDataVersion();
      markActionTaken('profile:food_logged');
      markActionTaken('realtime:food_logs');

      if (queued) {
        toast({ title: 'Food saved locally. Waiting to sync.' });
        return;
      }
      // Award XP
      try {
        const xpRes = await apiFetch('/api/xp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'food_log',
            referenceId: createdRecord.id,
            description: `Logged ${finalFoodName || 'food'}`,
          }),
        });
        const xpData = await xpRes.json();
        if (xpData.success && xpData.awarded) {
          toast({
            title: `+${xpData.awarded} XP`,
            description: xpData.leveledUp
              ? `🎉 Level Up! You're now Level ${xpData.level}!`
              : undefined,
            duration: xpData.leveledUp ? 4000 : 2000,
          });
        }
      } catch (xpErr) {
        // XP award failed silently
      }
    } catch (err) {
      if (owner !== userIdRef.current || day !== selectedFoodDateRef.current) throw err;
      setFoodLogEntries(prev => prev.filter(e => e.id !== tempId));
      removeNutrition(calories, protein, carbs, fat, fiber, sugar, sodium);
      throw err;
    }
  }, [addNutrition, removeNutrition]);

  const updateFoodEntry = useCallback(async (id: string, entry: Partial<FoodLogEntry>) => {
    const owner = userIdRef.current;
    const day = selectedFoodDateRef.current;
    if (!owner) throw new Error('Sign in required');

    const originalEntry = foodLogEntriesRef.current.find(e => e.id === id);
    if (!originalEntry) throw new Error('Food entry unavailable');

    const updatedEntry = { ...originalEntry, ...entry } as FoodLogEntry;
    setFoodLogEntries(prev => prev.map(e => e.id === id ? updatedEntry : e));

    const diffCalories = (entry.calories ?? originalEntry.calories) - originalEntry.calories;
    const diffProtein = (entry.protein ?? originalEntry.protein) - originalEntry.protein;
    const diffCarbs = (entry.carbs ?? originalEntry.carbs) - originalEntry.carbs;
    const diffFat = (entry.fat ?? originalEntry.fat) - originalEntry.fat;
    const diffFiber = ((entry.fiber ?? originalEntry.fiber) || 0) - (originalEntry.fiber || 0);
    const diffSugar = ((entry.sugar ?? originalEntry.sugar) || 0) - (originalEntry.sugar || 0);
    const diffSodium = ((entry.sodium ?? originalEntry.sodium) || 0) - (originalEntry.sodium || 0);

    addNutrition(diffCalories, diffProtein, diffCarbs, diffFat, diffFiber, diffSugar, diffSodium);

    try {
      const saved = await unifiedDataService.update('food_logs', id, {
        ...(entry.foodId !== undefined ? { food_id: entry.foodId } : {}),
        food_name: entry.foodName,
        quantity: entry.quantity,
        unit: entry.unit,
        calories: entry.calories,
        protein: entry.protein,
        carbs: entry.carbs,
        fat: entry.fat,
        fiber: entry.fiber,
        sugar: entry.sugar,
        sodium: entry.sodium,
        meal_type: entry.mealType,
      }, { immediate: true });
      if (!saved) throw new Error('Food update failed');
      incrementDataVersion();
    } catch (err) {
      if (owner !== userIdRef.current || day !== selectedFoodDateRef.current) throw err;
      setFoodLogEntries(prev => prev.map(e => e.id === id ? originalEntry : e));
      removeNutrition(diffCalories, diffProtein, diffCarbs, diffFat, diffFiber, diffSugar, diffSodium);
      throw err;
    }
  }, [addNutrition, removeNutrition]);

  const deleteFoodEntry = useCallback(async (id: string) => {
    const entryToDelete = foodLogEntriesRef.current.find(e => e.id === id);
    const owner = userIdRef.current;
    const day = selectedFoodDateRef.current;
    if (!owner || !entryToDelete) throw new Error('Food entry unavailable');

    setFoodLogEntries(prev => prev.filter(e => e.id !== id));
    removeNutrition(entryToDelete.calories, entryToDelete.protein, entryToDelete.carbs, entryToDelete.fat, entryToDelete.fiber, entryToDelete.sugar, entryToDelete.sodium);

    try {
      const deleted = await unifiedDataService.delete('food_logs', id, { immediate: true });
      if (!deleted) throw new Error('Food deletion failed');
      incrementDataVersion();
    } catch (err) {
      if (owner !== userIdRef.current || day !== selectedFoodDateRef.current) throw err;
      setFoodLogEntries(prev => [entryToDelete, ...prev].sort((a, b) =>
        new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime()
      ));
      addNutrition(entryToDelete.calories, entryToDelete.protein, entryToDelete.carbs, entryToDelete.fat, entryToDelete.fiber, entryToDelete.sugar, entryToDelete.sodium);
      throw err;
    }
  }, [addNutrition, removeNutrition]);

  // Force stop loading
  const _forceStopLoading = useCallback(() => {
    setNutritionLoading(false);
    setTargetsLoading(false);
    setFoodLogLoading(false);
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // Register fetch functions
  // ═══════════════════════════════════════════════════════════════
  useEffect(() => {
    contextRegistry.fetchTargets = fetchTargets;
    contextRegistry.fetchNutrition = fetchNutrition;
    contextRegistry.fetchFoodLog = fetchFoodLog;
    contextRegistry.getCurrentTargets = () => targetsRef.current;
  }, [fetchTargets, fetchNutrition, fetchFoodLog]);

  // Loading timeout
  useEffect(() => {
    const LOADING_TIMEOUT_MS = 10_000;
    const timer = setTimeout(() => {
      if (!isMounted.current) return;
      setNutritionLoading(() => false);
      setFoodLogLoading(() => false);
      setTargetsLoading(() => false);
    }, LOADING_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  // Reset on sign-out
  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setNutritionLoading(false);
      setTargetsLoading(false);
      setFoodLogLoading(false);
    }
  }, [isAuthenticated, authLoading]);

  const value: NutritionContextType = useMemo<NutritionContextType>(() => ({
    targets,
    targetsLoading,
    refetchTargets: fetchTargets,
    nutrition,
    nutritionLoading,
    refetchNutrition: () => fetchNutrition(false),
    addNutrition,
    removeNutrition,
    foodLogEntries,
    foodLogLoading,
    foodLogSyncing,
    refetchFoodLog: () => fetchFoodLog(false),
    addFoodEntry,
    updateFoodEntry,
    deleteFoodEntry,
    selectedFoodDate,
    setSelectedFoodDate: setSelectedFoodDateSafe,
    goToToday,
    _setTargets: setTargets,
    _targetsRef: targetsRef,
    _forceStopLoading,
  }), [
    targets, targetsLoading, fetchTargets,
    nutrition, nutritionLoading, fetchNutrition,
    addNutrition, removeNutrition,
    foodLogEntries, foodLogLoading, foodLogSyncing, fetchFoodLog,
    addFoodEntry, updateFoodEntry, deleteFoodEntry,
    selectedFoodDate, setSelectedFoodDateSafe, goToToday,
    setTargets, targetsRef,
    _forceStopLoading,
  ]);

  return (
    <NutritionContext.Provider value={value}>
      {children}
    </NutritionContext.Provider>
  );
}

export function useNutritionContext() {
  const context = useContext(NutritionContext);
  if (!context) {
    throw new Error('useNutritionContext must be used within a NutritionProvider');
  }
  return context;
}
