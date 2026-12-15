"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useSupabaseAuth } from '@/lib/supabase/auth-context';
import { unifiedDataService } from '@/lib/unified-data-service';
import { apiFetch } from '@/lib/mobile-api';
import { getLocalTodayString, getLocalDayStartISO, getLocalDayEndISO, isoToLocalDateString } from '@/lib/utils';
import { generateTempId } from '@/lib/offline-storage';
import { toast } from '@/hooks/use-toast';
import { contextRegistry, markActionTaken, incrementDataVersion } from './context-registry';
import { toFiniteNumber } from './app-context';
import type { PersonalizedTargets } from '@/lib/personalized-targets';

// Re-export types
export type {
  HydrationData,
  StepsData,
} from './app-context';

import type {
  Measurement,
  HydrationData,
  StepsData,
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

// ═══════════════════════════════════════════════════════════════
// Default Values
// ═══════════════════════════════════════════════════════════════

const DEFAULT_TARGETS = {
  calories: 2200,
  protein: 165,
  carbs: 220,
  fat: 75,
  water: 2500,
};

const DEFAULT_HYDRATION: HydrationData = {
  current: 0,
  target: DEFAULT_TARGETS.water,
  glasses: 0,
  entries: [],
};

const DEFAULT_STEPS: StepsData = {
  current: 0,
  target: 10000,
  distance: 0,
  calories: 0,
  entries: [],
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

interface WellnessContextType {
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

  // Internal: set hydration target (for cross-context sync from targets)
  _setHydrationTarget: (ml: number) => void;
  _forceStopLoading: () => void;
}

// ═══════════════════════════════════════════════════════════════
// Context
// ═══════════════════════════════════════════════════════════════

const WellnessContext = createContext<WellnessContextType | null>(null);

// ═══════════════════════════════════════════════════════════════
// Provider
// ═══════════════════════════════════════════════════════════════

export function WellnessProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading: authLoading, user: authUser } = useSupabaseAuth();

  // Hydration State
  const [hydration, setHydration] = useState<HydrationData>(DEFAULT_HYDRATION);
  const [hydrationLoading, setHydrationLoading] = useState(true);
  const [hydrationSyncing, setHydrationSyncing] = useState(false);
  const hydrationRef = useRef<HydrationData>(DEFAULT_HYDRATION);
  useEffect(() => { hydrationRef.current = hydration; }, [hydration]);

  // Steps State
  const [steps, setSteps] = useState<StepsData>(DEFAULT_STEPS);
  const [stepsLoading, setStepsLoading] = useState(true);
  const [stepsSyncing, setStepsSyncing] = useState(false);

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
  useEffect(() => { isMounted.current = true; return () => { isMounted.current = false; }; }, []);

  // Stop loading for unauthenticated users
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      setHydrationLoading(false);
      setStepsLoading(false);
    }
  }, [authLoading, isAuthenticated]);

  // ═══════════════════════════════════════════════════════════════
  // Fetch Functions
  // ═══════════════════════════════════════════════════════════════

  const fetchHydration = useCallback(async (showLoading = true) => {
    if (!userIdRef.current) {
      setHydrationLoading(false);
      return;
    }
    try {
      if (showLoading) setHydrationLoading(true);

      const todayStr = getLocalTodayString();
      const startOfDay = getLocalDayStartISO(todayStr);
      const endOfDay = getLocalDayEndISO(todayStr);

      let waterEntries: BodyMetricRow[] = [];
      try {
        // Server-side date filtering: only fetch today's water entries
        // This reduces payload and ensures date filtering is consistent with DB timestamps
        const response = await apiFetch(`/api/measurements?type=water&limit=100&startDate=${encodeURIComponent(startOfDay)}&endDate=${encodeURIComponent(endOfDay)}`);
        if (response.ok) {
          const data = await response.json();
          waterEntries = (data.measurements ?? []) as BodyMetricRow[];
        } else {
          // API returned non-OK — fall back to UDS direct query
          const data = await unifiedDataService.getAll('body_metrics', {
            filters: { user_id: userIdRef.current, metric_type: 'water' },
            startDate: startOfDay,
            endDate: endOfDay,
            dateField: 'captured_at',
            orderBy: { field: 'captured_at', direction: 'desc' },
            limit: 100,
            forceRefresh: true,
            useCache: false,
          }) as BodyMetricRow[];
          waterEntries = data.filter(m => m.metric_type === 'water');
        }
      } catch {
        // Network error or other exception — fall back to UDS direct query
        const data = await unifiedDataService.getAll('body_metrics', {
          filters: { user_id: userIdRef.current, metric_type: 'water' },
          startDate: startOfDay,
          endDate: endOfDay,
          dateField: 'captured_at',
          orderBy: { field: 'captured_at', direction: 'desc' },
          limit: 100,
          forceRefresh: true,
          useCache: false,
        }) as BodyMetricRow[];
        waterEntries = data.filter(m => m.metric_type === 'water');
      }

      // Double-check client-side filtering for correctness (handles timezone edge cases)
      const todayEntries = waterEntries.filter(m => {
        if (!m.captured_at) return false;
        return isoToLocalDateString(m.captured_at!) === todayStr;
      });

      const total = todayEntries.reduce((sum, m) => sum + (m.value || 0), 0);

      if (isMounted.current) {
        setHydration(prev => {
          // Preserve the existing target (it's managed by _setHydrationTarget from nutrition context)
          // Only update current, glasses, and entries from the fetched data
          return {
            target: prev.target,
            current: total,
            glasses: Math.floor(total / 250),
            entries: todayEntries.map((m: any) => ({
              id: m.id,
              measurementType: 'water',
              value: m.value,
              unit: m.unit,
              capturedAt: m.captured_at,
              source: m.source
            }))
          };
        });
      }
    } catch (err) {
    } finally {
      if (isMounted.current) setHydrationLoading(false);
    }
  }, []);

  const fetchSteps = useCallback(async (showLoading = true) => {
    if (!userIdRef.current) {
      if (showLoading) setStepsLoading(false);
      return;
    }
    try {
      if (showLoading) setStepsLoading(true);

      const todayStr = getLocalTodayString();
      const startOfDay = getLocalDayStartISO(todayStr);
      const endOfDay = getLocalDayEndISO(todayStr);

      const data = await unifiedDataService.getAll('body_metrics', {
        filters: { user_id: userIdRef.current, metric_type: 'steps' },
        startDate: startOfDay,
        endDate: endOfDay,
        dateField: 'captured_at',
        orderBy: { field: 'captured_at', direction: 'desc' },
        limit: 100
      }) as BodyMetricRow[];

      const todayEntries = data.filter(m => {
        return isoToLocalDateString(m.captured_at!) === todayStr;
      });

      const totalSteps = todayEntries.reduce((sum, m) => sum + (m.value || 0), 0);

      if (isMounted.current) {
        setSteps({
          current: totalSteps,
          target: 10000, // Default, will be synced from targets
          distance: Math.round(totalSteps * 0.762),
          calories: Math.round(totalSteps * 0.04),
          entries: todayEntries.map((m: any) => ({
            id: m.id,
            measurementType: 'steps',
            value: m.value,
            unit: m.unit,
            capturedAt: m.captured_at,
            source: m.source
          }))
        });
      }
    } catch (err) {
    } finally {
      if (isMounted.current) setStepsLoading(false);
    }
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // Action Functions
  // ═══════════════════════════════════════════════════════════════

  const addWater = useCallback(async (ml: number) => {
    if (!userIdRef.current) return;
    const tempId = generateTempId();
    const now = new Date().toISOString();

    setHydration(prev => {
      const newCurrent = prev.current + ml;
      return {
        ...prev,
        current: newCurrent,
        glasses: Math.floor(newCurrent / 250),
        entries: [{ id: tempId, measurementType: 'water', value: ml, unit: 'ml', capturedAt: now, source: 'manual' }, ...prev.entries]
      };
    });

    try {
      const response = await apiFetch('/api/measurements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          metric_type: 'water',
          value: ml,
          unit: 'ml',
          captured_at: now,
          source: 'manual',
          confidence: 1.0,
        }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || errBody.details || `HTTP ${response.status}`);
      }

      const { measurement } = await response.json();
      const serverId = measurement?.id ?? tempId;

      setHydration(prev => ({
        ...prev,
        entries: prev.entries.map(e => e.id === tempId ? { ...e, id: serverId } : e)
      }));
      incrementDataVersion();
    } catch (err) {
      setHydration(prev => {
        const newCurrent = Math.max(0, prev.current - ml);
        return {
          ...prev,
          current: newCurrent,
          glasses: Math.floor(newCurrent / 250),
          entries: prev.entries.filter(e => e.id !== tempId)
        };
      });
      const { toast } = await import('@/hooks/use-toast');
      toast({ title: 'Failed to add water', description: String(err instanceof Error ? err.message : 'Please check your connection and try again.'), variant: 'destructive' });
    }
  }, []);

  const removeLastWater = useCallback(async () => {
    if (!userIdRef.current || hydrationRef.current.entries.length === 0) return;
    const latestEntry = hydrationRef.current.entries[0];

    setHydration(prev => {
      const newCurrent = Math.max(0, prev.current - latestEntry.value);
      return {
        ...prev,
        current: newCurrent,
        glasses: Math.floor(newCurrent / 250),
        entries: prev.entries.slice(1)
      };
    });

    try {
      const response = await apiFetch(`/api/measurements/${latestEntry.id}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || errBody.details || `HTTP ${response.status}`);
      }
      incrementDataVersion();
      await fetchHydration(false);
    } catch (err) {
      setHydration(prev => {
        const newCurrent = prev.current + latestEntry.value;
        return {
          ...prev,
          current: newCurrent,
          glasses: Math.floor(newCurrent / 250),
          entries: [latestEntry, ...prev.entries]
        };
      });
      try {
        const { toast } = await import('@/hooks/use-toast');
        toast({ title: 'Failed to remove water', description: String(err instanceof Error ? err.message : 'Please check your connection and try again.'), variant: 'destructive' });
      } catch { /* toast unavailable */ }
    }
  }, [fetchHydration]);

  const clearAllWater = useCallback(async () => {
    if (!userIdRef.current) return;

    const entriesToDelete = hydrationRef.current.entries;
    if (entriesToDelete.length === 0) return;

    const previousState = { ...hydrationRef.current, entries: [...entriesToDelete] };
    setHydration(prev => ({ ...prev, current: 0, glasses: 0, entries: [] }));

    try {
      const results = await Promise.allSettled(
        entriesToDelete.map(entry =>
          apiFetch(`/api/measurements/${entry.id}`, { method: 'DELETE' })
        )
      );

      const failures = results.filter(r => r.status === 'rejected');
      const failedStatuses = results.filter(r => r.status === 'fulfilled').filter(r => {
        const res = (r as PromiseFulfilledResult<Response>).value;
        return !res.ok;
      });

      if (failures.length > 0 || failedStatuses.length > 0) {
        // Some deletes failed — re-fetch will reconcile
      }

      await fetchHydration(false);
      incrementDataVersion();
    } catch (err) {
      setHydration(previousState);
      try {
        const { toast } = await import('@/hooks/use-toast');
        toast({ title: 'Failed to clear water', description: String(err instanceof Error ? err.message : 'Please check your connection and try again.'), variant: 'destructive' });
      } catch { /* toast unavailable */ }
    }
  }, [fetchHydration]);

  const updateWaterTarget = useCallback(async (ml: number) => {
    if (!userIdRef.current) return;
    const clampedTarget = Math.max(500, Math.min(5000, ml));
    const previousTarget = hydrationRef.current.target;

    // Optimistic update — update hydration.target
    setHydration(prev => ({ ...prev, target: clampedTarget }));

    // Also update targets.waterMl via nutrition context's _setTargets
    // The composite AppContext's updateWaterTarget handles cross-context updates
    // Here we only update hydration state; the targets state is updated in the composite

    markActionTaken('realtime:goals');
    markActionTaken('profile:goal_changed');

    apiFetch('/api/targets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        goal_type: 'water',
        target_value: clampedTarget,
        unit: 'ml',
      }),
    })
      .then(async (response) => {
        if (!response.ok) {
          const errBody = await response.json().catch(() => ({}));
          throw new Error(errBody.error || errBody.details || `HTTP ${response.status}`);
        }
        const _data = await response.json().catch(() => null);
        incrementDataVersion();

        // Also persist to user_settings as backup for reliable reload
        try {
          await apiFetch('/api/settings', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ customWaterTarget: clampedTarget }),
          });
        } catch { /* non-critical — goals table is the primary source */ }

        try {
          const { toast } = await import('@/hooks/use-toast');
          toast({
            title: 'Water target updated',
            description: `Daily goal set to ${clampedTarget} ml`,
          });
        } catch { /* toast unavailable */ }
      })
      .catch(async (err) => {
        setHydration(prev => ({ ...prev, target: previousTarget }));
        try {
          const { toast } = await import('@/hooks/use-toast');
          toast({
            title: 'Failed to update water target',
            description: String(err instanceof Error ? err.message : 'Please check your connection and try again.'),
            variant: 'destructive',
          });
        } catch { /* toast unavailable */ }
      });
  }, []);

  const addSteps = useCallback(async (count: number, distance?: number, calories?: number) => {
    if (!userIdRef.current) return;
    const now = new Date().toISOString();

    setSteps(prev => ({
      ...prev,
      current: prev.current + count,
      distance: prev.distance + (distance || Math.round(count * 0.762)),
      calories: prev.calories + (calories || Math.round(count * 0.04))
    }));

    try {
      await unifiedDataService.create('body_metrics', {
        user_id: userIdRef.current,
        metric_type: 'steps',
        value: count,
        unit: 'count',
        captured_at: now,
        source: 'manual'
      } as any, { immediate: true });
      incrementDataVersion();
    } catch (err) {
      setSteps(prev => ({
        ...prev,
        current: Math.max(0, prev.current - count),
        distance: Math.max(0, prev.distance - (distance || Math.round(count * 0.762))),
        calories: Math.max(0, prev.calories - (calories || Math.round(count * 0.04)))
      }));
    }
  }, []);

  const updateStepsTarget = useCallback(async (count: number) => {
    if (!userIdRef.current) return;
    const clampedTarget = Math.max(1000, Math.min(30000, count));
    try {
      const goals = await unifiedDataService.getAll('goals', { filters: { user_id: userIdRef.current }, limit: 1 });
      if (goals.length > 0) {
        await unifiedDataService.update('goals', goals[0].id, { goal_type: 'steps', target_value: clampedTarget });
      } else {
        await unifiedDataService.create('goals', { goal_type: 'steps', target_value: clampedTarget, unit: 'count' });
      }
      setSteps(prev => ({ ...prev, target: clampedTarget }));
      incrementDataVersion();
    } catch (err) {
    }
  }, []);

  // Internal: set hydration target (for cross-context sync)
  const _setHydrationTarget = useCallback((ml: number) => {
    setHydration(prev => {
      if (prev.target === ml) return prev;
      return { ...prev, target: ml };
    });
  }, []);

  // Force stop loading
  const _forceStopLoading = useCallback(() => {
    setHydrationLoading(false);
    setStepsLoading(false);
  }, []);

  // Register fetch functions
  useEffect(() => {
    contextRegistry.fetchHydration = fetchHydration;
    contextRegistry.fetchSteps = fetchSteps;
  }, [fetchHydration, fetchSteps]);

  // Loading timeout
  useEffect(() => {
    const LOADING_TIMEOUT_MS = 10_000;
    const timer = setTimeout(() => {
      if (!isMounted.current) return;
      setHydrationLoading(() => false);
      setStepsLoading(() => false);
    }, LOADING_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  // Reset on sign-out
  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setHydrationLoading(false);
      setStepsLoading(false);
    }
  }, [isAuthenticated, authLoading]);

  const value: WellnessContextType = useMemo<WellnessContextType>(() => ({
    hydration,
    hydrationLoading,
    hydrationSyncing,
    refetchHydration: () => fetchHydration(false),
    addWater,
    removeLastWater,
    clearAllWater,
    updateWaterTarget,
    steps,
    stepsLoading,
    stepsSyncing,
    refetchSteps: () => fetchSteps(false),
    addSteps,
    updateStepsTarget,
    _setHydrationTarget,
    _forceStopLoading,
  }), [
    hydration, hydrationLoading, hydrationSyncing, fetchHydration,
    addWater, removeLastWater, clearAllWater, updateWaterTarget,
    steps, stepsLoading, stepsSyncing, fetchSteps,
    addSteps, updateStepsTarget,
    _setHydrationTarget, _forceStopLoading,
  ]);

  return (
    <WellnessContext.Provider value={value}>
      {children}
    </WellnessContext.Provider>
  );
}

export function useWellnessContext() {
  const context = useContext(WellnessContext);
  if (!context) {
    throw new Error('useWellnessContext must be used within a WellnessProvider');
  }
  return context;
}
