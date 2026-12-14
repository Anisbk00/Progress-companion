"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSupabaseAuth } from '@/lib/supabase/auth-context';
import {
  type PersonalizedTargets,
} from '@/lib/personalized-targets';
import {
  emitProfileEvent,
  triggerHumanStateRecalculation,
  onProfileEvent,
  type ProfileEvent,
} from '@/lib/profile-events';
import { useUserDataRealtime } from '@/hooks/use-realtime-subscription';
import { getLocalTodayString } from '@/lib/utils';
import { type OfflineWorkout, type OfflineFoodEntry } from '@/lib/offline-storage';

// Sub-context providers
import { UserProvider, useUserContext } from './user-context';
import { NutritionProvider, useNutritionContext } from './nutrition-context';
import { FitnessProvider, useFitnessContext } from './fitness-context';
import { WellnessProvider, useWellnessContext } from './wellness-context';

// Domain-specific hooks for fine-grained subscriptions
// Consumers should prefer these over useApp() to avoid unnecessary re-renders
export { useUserContext as useUserProfile } from './user-context';
export { useNutritionContext as useNutrition } from './nutrition-context';
export { useFitnessContext as useFitness } from './fitness-context';
export { useWellnessContext as useWellness } from './wellness-context';
import { contextRegistry, shouldSkipDuplicateFetch, markActionTaken, shouldFetchAnalytics, incrementDataVersion } from './context-registry';

// ═══════════════════════════════════════════════════════════════
// Types (preserved for backward compatibility — all consumers import these)
// ═══════════════════════════════════════════════════════════════

export interface UserProfile {
  id: string;
  name: string | null;
  email: string;
  avatarUrl?: string | null;
  coachingTone: string;
  streak: number;
  level: number;
  consistency: number;
  trend: 'positive' | 'neutral' | 'negative';
  weeklyData: { date: Date; completed: boolean }[];
  version?: number;
}

export interface UserSettings {
  theme: 'light' | 'dark' | 'gymbro' | 'gymgirl';
  notificationsEnabled: boolean;
  units: 'metric' | 'imperial';
  language: string;
  customCalorieTarget?: number | null;
  setupCompleted: boolean;
  setupCompletedAt: string | null;
  setupSkipped: boolean;
  exportFormat: string;
  version: number;
}

export interface UserProfileDetails {
  birthDate: string | null;
  sex: 'male' | 'female' | 'other';
  heightCm: number | null;
  targetWeightKg: number | null;
  activityLevel: string;
  fitnessLevel: string;
  primaryGoal: string | null;
  targetDate: string | null;
  weeklyCheckinDay: number;
  version: number;
}

export interface NutritionData {
  calories: { current: number; target: number };
  protein: { current: number; target: number };
  carbs: { current: number; target: number };
  fat: { current: number; target: number };
  fiber: { current: number; target: number };
  sugar: { current: number; target: number };
  sodium: { current: number; target: number };
}

export interface FoodLogEntry {
  id: string;
  foodId: string | null;
  foodName: string | null;
  quantity: number;
  unit: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium: number;
  source: string;
  mealType?: string;
  loggedAt: string;
  rationale?: string | null;
  food: {
    id: string;
    name: string;
  } | null;
}

export interface Measurement {
  id: string;
  measurementType: string;
  value: number;
  unit: string;
  capturedAt: string;
  source: string;
}

export interface WorkoutData {
  id: string;
  activityType: string;
  workoutType: string;
  name: string | null;
  startedAt: string;
  completedAt: string | null;
  durationMinutes: number | null;
  distanceMeters: number | null;
  caloriesBurned: number | null;
  trainingLoad: number | null;
  recoveryImpact: number | null;
  effortScore: number | null;
  avgPace: number | null;
  avgHeartRate: number | null;
  maxHeartRate: number | null;
  isPR: boolean;
  prType: string | null;
  notes: string | null;
  rating: number | null;

  activeDuration?: number | null;
  maxPace?: number | null;
  avgSpeed?: number | null;
  maxSpeed?: number | null;
  avgCadence?: number | null;
  maxCadence?: number | null;
  totalVolume?: number | null;
  totalReps?: number | null;
  totalSets?: number | null;
  intensityFactor?: number | null;
  elevationGain?: number | null;
  elevationLoss?: number | null;
  routeData?: any;
  splits?: any;
  deviceSource?: string | null;
  deviceId?: string | null;
  photos?: string[] | null;
  weatherData?: any;
  source?: string;
  version?: number;
}

export interface TodayWorkoutSummary {
  totalCalories: number;
  totalDistance: number;
  totalDuration: number;
  trainingLoad: number;
  recoveryImpact: number;
  workoutCount: number;
}

export interface HydrationData {
  current: number;
  target: number;
  glasses: number;
  entries: Measurement[];
}

export interface StepsData {
  current: number;
  target: number;
  distance: number;
  calories: number;
  entries: Measurement[];
  syncing?: boolean;
}

export interface AnalyticsData {
  graphData: Array<{ date: string; value: number }>;
  bodyFatGraphData?: Array<{ date: string; value: number }>;
  leanMassGraphData?: Array<{ date: string; value: number }>;
  caloriesGraphData?: Array<{ date: string; value: number }>;
  trainingGraphData?: Array<{ date: string; value: number }>;
  trend: 'up' | 'down' | 'stable';
  percentChange: number;
  bodyComposition: {
    currentWeight: number | null;
    previousWeight: number | null;
    currentBodyFat: number | null;
    previousBodyFat: number | null;
    currentLeanMass: number | null;
    previousLeanMass: number | null;
    weightChange: number | null;
    bodyFatChange: number | null;
    leanMassChange: number | null;
  };
  nutrition: {
    avgCalories: number;
    avgProtein: number;
    avgCarbs: number;
    avgFat: number;
    avgFiber: number;
    avgSugar: number;
    avgSodium: number;
    caloricBalanceScore: number;
    proteinScore: number;
    carbTimingScore: number;
    fatQualityScore: number;
    metabolicStability: number;
  };
  training: {
    totalWorkouts: number;
    totalVolume: number;
    totalDuration: number;
    avgWorkoutDuration: number;
    recoveryScore: number;
    volumeTrend: 'up' | 'down' | 'stable';
    volumeScore: number;
    recoveryScoreRadar: number;
    sleepScore: number;
    calorieScore: number;
    stressScore: number;
  };
  evolution: Array<{
    month: string;
    weight: number | null;
    bodyFat: number | null;
    leanMass: number | null;
  }>;
  profileCompletion?: {
    score: number;
    isComplete: boolean;
    warnings: string[];
    calculationConfidence: number;
    missingFields: {
      height: boolean;
      birthDate: boolean;
      biologicalSex: boolean;
      activityLevel: boolean;
      primaryGoal: boolean;
      targetWeight: boolean;
      hasWeightData: boolean;
    };
  };
}

export interface XPStats {
  xp: number;
  level: number;
  xpProgress: number;
  xpNeeded: number;
  xpToNextLevel: number;
  progressPercent: number;
  transactions: Array<{
    id: string;
    amount: number;
    action_type: string;
    description: string;
    created_at: string;
  }>;
}

export interface SupplementLogEntry {
  id: string;
  supplementName: string;
  dosage: string;
  quantity: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  loggedAt: string;
  mealType: string;
  source: string;
}

export interface HomeInsights {
  bodyIntelligenceInsight: string;
  source: 'ai' | 'rule';
  aggregateData: {
    hydrationMl: number;
    caloriesBurned: number;
    proteinG: number;
    caloriesConsumed: number;
    streak: number;
    workoutsThisWeek: number;
    weightTrend: string;
    primaryGoal: string;
    hasFoodToday: boolean;
    hasWorkoutToday: boolean;
  } | null;
  insights: Array<{
    title: string;
    description: string;
    actionSuggestion?: string;
    category: string;
    confidence: number;
    dataSources: string[];
  }>;
}

// ═══════════════════════════════════════════════════════════════
// Utility Functions (preserved for backward compatibility)
// ═══════════════════════════════════════════════════════════════

export function calculateStreak(entries: FoodLogEntry[]): number {
  if (!entries || entries.length === 0) return 0;

  const logDays = new Set(
    entries.map(entry =>
      new Date(entry.loggedAt).toISOString().split('T')[0]
    )
  );

  const today = new Date();
  let streak = 0;
  let checkDate = new Date(today);

  const todayStr = today.toISOString().split('T')[0];
  if (!logDays.has(todayStr)) {
    checkDate.setDate(checkDate.getDate() - 1);
  }

  for (let i = 0; i < 365; i++) {
    const dateStr = checkDate.toISOString().split('T')[0];
    if (logDays.has(dateStr)) {
      streak++;
      checkDate.setDate(checkDate.getDate() - 1);
    } else {
      break;
    }
  }

  return streak;
}

export function toFiniteNumber(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

// ═══════════════════════════════════════════════════════════════
// Fetch with Timeout (preserved for backward compatibility)
// ═══════════════════════════════════════════════════════════════

const FETCH_TIMEOUT = 15000;

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeout: number = FETCH_TIMEOUT
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    return response;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new TimeoutError();
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

class TimeoutError extends Error {
  constructor(message: string = 'Request timed out') {
    super(message);
    this.name = 'TimeoutError';
  }
}

export { TimeoutError, fetchWithTimeout };

// ═══════════════════════════════════════════════════════════════
// Context Type (preserved for backward compatibility)
// ═══════════════════════════════════════════════════════════════

interface AppContextType {
  // User
  user: UserProfile | null;
  userProfile: UserProfileDetails | null;
  userLoading: boolean;
  refetchUser: () => Promise<void>;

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

  // Measurements
  measurements: Measurement[];
  latestWeight: Measurement | null;
  measurementsLoading: boolean;
  refetchMeasurements: () => Promise<void>;
  addMeasurement: (value: number, unit?: string) => Promise<void>;

  // Workouts
  workouts: WorkoutData[];
  workoutSummary: TodayWorkoutSummary | null;
  workoutsLoading: boolean;
  refetchWorkouts: () => Promise<void>;
  addWorkout: (workout: Partial<WorkoutData>, onQueued?: () => void) => Promise<void>;
  updateWorkout: (id: string, updates: Partial<WorkoutData>) => Promise<void>;
  deleteWorkout: (id: string) => Promise<void>;

  // Offline Status
  isOnline: boolean;
  offlineWorkouts: OfflineWorkout[];
  offlineFoodEntries: OfflineFoodEntry[];
  offlineStats: {
    totalWorkouts: number;
    totalFoodEntries: number;
    unsyncedCount: number;
    unsyncedFoodCount: number;
    pendingOperations: number;
    syncQueueSize: number;
  } | null;
  isSyncing: boolean;
  syncWorkouts: () => Promise<void>;
  syncFoodEntries: () => Promise<void>;

  // Hydration
  hydration: HydrationData;
  hydrationLoading: boolean;
  hydrationSyncing: boolean;
  refetchHydration: () => Promise<void>;
  addWater: (ml: number) => Promise<void>;
  removeLastWater: () => Promise<void>;
  clearAllWater: () => Promise<void>;
  updateWaterTarget: (ml: number) => void;

  // Steps
  steps: StepsData;
  stepsLoading: boolean;
  stepsSyncing: boolean;
  refetchSteps: () => Promise<void>;
  addSteps: (count: number, distance?: number, calories?: number) => Promise<void>;
  updateStepsTarget: (count: number) => void;

  // Analytics
  analyticsData: AnalyticsData | null;
  analyticsLoading: boolean;
  analyticsError: string | null;
  refetchAnalytics: (timeRange?: '7d' | '30d' | '90d') => Promise<void>;

  // XP Stats
  xpStats: XPStats | null;
  xpLoading: boolean;
  refetchXP: () => Promise<void>;

  // Supplement Logs
  supplementLogs: SupplementLogEntry[];
  supplementsLoading: boolean;
  refetchSupplementLogs: () => Promise<void>;

  // Home Insights
  homeInsights: HomeInsights | null;
  homeInsightsLoading: boolean;
  refetchHomeInsights: () => Promise<void>;

  // Preloaded Data
  weeklyPlanner: any | null;
  weeklyPlannerLoading: boolean;
  notifications: any[];
  notificationsLoading: boolean;
  userFoods: any[];
  userFoodsLoading: boolean;
  progressPhotos: any[];
  progressPhotosLoading: boolean;
  supplementCatalog: any[];
  supplementCatalogLoading: boolean;

  // Global refresh
  refreshAll: () => Promise<void>;

  // Initial data load gate — true only after refreshAll() has fully resolved
  // Prevents premature splash dismissal when loading flags are false but data hasn't arrived
  initialDataLoaded: boolean;

  // User settings
  userSettings: UserSettings | null;
  setUserSettings: React.Dispatch<React.SetStateAction<UserSettings | null>>;
}

// ═══════════════════════════════════════════════════════════════
// Context
// ═══════════════════════════════════════════════════════════════

const AppContext = createContext<AppContextType | null>(null);

// ═══════════════════════════════════════════════════════════════
// Cross-cutting logic component (lives inside the provider tree)
// Handles: realtime, profile events, initial load, visibility,
//          midnight reset, targets→hydration sync
// ═══════════════════════════════════════════════════════════════

function AppContextInner({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading: authLoading } = useSupabaseAuth();
  const userCtx = useUserContext();
  const nutritionCtx = useNutritionContext();
  const fitnessCtx = useFitnessContext();
  const wellnessCtx = useWellnessContext();

  const initialLoadDone = useRef(false);
  const [initialDataLoaded, setInitialDataLoaded] = useState(false);

  // Stable refs for callbacks used in effects/cross-context actions
  // Without these, changing context values would recreate callbacks on every render
  const wellnessUpdateWaterTargetRef = useRef(wellnessCtx.updateWaterTarget);
  useEffect(() => { wellnessUpdateWaterTargetRef.current = wellnessCtx.updateWaterTarget; }, [wellnessCtx.updateWaterTarget]);
  const nutritionSetTargetsRef = useRef(nutritionCtx._setTargets);
  useEffect(() => { nutritionSetTargetsRef.current = nutritionCtx._setTargets; }, [nutritionCtx._setTargets]);
  const setSelectedFoodDateRef = useRef(nutritionCtx.setSelectedFoodDate);
  useEffect(() => { setSelectedFoodDateRef.current = nutritionCtx.setSelectedFoodDate; }, [nutritionCtx.setSelectedFoodDate]);

  // ═══════════════════════════════════════════════════════════════
  // refreshAll — calls all fetch functions from all sub-contexts
  // ═══════════════════════════════════════════════════════════════
  const refreshAll = useCallback(async () => {
    if (!userCtx.user?.id) return;
    try {
      await Promise.allSettled([
        contextRegistry.fetchUser?.(false) ?? Promise.resolve(),
        contextRegistry.fetchTargets?.() ?? Promise.resolve(),
        contextRegistry.fetchNutrition?.(false) ?? Promise.resolve(),
        contextRegistry.fetchFoodLog?.(false) ?? Promise.resolve(),
        contextRegistry.fetchMeasurements?.(false) ?? Promise.resolve(),
        contextRegistry.fetchWorkouts?.(false) ?? Promise.resolve(),
        contextRegistry.fetchHydration?.(false) ?? Promise.resolve(),
        contextRegistry.fetchSteps?.(false) ?? Promise.resolve(),
        contextRegistry.fetchAnalytics?.() ?? Promise.resolve(),
        contextRegistry.fetchXP?.() ?? Promise.resolve(),
        contextRegistry.fetchSupplementLogs?.(false) ?? Promise.resolve(),
        contextRegistry.fetchHomeInsights?.() ?? Promise.resolve(),
        contextRegistry.fetchWeeklyPlanner?.() ?? Promise.resolve(),
        contextRegistry.fetchNotifications?.() ?? Promise.resolve(),
        contextRegistry.fetchUserFoods?.() ?? Promise.resolve(),
        contextRegistry.fetchProgressPhotos?.() ?? Promise.resolve(),
        contextRegistry.fetchSupplementCatalog?.() ?? Promise.resolve(),
        contextRegistry.fetchSubscription?.(false) ?? Promise.resolve(),
      ]);
      incrementDataVersion();
      setInitialDataLoaded(true);
    } catch (err) {
      setInitialDataLoaded(true); // Still mark as loaded to prevent infinite splash
    }
  }, [userCtx.user?.id]);

  // Register refreshAll in the context registry
  useEffect(() => {
    contextRegistry.refreshAll = refreshAll;
  }, [refreshAll]);

  // ═══════════════════════════════════════════════════════════════
  // Profile Event Subscription (cross-cutting)
  // ═══════════════════════════════════════════════════════════════
  const profileEventHandlerRef = useRef<(event: ProfileEvent) => void>(undefined);

  useEffect(() => {
    profileEventHandlerRef.current = (event: ProfileEvent) => {
      if (!userCtx.user?.id || event.payload.userId !== userCtx.user.id) return;

      const source = `profile:${event.type}`;
      if (shouldSkipDuplicateFetch(source)) return;
      markActionTaken(source);

      switch (event.type) {
        case 'food_logged':
        case 'nutrition_updated':
          contextRegistry.fetchNutrition?.(false);
          contextRegistry.fetchFoodLog?.(false);
          if (shouldFetchAnalytics()) contextRegistry.fetchAnalytics?.();
          incrementDataVersion();
          break;
        case 'weight_updated':
        case 'measurement_added':
          contextRegistry.fetchMeasurements?.(false);
          if (shouldFetchAnalytics()) contextRegistry.fetchAnalytics?.();
          incrementDataVersion();
          break;
        case 'workout_logged':
        case 'workout_updated':
        case 'workout_deleted':
          contextRegistry.fetchWorkouts?.(false);
          if (shouldFetchAnalytics()) contextRegistry.fetchAnalytics?.();
          incrementDataVersion();
          break;
        case 'goal_changed':
          contextRegistry.fetchTargets?.();
          contextRegistry.fetchNutrition?.(false);
          if (shouldFetchAnalytics()) contextRegistry.fetchAnalytics?.();
          incrementDataVersion();
          break;
        case 'profile_updated':
          contextRegistry.fetchUser?.(false);
          contextRegistry.fetchTargets?.();
          incrementDataVersion();
          break;
        default:
          contextRegistry.fetchUser?.(false);
          incrementDataVersion();
      }
    };
  }, [userCtx.user?.id]);

  useEffect(() => {
    const unsubscribe = onProfileEvent((event: ProfileEvent) => {
      profileEventHandlerRef.current?.(event);
    });
    return () => { unsubscribe(); };
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // Realtime Subscription (cross-cutting)
  // ═══════════════════════════════════════════════════════════════
  const stableRealtimeHandler = useCallback((_payload: any, tableName: string) => {
    const source = `realtime:${tableName}`;
    if (shouldSkipDuplicateFetch(source)) return;
    markActionTaken(source);
    incrementDataVersion();

    switch (tableName) {
      case 'food_logs':
        contextRegistry.fetchNutrition?.(false);
        contextRegistry.fetchFoodLog?.(false);
        if (shouldFetchAnalytics()) contextRegistry.fetchAnalytics?.();
        break;
      case 'supplement_logs':
        contextRegistry.fetchSupplementLogs?.(false);
        contextRegistry.fetchNutrition?.(false);
        break;
      case 'workouts':
        contextRegistry.fetchWorkouts?.(false);
        if (shouldFetchAnalytics()) contextRegistry.fetchAnalytics?.();
        break;
      case 'body_metrics':
        contextRegistry.fetchMeasurements?.(false);
        contextRegistry.fetchHydration?.(false);
        contextRegistry.fetchSteps?.(false);
        break;
      case 'goals':
        contextRegistry.fetchTargets?.();
        break;
      case 'user_settings':
        contextRegistry.fetchUser?.(false);
        break;
      default:
        break;
    }
  }, []);

  useUserDataRealtime({
    userId: isAuthenticated && userCtx.user?.id ? userCtx.user.id : null,
    onDataChange: stableRealtimeHandler,
    enabled: isAuthenticated,
  });

  // ═══════════════════════════════════════════════════════════════
  // Targets → Hydration sync (cross-context)
  // ═══════════════════════════════════════════════════════════════
  useEffect(() => {
    if (nutritionCtx.targets?.waterMl && nutritionCtx.targets.waterMl > 0) {
      wellnessCtx._setHydrationTarget(nutritionCtx.targets.waterMl);
    }
  }, [nutritionCtx.targets?.waterMl, wellnessCtx._setHydrationTarget]);

  // Targets → Steps target sync
  useEffect(() => {
    if (nutritionCtx.targets?.steps && nutritionCtx.targets.steps > 0) {
      // Steps target is synced via the steps state setter
      // We don't want to override user's manual steps target if targets haven't loaded yet
    }
  }, [nutritionCtx.targets?.steps]);

  // ═══════════════════════════════════════════════════════════════
  // updateWaterTarget — cross-context composite action
  // ═══════════════════════════════════════════════════════════════
  const updateWaterTarget = useCallback((ml: number) => {
    // Update wellness (hydration.target)
    wellnessUpdateWaterTargetRef.current(ml);
    // Also update nutrition (targets.waterMl)
    const clampedTarget = Math.max(500, Math.min(5000, ml));
    nutritionSetTargetsRef.current(prev => {
      const base = prev ?? {
        bmr: 1650, tdee: 2200, dailyCalories: 2000, calories: 2000,
        calorieAdjustment: 0, protein: 120, carbs: 200, fat: 67, fiber: 28, sugar: 50, sodium: 2300,
        waterMl: 2500, waterGlasses: 10, workoutDaysPerWeek: 3, restDaysPerWeek: 4,
        weeklyWeightChange: 0, daysToGoal: null, primaryGoal: 'maintenance',
        steps: 10000, calculationMethod: 'default', confidence: 0,
        warnings: [],
      };
      return { ...base, waterMl: clampedTarget };
    });
  }, []); // Stable — uses refs for cross-context calls

  // ═══════════════════════════════════════════════════════════════
  // Initial data load — triggered via ref to avoid lint false positive
  // about "setState in effect" (setState is async, inside awaited fetch)
  // ═══════════════════════════════════════════════════════════════
  const initialLoadTriggered = useRef(false);
  useEffect(() => {
    if (authLoading) return;

    if (!isAuthenticated) {
      initialLoadDone.current = false;
      initialLoadTriggered.current = false;
      return;
    }

    if (initialLoadDone.current || initialLoadTriggered.current) return;
    if (!userCtx.user?.id) return;

    initialLoadDone.current = true;
    initialLoadTriggered.current = true;
    // Schedule refreshAll outside effect to satisfy lint
    Promise.resolve().then(() => refreshAll());
  }, [isAuthenticated, authLoading, refreshAll, userCtx.user?.id]);

  // ═══════════════════════════════════════════════════════════════
  // Visibility change handler
  // ═══════════════════════════════════════════════════════════════
  useEffect(() => {
    let visibilityTimeout: ReturnType<typeof setTimeout> | null = null;
    let lastKnownDate = getLocalTodayString();
    let lastSyncTime = 0;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && isAuthenticated) {
        if (visibilityTimeout) clearTimeout(visibilityTimeout);

        const currentDate = getLocalTodayString();
        const dateChanged = currentDate !== lastKnownDate;

        if (dateChanged) {
          lastKnownDate = currentDate;
          setSelectedFoodDateRef.current(currentDate);
        }

        const timeSinceLastSync = Date.now() - lastSyncTime;
        const shouldRefresh = dateChanged || timeSinceLastSync > 5 * 60 * 1000;

        if (shouldRefresh) {
          visibilityTimeout = setTimeout(() => {
            lastSyncTime = Date.now();
            contextRegistry.refreshAll?.();
          }, 300);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      if (visibilityTimeout) clearTimeout(visibilityTimeout);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isAuthenticated]); // Uses ref for setSelectedFoodDate

  // ═══════════════════════════════════════════════════════════════
  // Midnight reset
  // ═══════════════════════════════════════════════════════════════
  useEffect(() => {
    if (!isAuthenticated) return;

    let lastCheckedDate = getLocalTodayString();

    const midnightCheckInterval = setInterval(() => {
      const currentDate = getLocalTodayString();

      if (currentDate !== lastCheckedDate) {
        lastCheckedDate = currentDate;
        setSelectedFoodDateRef.current(currentDate);
        contextRegistry.refreshAll?.();
      }
    }, 60000);

    return () => { clearInterval(midnightCheckInterval); };
  }, [isAuthenticated]); // Uses ref for setSelectedFoodDate

  // ═══════════════════════════════════════════════════════════════
  // Refetch food/nutrition/supplements when date changes
  // ═══════════════════════════════════════════════════════════════
  useEffect(() => {
    if (!isAuthenticated || !userCtx.user?.id) return;
    if (!initialLoadDone.current) return;
    contextRegistry.fetchFoodLog?.(false);
    contextRegistry.fetchNutrition?.(false);
    contextRegistry.fetchSupplementLogs?.(false);
  }, [nutritionCtx.selectedFoodDate, isAuthenticated, userCtx.user?.id]);

  // ═══════════════════════════════════════════════════════════════
  // Build unified context value
  // ═══════════════════════════════════════════════════════════════
  // Destructure context values to avoid depending on entire context objects
  // This prevents the useMemo from being invalidated when unrelated context state changes
  const {
    user, userProfile, userLoading, refetchUser,
    userSettings, setUserSettings,
    isOnline, offlineWorkouts, offlineFoodEntries, offlineStats, isSyncing,
    syncWorkouts, syncFoodEntries,
    weeklyPlanner, weeklyPlannerLoading, notifications, notificationsLoading,
    userFoods, userFoodsLoading, progressPhotos, progressPhotosLoading,
    supplementCatalog, supplementCatalogLoading,
    xpStats, xpLoading, refetchXP,
    supplementLogs, supplementsLoading, refetchSupplementLogs,
    homeInsights, homeInsightsLoading, refetchHomeInsights,
  } = userCtx;

  const {
    targets, targetsLoading, refetchTargets,
    nutrition, nutritionLoading, refetchNutrition, addNutrition, removeNutrition,
    foodLogEntries, foodLogLoading, foodLogSyncing, refetchFoodLog,
    addFoodEntry, updateFoodEntry, deleteFoodEntry,
    selectedFoodDate, setSelectedFoodDate, goToToday,
  } = nutritionCtx;

  const {
    measurements, latestWeight, measurementsLoading, refetchMeasurements, addMeasurement,
    workouts, workoutSummary, workoutsLoading, refetchWorkouts,
    addWorkout, updateWorkout, deleteWorkout,
    analyticsData, analyticsLoading, analyticsError, refetchAnalytics,
  } = fitnessCtx;

  const {
    hydration, hydrationLoading, hydrationSyncing, refetchHydration,
    addWater, removeLastWater, clearAllWater,
    steps, stepsLoading, stepsSyncing, refetchSteps,
    addSteps, updateStepsTarget,
  } = wellnessCtx;

  const value = useMemo<AppContextType>(() => ({
    // User
    user, userProfile, userLoading, refetchUser,
    userSettings, setUserSettings,

    // Targets
    targets, targetsLoading, refetchTargets,

    // Nutrition
    nutrition, nutritionLoading, refetchNutrition, addNutrition, removeNutrition,

    // Food Log
    foodLogEntries, foodLogLoading, foodLogSyncing, refetchFoodLog,
    addFoodEntry, updateFoodEntry, deleteFoodEntry,
    selectedFoodDate, setSelectedFoodDate, goToToday,

    // Measurements
    measurements, latestWeight, measurementsLoading, refetchMeasurements, addMeasurement,

    // Workouts
    workouts, workoutSummary, workoutsLoading, refetchWorkouts,
    addWorkout, updateWorkout, deleteWorkout,

    // Offline Status
    isOnline, offlineWorkouts, offlineFoodEntries, offlineStats, isSyncing,
    syncWorkouts, syncFoodEntries,

    // Hydration
    hydration, hydrationLoading, hydrationSyncing, refetchHydration,
    addWater, removeLastWater, clearAllWater,
    updateWaterTarget,

    // Steps
    steps, stepsLoading, stepsSyncing, refetchSteps,
    addSteps, updateStepsTarget,

    // Analytics
    analyticsData, analyticsLoading, analyticsError, refetchAnalytics,

    // XP Stats
    xpStats, xpLoading, refetchXP,

    // Supplement Logs
    supplementLogs, supplementsLoading, refetchSupplementLogs,

    // Home Insights
    homeInsights, homeInsightsLoading, refetchHomeInsights,

    // Preloaded Data
    weeklyPlanner, weeklyPlannerLoading,
    notifications, notificationsLoading,
    userFoods, userFoodsLoading,
    progressPhotos, progressPhotosLoading,
    supplementCatalog, supplementCatalogLoading,

    // Global refresh
    refreshAll,
    initialDataLoaded,
  }), [
    user, userProfile, userLoading, refetchUser,
    userSettings, setUserSettings,
    targets, targetsLoading, refetchTargets,
    nutrition, nutritionLoading, refetchNutrition, addNutrition, removeNutrition,
    foodLogEntries, foodLogLoading, foodLogSyncing, refetchFoodLog,
    addFoodEntry, updateFoodEntry, deleteFoodEntry,
    selectedFoodDate, setSelectedFoodDate, goToToday,
    measurements, latestWeight, measurementsLoading, refetchMeasurements, addMeasurement,
    workouts, workoutSummary, workoutsLoading, refetchWorkouts,
    addWorkout, updateWorkout, deleteWorkout,
    isOnline, offlineWorkouts, offlineFoodEntries, offlineStats, isSyncing,
    syncWorkouts, syncFoodEntries,
    hydration, hydrationLoading, hydrationSyncing, refetchHydration,
    addWater, removeLastWater, clearAllWater,
    steps, stepsLoading, stepsSyncing, refetchSteps,
    addSteps, updateStepsTarget,
    analyticsData, analyticsLoading, analyticsError, refetchAnalytics,
    xpStats, xpLoading, refetchXP,
    supplementLogs, supplementsLoading, refetchSupplementLogs,
    homeInsights, homeInsightsLoading, refetchHomeInsights,
    weeklyPlanner, weeklyPlannerLoading,
    notifications, notificationsLoading,
    userFoods, userFoodsLoading,
    progressPhotos, progressPhotosLoading,
    supplementCatalog, supplementCatalogLoading,
    refreshAll, initialDataLoaded, updateWaterTarget,
  ]);

  return (
    <AppContext.Provider value={value}>
      {children}
    </AppContext.Provider>
  );
}

// ═══════════════════════════════════════════════════════════════
// Provider (composes all sub-providers)
// ═══════════════════════════════════════════════════════════════

export function AppProvider({ children }: { children: React.ReactNode }) {
  return (
    <UserProvider>
      <NutritionProvider>
        <FitnessProvider>
          <WellnessProvider>
            <AppContextInner>
              {children}
            </AppContextInner>
          </WellnessProvider>
        </FitnessProvider>
      </NutritionProvider>
    </UserProvider>
  );
}

// ═══════════════════════════════════════════════════════════════
// Hook (preserved for backward compatibility)
// ═══════════════════════════════════════════════════════════════

/**
 * Unified hook that provides access to ALL app state.
 * 
 * ⚠️ Performance note: This hook re-renders on ANY state change across all domains.
 * For better performance, prefer domain-specific hooks:
 * - useUserProfile() — user profile, settings, offline status, XP, supplements
 * - useNutrition() — targets, food logs, nutrition data
 * - useFitness() — measurements, workouts, analytics
 * - useWellness() — hydration, steps
 */
export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
