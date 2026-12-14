"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useSupabaseAuth } from '@/lib/supabase/auth-context';
import { unifiedDataService } from '@/lib/unified-data-service';
import { getLocalTodayString, isoToLocalDateString } from '@/lib/utils';
import { generateTempId } from '@/lib/offline-storage';
import { toast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/mobile-api';
import { contextRegistry, markActionTaken, incrementDataVersion, shouldFetchAnalytics } from './context-registry';
import { toFiniteNumber } from './app-context';

// Re-export types
export type {
  Measurement,
  WorkoutData,
  TodayWorkoutSummary,
  AnalyticsData,
} from './app-context';

import type {
  Measurement,
  WorkoutData,
  TodayWorkoutSummary,
  AnalyticsData,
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

interface WorkoutRow {
  id: string;
  user_id?: string;
  activity_type?: string;
  workout_type?: string;
  name?: string | null;
  started_at?: string;
  completed_at?: string | null;
  duration_minutes?: number;
  active_duration?: number;
  distance_meters?: number;
  calories_burned?: number;
  training_load?: number;
  recovery_impact?: number;
  effort_score?: number;
  avg_pace?: number;
  avg_heart_rate?: number;
  max_heart_rate?: number;
  is_pr?: boolean;
  pr_type?: string | null;
  notes?: string | null;
  rating?: number | null;
  total_volume?: number;
  splits?: unknown;
  photos?: string[] | null;
  device_source?: string | null;
  source?: string;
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

interface ProgressPhotoRow {
  id?: string;
  user_id?: string;
  category?: string;
  metadata?: {
    bodyFat?: { min?: number; max?: number };
    muscleMass?: number;
    [key: string]: unknown;
  };
  created_at?: string;
}

// ═══════════════════════════════════════════════════════════════
// Default personalized targets (for analytics)
// ═══════════════════════════════════════════════════════════════

import type { PersonalizedTargets } from '@/lib/personalized-targets';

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

interface FitnessContextType {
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

  // Analytics
  analyticsData: AnalyticsData | null;
  analyticsLoading: boolean;
  analyticsError: string | null;
  refetchAnalytics: (timeRange?: '7d' | '30d' | '90d') => Promise<void>;

  // Internal: force stop loading
  _forceStopLoading: () => void;
}

// ═══════════════════════════════════════════════════════════════
// Context
// ═══════════════════════════════════════════════════════════════

const FitnessContext = createContext<FitnessContextType | null>(null);

// ═══════════════════════════════════════════════════════════════
// Provider
// ═══════════════════════════════════════════════════════════════

export function FitnessProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading: authLoading, user: authUser } = useSupabaseAuth();

  // Measurements State
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [latestWeight, setLatestWeight] = useState<Measurement | null>(null);
  const [measurementsLoading, setMeasurementsLoading] = useState(true);

  // Workouts State
  const [workouts, setWorkouts] = useState<WorkoutData[]>([]);
  const [workoutSummary, setWorkoutSummary] = useState<TodayWorkoutSummary | null>(null);
  const [workoutsLoading, setWorkoutsLoading] = useState(true);
  const workoutsRef = useRef<WorkoutData[]>([]);
  useEffect(() => { workoutsRef.current = workouts; }, [workouts]);

  // Analytics State
  const [analyticsData, setAnalyticsData] = useState<AnalyticsData | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  // Refs
  const userIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (isAuthenticated && authUser?.id) {
      userIdRef.current = authUser.id;
    } else {
      userIdRef.current = null;
    }
  }, [isAuthenticated, authUser?.id]);

  const isMounted = useRef(true);
  useEffect(() => { return () => { isMounted.current = false; }; }, []);

  const analyticsAbortRef = useRef<AbortController | null>(null);
  const addWorkoutPendingRef = useRef(false);
  const deleteWorkoutPendingRef = useRef(false);

  // Stop loading for unauthenticated users
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      setMeasurementsLoading(false);
      setWorkoutsLoading(false);
      setAnalyticsLoading(false);
    }
  }, [authLoading, isAuthenticated]);

  // ═══════════════════════════════════════════════════════════════
  // Fetch Functions
  // ═══════════════════════════════════════════════════════════════

  const fetchMeasurements = useCallback(async (showLoading = true) => {
    if (!userIdRef.current) {
      setMeasurementsLoading(false);
      return;
    }
    try {
      if (showLoading) setMeasurementsLoading(true);
      const measurementsList = await unifiedDataService.getAll('body_metrics', {
        filters: { user_id: userIdRef.current, metric_type: 'weight' },
        orderBy: { field: 'captured_at', direction: 'desc' },
        limit: 30
      }) as BodyMetricRow[];

      if (isMounted.current) {
        setMeasurements(measurementsList.map((m: any) => ({
          id: m.id,
          measurementType: m.metric_type,
          value: m.value,
          unit: m.unit,
          capturedAt: m.captured_at,
          source: m.source
        })));
      }
    } catch (err) {
    } finally {
      if (isMounted.current) setMeasurementsLoading(false);
    }
  }, []);

  const fetchWorkouts = useCallback(async (showLoading = true) => {
    if (!userIdRef.current) {
      setWorkoutsLoading(false);
      return;
    }
    try {
      if (showLoading) setWorkoutsLoading(true);
      const workoutList = await unifiedDataService.getAll('workouts', {
        filters: { user_id: userIdRef.current },
        orderBy: { field: 'started_at', direction: 'desc' },
        limit: 500,
        columns: 'id,user_id,activity_type,workout_type,name,started_at,completed_at,duration_minutes,active_duration,distance_meters,calories_burned,training_load,recovery_impact,effort_score,avg_pace,avg_heart_rate,max_heart_rate,elevation_gain,is_pr,pr_type,notes,rating,photo_urls,device_source,source,created_at',
      }) as WorkoutRow[];

      if (isMounted.current) {
        workoutList.sort((a, b) => {
          const aTime = a.started_at ? new Date(a.started_at).getTime() : 0;
          const bTime = b.started_at ? new Date(b.started_at).getTime() : 0;
          return bTime - aTime;
        });

        const today = getLocalTodayString();
        const todayWorkouts = workoutList.filter(w =>
          isoToLocalDateString(w.started_at ?? '') === today
        );

        const summary = todayWorkouts.reduce((acc, w) => {
          acc.totalCalories += w.calories_burned || 0;
          acc.totalDistance += w.distance_meters || 0;
          acc.totalDuration += (w.duration_minutes || 0) * 60;
          acc.trainingLoad += w.training_load || 0;
          acc.recoveryImpact += w.recovery_impact || 0;
          acc.workoutCount += 1;
          return acc;
        }, { totalCalories: 0, totalDistance: 0, totalDuration: 0, trainingLoad: 0, recoveryImpact: 0, workoutCount: 0 });

        setWorkoutSummary(summary as TodayWorkoutSummary);
        setWorkouts(workoutList.map(w => ({
          id: w.id,
          activityType: w.activity_type ?? '',
          workoutType: w.workout_type ?? '',
          name: w.name ?? null,
          startedAt: w.started_at ?? '',
          completedAt: w.completed_at ?? null,
          durationMinutes: w.duration_minutes ?? null,
          activeDuration: w.active_duration,
          distanceMeters: w.distance_meters ?? null,
          caloriesBurned: w.calories_burned ?? null,
          trainingLoad: w.training_load ?? null,
          recoveryImpact: w.recovery_impact ?? null,
          effortScore: w.effort_score ?? null,
          avgPace: w.avg_pace ?? null,
          avgHeartRate: w.avg_heart_rate ?? null,
          maxHeartRate: w.max_heart_rate ?? null,
          isPR: w.is_pr ?? false,
          prType: w.pr_type ?? null,
          notes: w.notes ?? null,
          rating: w.rating ?? null,
          totalVolume: null,
          splits: null,
          photos: (w as any).photo_urls ?? w.photos ?? null,
          deviceSource: w.device_source,
          source: w.source,
        })));
      }
    } catch (err) {
    } finally {
      if (isMounted.current) setWorkoutsLoading(false);
    }
  }, []);

  const fetchAnalytics = useCallback(async (timeRange?: '7d' | '30d' | '90d') => {
    if (!userIdRef.current) {
      setAnalyticsLoading(false);
      return;
    }

    if (!shouldFetchAnalytics()) return;

    if (analyticsAbortRef.current) {
      analyticsAbortRef.current.abort();
    }
    analyticsAbortRef.current = new AbortController();
    const currentAbort = analyticsAbortRef.current;

    try {
      setAnalyticsLoading(true);
      setAnalyticsError(null);

      const endDate = new Date().toISOString();
      const startDateDate = new Date();
      const days = timeRange === '7d' ? 7 : timeRange === '90d' ? 90 : 30;
      startDateDate.setDate(startDateDate.getDate() - days);
      const startDate = startDateDate.toISOString();

      const evolutionStartDate = new Date();
      evolutionStartDate.setMonth(evolutionStartDate.getMonth() - 12);
      const evolutionStart = evolutionStartDate.toISOString();

      const [rawMeasurements, rawBodyFat, rawLeanMass, rawFoodLogs, rawWorkouts, rawPhotos] = await Promise.all([
        unifiedDataService.getAll('body_metrics', {
          filters: { user_id: userIdRef.current, metric_type: 'weight' },
          orderBy: { field: 'captured_at', direction: 'desc' },
          limit: 365,
          startDate: evolutionStart,
          endDate,
          dateField: 'captured_at'
        }),
        unifiedDataService.getAll('body_metrics', {
          filters: { user_id: userIdRef.current, metric_type: 'body_fat' },
          orderBy: { field: 'captured_at', direction: 'desc' },
          limit: 365,
          startDate: evolutionStart,
          endDate,
          dateField: 'captured_at'
        }),
        unifiedDataService.getAll('body_metrics', {
          filters: { user_id: userIdRef.current, metric_type: 'lean_mass' },
          orderBy: { field: 'captured_at', direction: 'desc' },
          limit: 365,
          startDate: evolutionStart,
          endDate,
          dateField: 'captured_at'
        }),
        unifiedDataService.getAll('food_logs', {
          filters: { user_id: userIdRef.current },
          startDate,
          endDate,
          dateField: 'logged_at'
        }),
        unifiedDataService.getAll('workouts', {
          filters: { user_id: userIdRef.current },
          startDate,
          endDate,
          dateField: 'started_at'
        }),
        unifiedDataService.getAll('user_files', {
          filters: { user_id: userIdRef.current, category: 'progress_photo' },
          orderBy: { field: 'created_at', direction: 'desc' },
          limit: 50,
          dateField: 'created_at'
        }),
      ]);

      const weightMeasurements = rawMeasurements as BodyMetricRow[];
      const bodyFatMetrics = rawBodyFat as BodyMetricRow[];
      const leanMassMetrics = rawLeanMass as BodyMetricRow[];
      const foodLogs = rawFoodLogs as FoodLogRow[];
      const workoutsList = rawWorkouts as WorkoutRow[];
      const progressPhotos = rawPhotos as ProgressPhotoRow[];

      if (currentAbort.signal.aborted) return;

      if (isMounted.current) {
        // Validate weight values — reject unrealistic entries (< 20kg or > 400kg)
        const VALID_WEIGHT_MIN = 20;
        const VALID_WEIGHT_MAX = 400;

        // Weight trends
        // Filter out unrealistic weight values from graph data
        const graphData = weightMeasurements
          .filter(m => m.value >= VALID_WEIGHT_MIN && m.value <= VALID_WEIGHT_MAX)
          .map(m => ({ date: m.captured_at, value: m.value })).reverse();
        const bodyFatGraphData = bodyFatMetrics.map(m => ({ date: m.captured_at, value: m.value })).reverse();
        const leanMassGraphData = leanMassMetrics.map(m => ({ date: m.captured_at, value: m.value })).reverse();

        const currentWeight = (weightMeasurements[0]?.value >= VALID_WEIGHT_MIN && weightMeasurements[0]?.value <= VALID_WEIGHT_MAX)
          ? weightMeasurements[0].value : null;
        const previousWeight = (weightMeasurements[1]?.value >= VALID_WEIGHT_MIN && weightMeasurements[1]?.value <= VALID_WEIGHT_MAX)
          ? weightMeasurements[1].value : null;

        // Calculate weight change — clamp to realistic range (max ±30kg between consecutive entries)
        const MAX_REALISTIC_CHANGE = 30;
        let weightChange: number | null = 0;
        if (currentWeight !== null && previousWeight !== null) {
          const rawChange = currentWeight - previousWeight;
          weightChange = Math.abs(rawChange) <= MAX_REALISTIC_CHANGE ? rawChange : null;
        }

        // Nutrition analysis
        let totalCals = 0, totalProt = 0, totalCarbs = 0, totalFat = 0, totalFiber = 0, totalSugar = 0, totalSodium = 0;
        const uniqueDays = new Set<string>();
        foodLogs.forEach((log) => {
          totalCals += (log.calories || 0);
          totalProt += (log.protein || 0);
          totalCarbs += (log.carbs || 0);
          totalFat += (log.fat || 0);
          totalFiber += (log.fiber || 0);
          totalSugar += (log.sugar || 0);
          totalSodium += (log.sodium || 0);
          if (log.logged_at) uniqueDays.add(log.logged_at.split('T')[0]);
        });

        const nutritionDays = Math.max(1, uniqueDays.size);
        const avgCalories = Math.round(totalCals / nutritionDays);
        const avgProtein = Math.round(totalProt / nutritionDays);
        const avgCarbs = Math.round(totalCarbs / nutritionDays);
        const avgFat = Math.round(totalFat / nutritionDays);
        const avgFiber = Math.round(totalFiber / nutritionDays);
        const avgSugar = Math.round(totalSugar / nutritionDays);
        const avgSodium = Math.round(totalSodium / nutritionDays);

        const caloriesByDate: Record<string, number> = {};
        foodLogs.forEach((log) => {
          if (log.logged_at) {
            const date = log.logged_at.split('T')[0];
            caloriesByDate[date] = (caloriesByDate[date] || 0) + (log.calories || 0);
          }
        });
        const caloriesGraphData = Object.entries(caloriesByDate)
          .map(([date, value]) => ({ date, value }))
          .sort((a, b) => a.date.localeCompare(b.date));

        // Training analysis
        const totalWorkouts = workoutsList.length;
        const totalDuration = workoutsList.reduce((sum, w) => sum + (w.duration_minutes || 0), 0);
        const totalVolume = workoutsList.reduce((sum, w) => sum + ((w as any).training_load || ((w as any).duration_minutes * 5) || 0), 0);

        const trainingGraphData = workoutsList.map((w) => ({
          date: w.started_at?.split('T')[0] || w.created_at?.split('T')[0] || '',
          value: w.duration_minutes || w.training_load || 0
        })).filter((d) => d.date).sort((a, b) => a.date.localeCompare(b.date));

        // Read targets from nutrition context via registry — use user's actual targets
        const userTargets = contextRegistry.getCurrentTargets?.();
        const targets = userTargets || DEFAULT_PERSONALIZED_TARGETS;

        const caloricBalanceScore = Math.max(0, 100 - Math.abs((avgCalories - targets.dailyCalories) / (targets.dailyCalories || 2000)) * 100);
        const proteinScore = Math.min(100, Math.round((avgProtein / (targets.protein || 150)) * 100));

        // Evolution data
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const now = new Date();
        const evolutionData = [];

        const measurementsByMonth: Record<string, number[]> = {};
        const bodyFatByMonth: Record<string, number[]> = {};
        const leanMassByMonth: Record<string, number[]> = {};

        weightMeasurements.forEach((m) => {
          const date = new Date(m.captured_at!);
          const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
          if (!measurementsByMonth[monthKey]) measurementsByMonth[monthKey] = [];
          measurementsByMonth[monthKey].push(m.value);
        });

        bodyFatMetrics.forEach((m) => {
          const date = new Date(m.captured_at!);
          const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
          if (!bodyFatByMonth[monthKey]) bodyFatByMonth[monthKey] = [];
          bodyFatByMonth[monthKey].push(m.value);
        });

        leanMassMetrics.forEach((m) => {
          const date = new Date(m.captured_at!);
          const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
          if (!leanMassByMonth[monthKey]) leanMassByMonth[monthKey] = [];
          leanMassByMonth[monthKey].push(m.value);
        });

        // Body composition from progress photos
        const latestPhotoWithBF = progressPhotos?.find((p) => {
          const meta = p.metadata && typeof p.metadata === 'object' ? p.metadata : {};
          return meta.bodyFat && typeof meta.bodyFat === 'object' && (meta.bodyFat.min != null || meta.bodyFat.max != null);
        });
        const secondPhotoWithBF = progressPhotos?.filter((p) => {
          const meta = p.metadata && typeof p.metadata === 'object' ? p.metadata : {};
          return meta.bodyFat && typeof meta.bodyFat === 'object' && (meta.bodyFat.min != null || meta.bodyFat.max != null);
        })[1];

        let currentBodyFat: number | null = null;
        let previousBodyFat: number | null = null;
        let currentLeanMass: number | null = null;

        if (latestPhotoWithBF) {
          const meta = latestPhotoWithBF.metadata!;
          currentBodyFat = Math.round((Number(meta.bodyFat?.min) + Number(meta.bodyFat?.max)) / 2) || null;
          if (meta.muscleMass) currentLeanMass = Number(meta.muscleMass) || null;
        }
        if (secondPhotoWithBF) {
          const meta = secondPhotoWithBF.metadata!;
          previousBodyFat = Math.round((Number(meta.bodyFat?.min) + Number(meta.bodyFat?.max)) / 2) || null;
        }

        if (currentBodyFat === null) {
          currentBodyFat = bodyFatMetrics?.[0]?.value || null;
          previousBodyFat = bodyFatMetrics?.[1]?.value || null;
        }
        if (currentLeanMass === null) {
          currentLeanMass = leanMassMetrics?.[0]?.value || null;
        }
        const previousLeanMass = leanMassMetrics?.[1]?.value || null;

        const photoBodyFatByMonth: Record<string, number[]> = {};
        progressPhotos?.forEach((p) => {
          const meta = p.metadata && typeof p.metadata === 'object' ? p.metadata : {};
          if (meta.bodyFat && typeof meta.bodyFat === 'object' && (meta.bodyFat.min != null || meta.bodyFat.max != null)) {
            const date = new Date(p.created_at!);
            const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
            if (!photoBodyFatByMonth[monthKey]) photoBodyFatByMonth[monthKey] = [];
            photoBodyFatByMonth[monthKey].push(Math.round((Number(meta.bodyFat.min) + Number(meta.bodyFat.max)) / 2));
          }
        });

        for (let i = 11; i >= 0; i--) {
          const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
          const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
          const monthName = months[date.getMonth()];
          const monthWeights = measurementsByMonth[monthKey];
          const monthBodyFat = bodyFatByMonth[monthKey];
          const monthLeanMass = leanMassByMonth[monthKey];
          const monthPhotoBF = photoBodyFatByMonth[monthKey];

          const allMonthBF = [...(monthBodyFat || []), ...(monthPhotoBF || [])];

          evolutionData.push({
            month: monthName,
            weight: monthWeights ? monthWeights.reduce((a, b) => a + b, 0) / monthWeights.length : null,
            bodyFat: allMonthBF.length > 0 ? allMonthBF.reduce((a, b) => a + b, 0) / allMonthBF.length : null,
            leanMass: monthLeanMass ? monthLeanMass.reduce((a, b) => a + b, 0) / monthLeanMass.length : null,
          });
        }

        setAnalyticsData({
          graphData: graphData as any,
          bodyFatGraphData: bodyFatGraphData as any,
          leanMassGraphData: leanMassGraphData as any,
          caloriesGraphData,
          trainingGraphData,
          trend: weightChange !== null ? (weightChange < -0.1 ? 'down' : weightChange > 0.1 ? 'up' : 'stable') : 'stable',
          percentChange: (weightChange !== null && previousWeight) ? ((weightChange / previousWeight) * 100) : 0,
          bodyComposition: {
            currentWeight,
            previousWeight,
            currentBodyFat,
            previousBodyFat,
            currentLeanMass,
            previousLeanMass,
            weightChange,
            bodyFatChange: (currentBodyFat && previousBodyFat) ? (currentBodyFat - previousBodyFat) : null,
            leanMassChange: (currentLeanMass && previousLeanMass) ? (currentLeanMass - previousLeanMass) : null,
          },
          nutrition: {
            avgCalories,
            avgProtein,
            avgCarbs,
            avgFat,
            avgFiber,
            avgSugar,
            avgSodium,
            caloricBalanceScore,
            proteinScore,
            carbTimingScore: uniqueDays.size > 0 ? Math.min(100, Math.round((avgCarbs / Math.max(targets.carbs || 200, 1)) * 100)) : 0,
            fatQualityScore: uniqueDays.size > 0 ? Math.min(100, Math.round((avgFat / Math.max(targets.fat || 70, 1)) * 100)) : 0,
            metabolicStability: uniqueDays.size >= 5 ? Math.min(100, Math.round(100 - (Math.abs(avgCalories - (targets.dailyCalories || 2000)) / Math.max(targets.dailyCalories || 2000, 1)) * 50)) : 50,
          },
          training: {
            totalWorkouts,
            totalVolume,
            totalDuration,
            avgWorkoutDuration: totalWorkouts > 0 ? Math.round(totalDuration / totalWorkouts) : 0,
            recoveryScore: totalWorkouts > 0 ? Math.min(100, Math.round(60 + (7 - Math.min(totalWorkouts, 7)) * 5)) : 0,
            volumeTrend: totalWorkouts > 4 ? 'up' : totalWorkouts >= 2 ? 'stable' : 'down',
            volumeScore: totalWorkouts > 0 ? Math.min(100, totalWorkouts * 10) : 0,
            recoveryScoreRadar: totalWorkouts > 0 ? Math.min(100, 60 + (7 - Math.min(totalWorkouts, 7)) * 6) : 0,
            sleepScore: 0, // No real sleep data — show 0 until integrated
            calorieScore: caloricBalanceScore,
            stressScore: 0, // No real stress data — show 0 until integrated
          },
          evolution: evolutionData,
        });
      }
    } catch (err) {
      if (isMounted.current) {
        setAnalyticsError(err instanceof Error ? err.message : 'Unknown error');
      }
    } finally {
      if (isMounted.current) setAnalyticsLoading(false);
    }
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // Action Functions
  // ═══════════════════════════════════════════════════════════════

  const addMeasurement = useCallback(async (value: number, unit: string = 'kg') => {
    if (!userIdRef.current) return;
    try {
      await unifiedDataService.create('body_metrics', {
        metric_type: 'weight',
        value,
        unit,
        captured_at: new Date().toISOString(),
        source: 'manual'
      } as any, { immediate: true });
      await fetchMeasurements(false);
      incrementDataVersion();
    } catch (err) {
    }
  }, [fetchMeasurements]);

  const addWorkout = useCallback(async (workout: Partial<WorkoutData>, onQueued?: () => void) => {
    if (!userIdRef.current || addWorkoutPendingRef.current) {
      if (onQueued) throw new Error('Workout save unavailable');
      return;
    }
    let queued = false;
    addWorkoutPendingRef.current = true;
    const tempId = generateTempId();
    const now = new Date().toISOString();

    const optimisticWorkout: WorkoutData = {
      ...workout,
      id: tempId,
      startedAt: workout.startedAt || now,
      source: workout.source || 'manual'
    } as WorkoutData;

    setWorkouts(prev => [optimisticWorkout, ...prev]);

    try {
      const createdRecord = await unifiedDataService.create('workouts', {
        activity_type: workout.activityType || 'other',
        workout_type: workout.workoutType || 'cardio',
        name: workout.name || null,
        started_at: workout.startedAt || now,
        completed_at: workout.completedAt || null,
        duration_minutes: workout.durationMinutes || null,
        active_duration: workout.activeDuration ?? null,
        distance_meters: workout.distanceMeters ?? null,
        calories_burned: workout.caloriesBurned ?? null,
        training_load: workout.trainingLoad || null,
        recovery_impact: workout.recoveryImpact || null,
        effort_score: workout.effortScore || null,
        avg_pace: workout.avgPace || null,
        avg_heart_rate: workout.avgHeartRate || null,
        max_heart_rate: workout.maxHeartRate || null,
        elevation_gain: workout.elevationGain ?? null,
        elevation_loss: workout.elevationLoss ?? null,
        avg_speed: workout.avgSpeed || null,
        max_speed: workout.maxSpeed || null,
        route_data: workout.routeData || null,
        ...(workout.splits ? { splits: workout.splits } : {}),
        photo_urls: workout.photos || null,
        is_pr: workout.isPR || false,
        pr_type: workout.prType || null,
        notes: workout.notes || null,
        rating: workout.rating || null,
        source: workout.source || 'manual'
      } as any, { immediate: true, onQueued: onQueued ? () => { queued = true; onQueued(); } : undefined });
      setWorkouts(prev => prev.map(w => w.id === tempId ? { ...w, id: createdRecord.id } : w));
      if (queued) return;
      await fetchWorkouts(false).catch(() => undefined);
      incrementDataVersion();
      markActionTaken('profile:workout_logged');
      markActionTaken('realtime:workouts');

      // Award XP
      try {
        const duration = workout.durationMinutes || 0;
        const calories = workout.caloriesBurned || 0;
        let xpAction: 'workout' | 'workout_long' | 'workout_intense' = 'workout';
        if (duration >= 60 || calories >= 500) xpAction = 'workout_intense';
        else if (duration >= 45) xpAction = 'workout_long';

        const xpRes = await apiFetch('/api/xp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: xpAction,
            referenceId: createdRecord.id,
            description: `Completed ${workout.name || workout.activityType || 'workout'}`,
          }),
        });
        const xpData = await xpRes.json();
        if (xpData.success && xpData.awarded) {
          toast({
            title: `+${xpData.awarded} XP 💪`,
            description: xpData.leveledUp
              ? `🎉 Level Up! You're now Level ${xpData.level}!`
              : `Workout completed!`,
            duration: xpData.leveledUp ? 4000 : 2500,
          });
        }
      } catch (xpErr) {
        // XP award failed silently
      }
    } catch (err) {
      setWorkouts(prev => prev.filter(w => w.id !== tempId));
      if (onQueued) throw err;
    } finally {
      addWorkoutPendingRef.current = false;
    }
  }, [fetchWorkouts]);

  const updateWorkout = useCallback(async (id: string, updates: Partial<WorkoutData>) => {
    if (!userIdRef.current) return;

    const currentWorkout = workoutsRef.current.find(w => w.id === id);
    if (!currentWorkout) {
      return;
    }

    const newVersion = (currentWorkout.version || 0) + 1;
    const now = new Date().toISOString();

    const optimisticUpdate: WorkoutData = {
      ...currentWorkout,
      ...updates,
      version: newVersion,
    };

    setWorkouts(prev => prev.map(w => w.id === id ? optimisticUpdate : w));

    try {
      await unifiedDataService.update('workouts', id, {
        activity_type: updates.activityType,
        workout_type: updates.workoutType,
        name: updates.name,
        started_at: updates.startedAt,
        completed_at: updates.completedAt,
        duration_minutes: updates.durationMinutes,
        active_duration: updates.activeDuration,
        distance_meters: updates.distanceMeters,
        calories_burned: updates.caloriesBurned,
        training_load: updates.trainingLoad,
        recovery_impact: updates.recoveryImpact,
        effort_score: updates.effortScore,
        avg_pace: updates.avgPace,
        avg_heart_rate: updates.avgHeartRate,
        max_heart_rate: updates.maxHeartRate,
        is_pr: updates.isPR,
        pr_type: updates.prType,
        notes: updates.notes,
        rating: updates.rating,
        updated_at: now,
      }, { immediate: true });
      await fetchWorkouts(false);
      fetchAnalytics();
      incrementDataVersion();
    } catch (err) {
      setWorkouts(prev => prev.map(w => w.id === id ? currentWorkout : w));
    }
  }, [fetchWorkouts, fetchAnalytics]);

  const deleteWorkout = useCallback(async (id: string) => {
    if (!userIdRef.current) return;
    if (deleteWorkoutPendingRef.current) return;
    deleteWorkoutPendingRef.current = true;

    const currentWorkout = workoutsRef.current.find(w => w.id === id);
    if (!currentWorkout) {
      deleteWorkoutPendingRef.current = false;
      return;
    }

    setWorkouts(prev => prev.filter(w => w.id !== id));

    try {
      await unifiedDataService.delete('workouts', id, { immediate: true });
      await fetchWorkouts(false);
      fetchAnalytics();
      incrementDataVersion();
    } catch (err) {
      setWorkouts(prev => [currentWorkout, ...prev]);
    } finally {
      deleteWorkoutPendingRef.current = false;
    }
  }, [fetchWorkouts, fetchAnalytics]);

  // Force stop loading
  const _forceStopLoading = useCallback(() => {
    setMeasurementsLoading(false);
    setWorkoutsLoading(false);
    setAnalyticsLoading(false);
  }, []);

  // Register fetch functions
  useEffect(() => {
    contextRegistry.fetchWorkouts = fetchWorkouts;
    contextRegistry.fetchMeasurements = fetchMeasurements;
    contextRegistry.fetchAnalytics = fetchAnalytics;
  }, [fetchWorkouts, fetchMeasurements, fetchAnalytics]);

  // Loading timeout
  useEffect(() => {
    const LOADING_TIMEOUT_MS = 10_000;
    const timer = setTimeout(() => {
      if (!isMounted.current) return;
      setMeasurementsLoading(() => false);
      setWorkoutsLoading(() => false);
      setAnalyticsLoading(() => false);
    }, LOADING_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  // Reset on sign-out
  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setMeasurementsLoading(false);
      setWorkoutsLoading(false);
      setAnalyticsLoading(false);
    }
  }, [isAuthenticated, authLoading]);

  const value: FitnessContextType = useMemo<FitnessContextType>(() => ({
    measurements,
    latestWeight,
    measurementsLoading,
    refetchMeasurements: () => fetchMeasurements(false),
    addMeasurement,
    workouts,
    workoutSummary,
    workoutsLoading,
    refetchWorkouts: () => fetchWorkouts(false),
    addWorkout,
    updateWorkout,
    deleteWorkout,
    analyticsData,
    analyticsLoading,
    analyticsError,
    refetchAnalytics: fetchAnalytics,
    _forceStopLoading,
  }), [
    measurements, latestWeight, measurementsLoading, fetchMeasurements,
    addMeasurement,
    workouts, workoutSummary, workoutsLoading, fetchWorkouts,
    addWorkout, updateWorkout, deleteWorkout,
    analyticsData, analyticsLoading, analyticsError, fetchAnalytics,
    _forceStopLoading,
  ]);

  return (
    <FitnessContext.Provider value={value}>
      {children}
    </FitnessContext.Provider>
  );
}

export function useFitnessContext() {
  const context = useContext(FitnessContext);
  if (!context) {
    throw new Error('useFitnessContext must be used within a FitnessProvider');
  }
  return context;
}
