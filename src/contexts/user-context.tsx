"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useSupabaseAuth } from '@/lib/supabase/auth-context';
import { isNative } from '@/lib/capacitor';
import {
  isOnline as checkIsOnline,
  type OfflineWorkout,
  type OfflineFoodEntry,
} from '@/lib/offline-storage';
import { unifiedDataService } from '@/lib/unified-data-service';
import { apiFetch } from '@/lib/mobile-api';
import { contextRegistry } from './context-registry';

// Re-export types that consumers need from this domain
export type {
  UserProfile,
  UserSettings,
  UserProfileDetails,
  XPStats,
  SupplementLogEntry,
  HomeInsights,
} from './app-context';

import type {
  UserProfile,
  UserSettings,
  UserProfileDetails,
  XPStats,
  SupplementLogEntry,
  HomeInsights,
} from './app-context';

// ═══════════════════════════════════════════════════════════════
// Context Type
// ═══════════════════════════════════════════════════════════════

interface UserContextType {
  // User
  user: UserProfile | null;
  userProfile: UserProfileDetails | null;
  userLoading: boolean;
  refetchUser: () => Promise<void>;

  // User settings
  userSettings: UserSettings | null;
  setUserSettings: React.Dispatch<React.SetStateAction<UserSettings | null>>;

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

  // Internal: force stop loading (for timeout safety net)
  _forceStopLoading: () => void;
}

// ═══════════════════════════════════════════════════════════════
// Context
// ═══════════════════════════════════════════════════════════════

const UserContext = createContext<UserContextType | null>(null);

// ═══════════════════════════════════════════════════════════════
// Provider
// ═══════════════════════════════════════════════════════════════

export function UserProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading: authLoading, user: authUser, profile: authProfile } = useSupabaseAuth();

  // User State
  const [user, setUser] = useState<UserProfile | null>(null);
  const [userSettings, setUserSettings] = useState<UserSettings | null>(null);
  useEffect(() => {
    if (!authUser?.id) return;
    const apply = (data: { user_id?: string; theme?: string; language?: string; units?: { weight?: string } }) => {
      if (data?.user_id !== authUser.id) return;
      const { theme, language } = data;
      if (theme !== 'dark' && theme !== 'light' && theme !== 'gymbro' && theme !== 'gymgirl') return;
      if (language !== 'en' && language !== 'fr') return;
      setUserSettings(prev => prev ? { ...prev, theme, language,
        units: data.units?.weight === 'lbs' ? 'imperial' : 'metric' } : prev);
    };
    const saved = (event: Event) => apply((event as CustomEvent).detail);
    const storage = (event: StorageEvent) => {
      if (event.key !== 'progress-companion-settings-cache' || !event.newValue) return;
      try { apply(JSON.parse(event.newValue).settings); } catch { /* Invalid cache entry */ }
    };
    window.addEventListener('progress-companion:settings-saved', saved);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener('progress-companion:settings-saved', saved);
      window.removeEventListener('storage', storage);
    };
  }, [authUser?.id]);

  const [userProfile, setUserProfile] = useState<UserProfileDetails | null>(null);
  const [userLoading, setUserLoading] = useState(true);
  const [userError, setUserError] = useState<string | null>(null);

  const userProfileRef = useRef(userProfile);
  useEffect(() => { userProfileRef.current = userProfile; }, [userProfile]);
  const userSettingsRef = useRef(userSettings);
  useEffect(() => { userSettingsRef.current = userSettings; }, [userSettings]);

  // Timestamp of last user-initiated theme change
  const lastThemeChangeAt = useRef<number>(0);
  const isFetchUserSettingTheme = useRef(false);
  const prevThemeRef = useRef<string | null>(null);
  useEffect(() => {
    const theme = userSettings?.theme ?? null;
    if (theme !== prevThemeRef.current) {
      if (!isFetchUserSettingTheme.current && theme !== null) {
        lastThemeChangeAt.current = Date.now();
      }
      prevThemeRef.current = theme;
    }
  }, [userSettings?.theme]);

  // Timestamp of last user-initiated language change
  // Prevents fetchUser() from overwriting a recently changed language
  const lastLanguageChangeAt = useRef<number>(0);
  const isFetchUserSettingLanguage = useRef(false);
  const prevLanguageRef = useRef<string | null>(null);
  useEffect(() => {
    const language = userSettings?.language ?? null;
    if (language !== prevLanguageRef.current) {
      if (!isFetchUserSettingLanguage.current && language !== null) {
        lastLanguageChangeAt.current = Date.now();
      }
      prevLanguageRef.current = language;
    }
  }, [userSettings?.language]);

  // Bootstrap user from auth immediately
  useEffect(() => {
    if (!isAuthenticated || !authUser?.id) return;
    setUser(prev => {
      if (prev && prev.id === authUser.id && prev.name !== 'User') return prev;
      const name =
        authProfile?.name ||
        authUser.user_metadata?.name ||
        authUser.email?.split('@')[0] ||
        'User';
      // Resolve avatar URL: prefer resolved URL from profile API, then OAuth metadata
      // NOTE: authProfile?.avatar_url is a raw storage path (e.g. "userId/filename.jpg")
      // which is NOT a valid img src — it must be resolved by /api/profile first.
      // Only use it if it's already an http URL (e.g. Google OAuth avatar).
      const rawAvatarPath = authProfile?.avatar_url;
      const isResolvedUrl = typeof rawAvatarPath === 'string' && rawAvatarPath.startsWith('http');
      const resolvedAvatarUrl =
        (authProfile as Record<string, unknown>)?.avatarUrl as string ??
        (isResolvedUrl ? rawAvatarPath : null) ??
        authUser.user_metadata?.avatar_url ??
        null;
      return {
        id: authUser.id,
        email: authUser.email ?? '',
        name,
        avatarUrl: resolvedAvatarUrl,
        coachingTone: (authProfile as Record<string, unknown> | null)?.coaching_tone as string ?? 'motivational',
        streak: 0,
        level: 1,
        consistency: 0,
        trend: 'neutral' as const,
        weeklyData: [],
      };
    });
  }, [isAuthenticated, authUser?.id, authProfile?.name, authUser?.email, authUser?.user_metadata?.name, authProfile?.avatar_url, authProfile, authUser?.user_metadata?.avatar_url]);

  // Offline State
  const [isOnline, setIsOnline] = useState(checkIsOnline());
  const [offlineWorkouts, setOfflineWorkouts] = useState<OfflineWorkout[]>([]);
  const [offlineFoodEntries, setOfflineFoodEntries] = useState<OfflineFoodEntry[]>([]);
  const [offlineStats, setOfflineStats] = useState<UserContextType['offlineStats']>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const syncInProgress = useRef(false);
  const foodSyncInProgress = useRef(false);

  // XP Stats
  const [xpStats, setXpStats] = useState<XPStats | null>(null);
  const [xpLoading, setXpLoading] = useState(true);

  // Supplement Logs
  const [supplementLogs, setSupplementLogs] = useState<SupplementLogEntry[]>([]);
  const [supplementsLoading, setSupplementsLoading] = useState(true);

  // Home Insights
  const [homeInsights, setHomeInsights] = useState<HomeInsights | null>(null);
  const [homeInsightsLoading, setHomeInsightsLoading] = useState(true);

  // Preloaded Data
  const [weeklyPlanner, setWeeklyPlanner] = useState<any>(null);
  const [weeklyPlannerLoading, setWeeklyPlannerLoading] = useState(true);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [userFoods, setUserFoods] = useState<any[]>([]);
  const [userFoodsLoading, setUserFoodsLoading] = useState(true);
  const [progressPhotos, setProgressPhotos] = useState<any[]>([]);
  const [progressPhotosLoading, setProgressPhotosLoading] = useState(true);
  const [supplementCatalog, setSupplementCatalog] = useState<any[]>([]);
  const [supplementCatalogLoading, setSupplementCatalogLoading] = useState(true);

  const profileRead = useRef(0);
  const insightRead = useRef(0);
  // Track if mounted
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      profileRead.current++;
      insightRead.current++;
    };
  }, []);

  // Store volatile deps in refs
  const userIdRef = useRef(user?.id);
  useEffect(() => { userIdRef.current = user?.id; }, [user?.id]);
  const authNameRef = useRef(authProfile?.name);
  useEffect(() => { authNameRef.current = authProfile?.name; }, [authProfile?.name]);
  const authMetaNameRef = useRef(authUser?.user_metadata?.name);
  useEffect(() => { authMetaNameRef.current = authUser?.user_metadata?.name; }, [authUser?.user_metadata?.name]);
  const authEmailRef = useRef(authUser?.email);
  useEffect(() => { authEmailRef.current = authUser?.email; }, [authUser?.email]);
  const authMetaAvatarRef = useRef(authUser?.user_metadata?.avatar_url as string | undefined);
  useEffect(() => { authMetaAvatarRef.current = authUser?.user_metadata?.avatar_url as string | undefined; }, [authUser?.user_metadata?.avatar_url]);



  // ═══════════════════════════════════════════════════════════════
  // Stop loading for unauthenticated users
  // ═══════════════════════════════════════════════════════════════
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      setUserLoading(false);
      setXpLoading(false);
      setSupplementsLoading(false);
      setHomeInsightsLoading(false);
      setWeeklyPlannerLoading(false);
      setNotificationsLoading(false);
      setUserFoodsLoading(false);
      setProgressPhotosLoading(false);
      setSupplementCatalogLoading(false);
    }
  }, [authLoading, isAuthenticated]);

  // Initialize Unified Data Service
  useEffect(() => {
    if (isAuthenticated && user?.id) {
      unifiedDataService.initialize(user.id).catch(err => {
      });
    }
  }, [isAuthenticated, user?.id]);

  // ═══════════════════════════════════════════════════════════════
  // Network status
  // ═══════════════════════════════════════════════════════════════
  useEffect(() => {
    let disposed = false;
    let connected = checkIsOnline();
    setIsOnline(connected);
    let listener: { remove: () => Promise<void> } | undefined;
    let receivedEvent = false;
    const change = (online: boolean) => {
      if (disposed || online === connected) return;
      connected = online;
      setIsOnline(online);
      if (online && isAuthenticated && user?.id) {
        void contextRegistry.refreshAll?.();
      }
    };
    const online = () => change(true);
    const offline = () => change(false);
    const listenWeb = () => {
      if (disposed) return;
      window.addEventListener('online', online);
      window.addEventListener('offline', offline);
      change(checkIsOnline());
    };

    if (isNative) {
      void import('@capacitor/network').then(async ({ Network }) => {
        if (disposed) return;
        const handle = await Network.addListener('networkStatusChange', status => {
          receivedEvent = true;
          change(status.connected);
        });
        if (disposed) {
          await handle.remove();
          return;
        }
        listener = handle;
        const status = await Network.getStatus().catch(() => null);
        if (!receivedEvent && status) change(status.connected);
      }).catch(listenWeb);
    } else {
      listenWeb();
    }
    return () => {
      disposed = true;
      void listener?.remove().catch(() => {});
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, [isAuthenticated, user?.id]);

  // ═══════════════════════════════════════════════════════════════
  // Fetch Functions
  // ═══════════════════════════════════════════════════════════════

  const fetchUser = useCallback(async (showLoading = true) => {
    if (!userIdRef.current) {
      setUserLoading(false);
      return;
    }
    const owner = userIdRef.current;
    const read = ++profileRead.current;
    if (showLoading) setUserLoading(true);
    try {
      const response = await apiFetch('/api/profile', { credentials: 'include', cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (isMounted.current && read === profileRead.current && data.user?.id === owner) {
        if (data.user) {
          setUser(prev => ({
            ...prev!,
            id: data.user.id,
            email: data.user.email,
            name: data.user.name || authNameRef.current || authMetaNameRef.current || authEmailRef.current?.split('@')[0] || prev?.name || 'User',
            avatarUrl: data.user.avatarUrl || prev?.avatarUrl || authMetaAvatarRef.current || null,
            coachingTone: data.user.coachingTone || 'motivational',
            streak: data.stats?.currentStreak ?? 0,
            level: data.user.level ?? 1,
            consistency: data.stats?.consistencyScore ?? 0,
            trend: (prev?.trend ?? 'neutral') as 'positive' | 'neutral' | 'negative',
            weeklyData: prev?.weeklyData ?? [],
            version: data.user.version || 1,
          }));
        }

        if (data.settings) {
          const raw = String(data.settings.theme || '').toLowerCase();
          const themeMap: Record<string, 'light' | 'dark' | 'gymbro' | 'gymgirl'> = {
            light: 'light', white: 'light', system: 'dark', black: 'dark', dark: 'dark',
            gymbro: 'gymbro', gymgirl: 'gymgirl', her: 'gymgirl',
          };
          const resolvedTheme = themeMap[raw] || 'dark';

          const THEME_CHANGE_GUARD_MS = 10_000;
          const currentTheme = userSettingsRef.current?.theme;
          const themeRecentlyChanged = currentTheme && currentTheme !== resolvedTheme
            && (Date.now() - lastThemeChangeAt.current) < THEME_CHANGE_GUARD_MS;
          const themeToApply = themeRecentlyChanged ? currentTheme : resolvedTheme;

          // Language change guard — same pattern as theme guard
          // Prevents fetchUser() from overwriting a recently user-changed language
          const LANGUAGE_CHANGE_GUARD_MS = 10_000;
          const serverLanguage = data.settings.language || 'en';
          const currentLanguage = userSettingsRef.current?.language;
          const languageRecentlyChanged = currentLanguage && currentLanguage !== serverLanguage
            && (Date.now() - lastLanguageChangeAt.current) < LANGUAGE_CHANGE_GUARD_MS;
          const languageToApply = languageRecentlyChanged ? currentLanguage : serverLanguage;

          isFetchUserSettingTheme.current = true;
          isFetchUserSettingLanguage.current = true;
          setUserSettings({
            theme: themeToApply as 'light' | 'dark' | 'gymbro' | 'gymgirl',
            notificationsEnabled: data.settings.notificationsEnabled ?? true,
            units: data.settings.units === 'imperial' || data.settings.units?.weight === 'lbs'
              ? 'imperial' : 'metric',
            language: languageToApply,
            customCalorieTarget: Number(data.settings.customCalorieTarget ?? NaN) > 0
              ? Math.round(Number(data.settings.customCalorieTarget))
              : null,
            setupCompleted: data.settings.setupCompleted ?? false,
            setupCompletedAt: data.settings.setupCompletedAt || null,
            setupSkipped: data.settings.setupSkipped ?? false,
            exportFormat: data.settings.exportFormat || 'json',
            version: data.settings.version || 1,
          });
          queueMicrotask(() => {
            isFetchUserSettingTheme.current = false;
            isFetchUserSettingLanguage.current = false;
          });
        }

        if (data.profile) {
          setUserProfile({
            birthDate: data.profile.birthDate || null,
            sex: (data.profile.biologicalSex as 'male' | 'female' | 'other') || 'other',
            heightCm: data.profile.heightCm || null,
            targetWeightKg: data.profile.targetWeightKg || null,
            activityLevel: data.profile.activityLevel || 'moderate',
            fitnessLevel: data.profile.fitnessLevel || 'beginner',
            primaryGoal: data.profile.primaryGoal || null,
            targetDate: data.profile.targetDate || null,
            weeklyCheckinDay: data.profile.weeklyCheckinDay || 1,
            version: data.profile.version || 1,
          });
        }
      }
    } catch (err) {
      if (isMounted.current) {
        if (read !== profileRead.current) return;
        setUserError(err instanceof Error ? err.message : 'Failed to fetch user');
      }
    } finally {
      if (isMounted.current && read === profileRead.current) setUserLoading(false);
    }
  }, []); // Stable — volatile values read from refs

  const fetchXP = useCallback(async () => {
    if (!userIdRef.current) {
      setXpLoading(false);
      return;
    }
    try {
      setXpLoading(true);
      const response = await apiFetch('/api/xp');
      if (!response.ok) return;
      const data = await response.json();
      if (isMounted.current) {
        setXpStats(data);
      }
    } catch {
      // Silently fail
    } finally {
      if (isMounted.current) setXpLoading(false);
    }
  }, []);

  const fetchSupplementLogs = useCallback(async (showLoading = true) => {
    if (!userIdRef.current) {
      setSupplementsLoading(false);
      return;
    }
    try {
      if (showLoading) setSupplementsLoading(true);
      const { getLocalTodayString } = await import('@/lib/utils');
      const date = getLocalTodayString();
      const response = await apiFetch(`/api/supplement-log?date=${date}`);
      if (!response.ok) return;
      const data = await response.json();
      if (isMounted.current) {
        const entries: SupplementLogEntry[] = (data.entries || []).map((e: Record<string, unknown>) => ({
          id: (e.id as string) || '',
          supplementName: (e.supplement_name as string) || (e.supplementName as string) || (e.name as string) || '',
          dosage: (e.dosage as string) || '',
          quantity: (e.quantity as number) || 1,
          calories: (e.calories as number) || 0,
          protein: (e.protein as number) || 0,
          carbs: (e.carbs as number) || 0,
          fat: (e.fat as number) || 0,
          loggedAt: (e.logged_at as string) || (e.loggedAt as string) || '',
          mealType: (e.meal_type as string) || (e.mealType as string) || 'supplements',
          source: (e.source as string) || 'manual',
        }));
        setSupplementLogs(entries);
      }
    } catch {
      // Silently fail
    } finally {
      if (isMounted.current) setSupplementsLoading(false);
    }
  }, []);

  const fetchHomeInsights = useCallback(async () => {
    if (!userIdRef.current) {
      setHomeInsightsLoading(false);
      return;
    }
    const cacheKey = 'home-insights-cache:' + userIdRef.current;
    const read = ++insightRead.current;
    try {
      setHomeInsightsLoading(true);
      try {
        const cached = sessionStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed.ts && Date.now() - parsed.ts < 5 * 60 * 1000) {
            if (isMounted.current && read === insightRead.current) {
              setHomeInsights({
                bodyIntelligenceInsight: parsed.bodyIntelligenceInsight || '',
                source: parsed.source || 'rule',
                aggregateData: parsed.aggregateData || null,
                insights: parsed.insights || [],
              });
            }
          }
        }
      } catch {}

      const res = await apiFetch('/api/ai/home-insights', {
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (isMounted.current && read === insightRead.current) {
        setHomeInsights({
          bodyIntelligenceInsight: data.bodyIntelligenceInsight || '',
          source: data.source || 'rule',
          aggregateData: data.aggregateData || null,
          insights: data.insights || [],
        });
        try {
          sessionStorage.setItem(cacheKey, JSON.stringify({ ...data, ts: Date.now() }));
        } catch {}
      }
    } catch {
      // Silently fail
    } finally {
      if (isMounted.current && read === insightRead.current) setHomeInsightsLoading(false);
    }
  }, []);

  const fetchWeeklyPlanner = useCallback(async () => {
    if (!userIdRef.current) {
      setWeeklyPlannerLoading(false);
      return;
    }
    try {
      setWeeklyPlannerLoading(true);
      const res = await apiFetch('/api/iron-coach/weekly-planner');
      if (!res.ok) return;
      const data = await res.json();
      if (isMounted.current) {
        setWeeklyPlanner(data.plan || data);
      }
    } catch {
    } finally {
      if (isMounted.current) setWeeklyPlannerLoading(false);
    }
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!userIdRef.current) {
      setNotificationsLoading(false);
      return;
    }
    try {
      setNotificationsLoading(true);
      const res = await apiFetch('/api/notifications?limit=20');
      if (!res.ok) return;
      const data = await res.json();
      if (isMounted.current) {
        setNotifications(data.notifications || data || []);
      }
    } catch {
    } finally {
      if (isMounted.current) setNotificationsLoading(false);
    }
  }, []);

  const fetchUserFoods = useCallback(async () => {
    if (!userIdRef.current) {
      setUserFoodsLoading(false);
      return;
    }
    try {
      setUserFoodsLoading(true);
      const foods = await unifiedDataService.getAll('foods');
      if (isMounted.current) {
        setUserFoods(foods || []);
      }
    } catch {
    } finally {
      if (isMounted.current) setUserFoodsLoading(false);
    }
  }, []);

  const fetchProgressPhotos = useCallback(async () => {
    if (!userIdRef.current) {
      setProgressPhotosLoading(false);
      return;
    }
    try {
      setProgressPhotosLoading(true);
      const files = await unifiedDataService.getAll('user_files');
      const photoFiles = (files || []).filter((f: any) => f.category === 'progress_photo' || f.category === 'progress');
      if (isMounted.current) {
        setProgressPhotos(photoFiles);
      }
    } catch {
    } finally {
      if (isMounted.current) setProgressPhotosLoading(false);
    }
  }, []);

  const fetchSupplementCatalog = useCallback(async () => {
    if (!userIdRef.current) {
      setSupplementCatalogLoading(false);
      return;
    }
    try {
      setSupplementCatalogLoading(true);
      const supps = await unifiedDataService.getAll('supplements');
      if (isMounted.current) {
        setSupplementCatalog(supps || []);
      }
    } catch {
    } finally {
      if (isMounted.current) setSupplementCatalogLoading(false);
    }
  }, []);

  const syncWorkouts = useCallback(async () => {
    // Sync is handled by SyncManager inside UnifiedDataService
  }, []);

  const syncFoodEntries = useCallback(async () => {
    // Sync is handled by SyncManager inside UnifiedDataService
  }, []);

  // Force stop loading (for timeout safety net)
  const _forceStopLoading = useCallback(() => {
    setUserLoading(false);
    setXpLoading(false);
    setSupplementsLoading(false);
    setHomeInsightsLoading(false);
    setWeeklyPlannerLoading(false);
    setNotificationsLoading(false);
    setUserFoodsLoading(false);
    setProgressPhotosLoading(false);
    setSupplementCatalogLoading(false);
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // Register fetch functions in context registry
  // ═══════════════════════════════════════════════════════════════
  useEffect(() => {
    contextRegistry.fetchUser = fetchUser;
    contextRegistry.fetchXP = fetchXP;
    contextRegistry.fetchSupplementLogs = fetchSupplementLogs;
    contextRegistry.fetchHomeInsights = fetchHomeInsights;
    contextRegistry.fetchWeeklyPlanner = fetchWeeklyPlanner;
    contextRegistry.fetchNotifications = fetchNotifications;
    contextRegistry.fetchUserFoods = fetchUserFoods;
    contextRegistry.fetchProgressPhotos = fetchProgressPhotos;
    contextRegistry.fetchSupplementCatalog = fetchSupplementCatalog;
    contextRegistry.forceStopAllLoading = _forceStopLoading;
  }, [fetchUser, fetchXP, fetchSupplementLogs, fetchHomeInsights, fetchWeeklyPlanner, fetchNotifications, fetchUserFoods, fetchProgressPhotos, fetchSupplementCatalog, _forceStopLoading]);

  // ═══════════════════════════════════════════════════════════════
  // Loading timeout safety net for this context's states
  // ═══════════════════════════════════════════════════════════════
  useEffect(() => {
    const LOADING_TIMEOUT_MS = 10_000;
    const timer = setTimeout(() => {
      if (!isMounted.current) return;
      setUserLoading(() => false);
      setXpLoading(() => false);
      setSupplementsLoading(() => false);
      setHomeInsightsLoading(() => false);
      setWeeklyPlannerLoading(() => false);
      setNotificationsLoading(() => false);
      setUserFoodsLoading(() => false);
      setProgressPhotosLoading(() => false);
      setSupplementCatalogLoading(() => false);
    }, LOADING_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  // Reset on sign-out
  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setUserLoading(false);
      setXpLoading(false);
      setSupplementsLoading(false);
      setHomeInsightsLoading(false);
      setWeeklyPlannerLoading(false);
      setNotificationsLoading(false);
      setUserFoodsLoading(false);
      setProgressPhotosLoading(false);
      setSupplementCatalogLoading(false);
      profileRead.current++;
    }
  }, [isAuthenticated, authLoading]);

  const value = useMemo<UserContextType>(() => ({
    user,
    userProfile,
    userLoading,
    refetchUser: () => fetchUser(false),
    userSettings,
    setUserSettings,
    isOnline,
    offlineWorkouts,
    offlineFoodEntries,
    offlineStats,
    isSyncing,
    syncWorkouts,
    syncFoodEntries,
    weeklyPlanner,
    weeklyPlannerLoading,
    notifications,
    notificationsLoading,
    userFoods,
    userFoodsLoading,
    progressPhotos,
    progressPhotosLoading,
    supplementCatalog,
    supplementCatalogLoading,
    xpStats,
    xpLoading,
    refetchXP: fetchXP,
    supplementLogs,
    supplementsLoading,
    refetchSupplementLogs: () => fetchSupplementLogs(false),
    homeInsights,
    homeInsightsLoading,
    refetchHomeInsights: fetchHomeInsights,
    _forceStopLoading,
  }), [
    user, userProfile, userLoading, fetchUser,
    userSettings, setUserSettings,
    isOnline, offlineWorkouts, offlineFoodEntries, offlineStats, isSyncing,
    syncWorkouts, syncFoodEntries,
    weeklyPlanner, weeklyPlannerLoading,
    notifications, notificationsLoading,
    userFoods, userFoodsLoading,
    progressPhotos, progressPhotosLoading,
    supplementCatalog, supplementCatalogLoading,
    xpStats, xpLoading, fetchXP,
    supplementLogs, supplementsLoading, fetchSupplementLogs,
    homeInsights, homeInsightsLoading, fetchHomeInsights,
    _forceStopLoading,
  ]);

  return (
    <UserContext.Provider value={value}>
      {children}
    </UserContext.Provider>
  );
}

export function useUserContext() {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error('useUserContext must be used within a UserProvider');
  }
  return context;
}
