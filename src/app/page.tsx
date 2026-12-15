"use client";
// Production-ready fitness app with error handling and tab focus refresh
// Updated: 2024 - Auth system fix
// Performance: Lazy-loaded tab pages for faster initial load
import React, { useState, useEffect, useCallback, useMemo, useRef, useId, Suspense } from "react";
import ReactDOM from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Home,
  Utensils,
  BarChart3,
  User,
  Plus,
  Sparkles,
  Activity,
  Droplets,
  ArrowUp,
  ArrowDown,
  Minus,
  Flame,
  Award,
  Zap,
  Heart,
  TrendingUp,
  TrendingDown,
  Brain,
  WifiOff,
  CloudOff,
  RefreshCw,
  AlertTriangle,
  Info,
  X,
  ChevronDown,
  FlaskConical,
  ChevronRight,
  Users,
} from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";

// OnboardingFlow removed — personalization is handled by the DB-backed SetupModal
// ═══════════════════════════════════════════════════════════════
// DYNAMIC LOADED TAB PAGES - Reduces initial bundle by ~60%
// Each page is loaded on-demand when the user navigates to it
// ═══════════════════════════════════════════════════════════════
import dynamic from 'next/dynamic';

const AnalyticsPage = dynamic(() => import('@/components/fitness/analytics-page').then(m => ({ default: m.AnalyticsPage })), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>,
});
const FoodsPage = dynamic(() => import('@/components/fitness/foods-page').then(m => ({ default: m.FoodsPage })), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>,
});
const WorkoutsPage = dynamic(() => import('@/components/fitness/workouts-page-v2').then(m => ({ default: m.WorkoutsPage })), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>,
});
const ProfilePage = dynamic(() => import('@/components/fitness/profile-page').then(m => ({ default: m.ProfilePage })), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>,
});
const CommunityPage = dynamic(() => import('@/components/community/community-page').then(m => ({ default: m.default })), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>,
});
const IronCoach = dynamic(() => import('@/components/iron-coach/iron-coach-chat').then(m => ({ default: m.IronCoach })), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>,
});
const SettingsSheet = dynamic(() => import('@/components/settings/SettingsPage').then(m => ({ default: m.SettingsPage })), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>,
});

// PERFORMANCE: Smart preloading — use requestIdleCallback instead of
// requestAnimationFrame. This loads JS bundles ONLY when the main thread
// is idle, preventing interference with the initial render.
// Previously: requestAnimationFrame loaded ALL 5 bundles immediately,
// competing with the home screen for CPU → slower first paint.
// Now: Bundles load during idle time → faster first paint + faster navigation.
if (typeof window !== 'undefined') {
  const scheduleIdle = (window as any).requestIdleCallback || ((cb: () => void) => setTimeout(cb, 200));
  scheduleIdle(() => {
    // Priority order: most likely tabs first
    import('@/components/fitness/analytics-page').catch(() => {});
    import('@/components/fitness/foods-page').catch(() => {});
  });
  // Lower priority: load these even later
  const scheduleIdle2 = (window as any).requestIdleCallback || ((cb: () => void) => setTimeout(cb, 1000));
  scheduleIdle2(() => {
    import('@/components/fitness/workouts-page-v2').catch(() => {});
    import('@/components/fitness/profile-page').catch(() => {});
    import('@/components/settings/SettingsPage').catch(() => {});
  });
}

// ssr: false — prevents server-rendering themed splash content.
// The container div (server-rendered) uses --splash-bg CSS variable set by
// layout.tsx inline script, so the background color is correct from first paint.
// The dynamic component reads localStorage and renders with the correct theme
// on the client — zero flash.
const SplashScreen = dynamic(
  () => import("@/components/splash-screen").then(m => ({ default: m.SplashScreen })),
  { ssr: false }
);
import { useApp, type TodayWorkoutSummary, type FoodLogEntry, toFiniteNumber } from "@/contexts/app-context";
import { format } from "date-fns";

import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/mobile-api";
import { useSupabaseAuth } from "@/lib/supabase/auth-context";
import { SupabaseAuthScreen } from "@/components/auth/supabase-auth-screen";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useTabFocus } from "@/hooks/use-tab-focus";
import { useKeyboardVisibility } from "@/hooks/use-safe-area";
import { 
  sanitizeUrl, 
  devError 
} from "@/lib/security-utils";
import { useLocale } from "@/lib/i18n/locale-context";
import type { TranslationKey } from "@/lib/i18n/translations";
import { forceUnlockScroll } from "@/lib/scroll-lock";
import { prefetchTab, registerDefaultFetchers } from "@/lib/performance/tab-prefetcher";

// ═══════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════

/** Active experiment shape for the home page reminder card */
type ActiveExperiment = {
  id: string;
  title: string;
  category: 'nutrition' | 'training' | 'habit';
  duration: number;
  startDate: string | null;
  endDate: string | null;
  dailyActions: string[];
};

// ═══════════════════════════════════════════════════════════════
// Constants
// ═══════════════════════════════════════════════════════════════

/** Target calories for a reasonable workout session */
const WORKOUT_CALORIE_TARGET = 300;

/** Animation duration for score animations in ms */
const SCORE_ANIMATION_DURATION = 1000;

// ═══════════════════════════════════════════════════════════════
// Animation Variants (Reduces jank by using staggerChildren)
// ═══════════════════════════════════════════════════════════════

/** 
 * Staggered container animation - children animate sequentially
 * Use with: variants={staggerContainer} on parent motion element
 */
const staggerContainer = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08, // 80ms between each child
      delayChildren: 0.1, // Initial delay before first child
    },
  },
} as const;

/**
 * Fade up animation for children in a stagger container
 * Use with: variants={fadeInUp} on child motion elements
 */
const fadeInUp = {
  hidden: { opacity: 0, y: 10 },
  show: { 
    opacity: 1, 
    y: 0,
    transition: { duration: 0.3, ease: "easeOut" as const },
  },
};

/**
 * Fade in animation for simple reveals
 * Use with: variants={fadeIn} on child motion elements
 */
const fadeIn = {
  hidden: { opacity: 0 },
  show: { 
    opacity: 1,
    transition: { duration: 0.3 },
  },
};

/**
 * Scale animation for score circles
 */
const scaleIn = {
  hidden: { scale: 0.8, opacity: 0 },
  show: { 
    scale: 1, 
    opacity: 1,
    transition: { duration: 0.5, ease: "easeOut" as const },
  },
};

// ═══════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════

// TodayWorkoutSummary and FoodLogEntry are imported from app-context for consistency

// ═══════════════════════════════════════════════════════════════
// Utility Functions
// ═══════════════════════════════════════════════════════════════

/**
 * Calculate hydration percentage from current and target values
 * Returns 0 if target is 0 to avoid division by zero
 */
function calculateHydrationPercent(current: number, target: number): number {
  return target > 0 ? (current / target) * 100 : 0;
}

function calculatePercent(current: unknown, target: unknown): number {
  const safeCurrent = toFiniteNumber(current, 0);
  const safeTarget = toFiniteNumber(target, 0);
  if (safeTarget <= 0) return 0;
  return (safeCurrent / safeTarget) * 100;
}

/**
 * Check if hydration level is at dangerous levels
 * Dangerous: >150% (overhydration) or <25% (dehydration) with some intake
 */
function isHydrationDangerous(percent: number): boolean {
  return percent > 150 || (percent > 0 && percent < 25);
}

// OFFLINE INDICATOR COMPONENT
// ═══════════════════════════════════════════════════════════════

const OfflineIndicator = React.memo(function OfflineIndicator({ 
  isOnline, 
  pendingSyncCount 
}: { 
  isOnline: boolean; 
  pendingSyncCount: number;
}) {
  const { t } = useLocale();
  
  // Don't show anything if online with no pending syncs
  if (isOnline && pendingSyncCount === 0) return null;
  
  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="px-5 py-2"
      role="status"
      aria-live="polite"
    >
      <div className={cn(
        "flex items-center gap-3 p-3 rounded-xl border",
        isOnline 
          ? "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800"
          : "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800"
      )}>
        {isOnline ? (
          <>
            <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/50 flex items-center justify-center">
              <RefreshCw className="w-4 h-4 text-amber-600 dark:text-amber-400 animate-spin" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium text-amber-700 dark:text-amber-300">
                {t('offline.syncing')} {pendingSyncCount} item{pendingSyncCount !== 1 ? 's' : ''}
              </p>
              <p className="text-xs text-amber-600/70 dark:text-amber-400/70">
                {t('offline.uploading')}
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="w-8 h-8 rounded-lg bg-rose-100 dark:bg-rose-900/50 flex items-center justify-center">
              <WifiOff className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium text-rose-700 dark:text-rose-300">
                {t('offline.title')}
              </p>
              <p className="text-xs text-rose-600/70 dark:text-rose-400/70">
                {t('offline.willSync')}
              </p>
            </div>
            {pendingSyncCount > 0 && (
              <div className="px-2 py-1 rounded-full bg-rose-200 dark:bg-rose-800">
                <span className="text-xs font-medium text-rose-700 dark:text-rose-300">
                  {pendingSyncCount} {t('offline.pending')}
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </motion.div>
  );
});

// ═══════════════════════════════════════════════════════════════
// MODULE-LEVEL SPLASH STATE
// This survives component remounts and prevents splash on back navigation
// ═══════════════════════════════════════════════════════════════
let __splashHasBeenShown = false;
// Pre-check storage synchronously at module load to prevent splash flash on back-nav
// and on resume-from-background (where the WebView is recreated).
// This runs before React hydration, preventing even a single frame of splash.
// NOTE: pc-splash-shown is stored in sessionStorage (cleared on cold start by layout.tsx),
// so the splash ALWAYS plays on a fresh app launch. It only persists within a session.
try {
  if (typeof window !== 'undefined') {
    if (sessionStorage.getItem('return-to-profile') === 'true' ||
        sessionStorage.getItem('skip-splash') === 'true' ||
        sessionStorage.getItem('pc-splash-shown') === 'true') {
      __splashHasBeenShown = true;
    }
  }
} catch {}

// ═══════════════════════════════════════════════════════════════
// PREMIUM HOME SCREEN - Apple-Level Design
// ═══════════════════════════════════════════════════════════════

function ProgressCompanionHome() {
  const { isAuthenticated, isLoading: authLoading, user: authAccount } = useSupabaseAuth();
  const { t } = useLocale();
  const [mounted, setMounted] = useState(false);

  // PERFORMANCE: Register default API fetchers for tab prefetching.
  // This enables instant tab switches by prefetching data on hover/touch.
  // Register once on mount — fetchers are stable references.
  const prefetchRegistered = useRef(false);
  useEffect(() => {
    if (!prefetchRegistered.current) {
      registerDefaultFetchers();
      prefetchRegistered.current = true;
    }
  }, []);
  
  // SPLASH STATE - Initialize properly on client only
  // On server: always show splash (splashVisible=true, skipSplash=false)
  // On client: check if we should skip based on navigation type
  // Use module-level flag as initial state to prevent flash of splash on back-nav
  const [skipSplash, setSkipSplash] = useState(__splashHasBeenShown);
  const [splashVisible, setSplashVisible] = useState(!__splashHasBeenShown);
  const [minTimeElapsed, setMinTimeElapsed] = useState(false);
  // Controls whether the main content is interactive after splash dismissal.
  // Prevents the "frozen page" feel when React is still reconciling after data arrives.
  const [interactive, setInteractive] = useState(__splashHasBeenShown); // Skip on back-nav
  
  // Ref-based splash skip guard — survives re-renders, double effects, and state reset.
  // Once set to true, NOTHING can re-enable the splash for this component lifecycle.
  const splashSkippedRef = useRef(__splashHasBeenShown);
  
  // Check if returning from settings - go to profile tab
  const [activeTab, setActiveTab] = useState('home');
  const [isInsideCommunity, setIsInsideCommunity] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Close settings panel when user signs out (e.g., after account deletion)
  // Also clear the splash-shown flag so the splash plays again on next login
  useEffect(() => {
    if (!isAuthenticated) {
      setSettingsOpen(false);
      try { sessionStorage.removeItem('pc-splash-shown'); } catch {}
    }
  }, [isAuthenticated]);
  const [coachOpen, setCoachOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [isWorkoutTracking, setIsWorkoutTracking] = useState(false);
  const [isFoodScanning, setIsFoodScanning] = useState(false);
  
  // ═══ Active Experiment State (Home Reminder) ═══
  const [activeExperiment, setActiveExperiment] = useState<ActiveExperiment | null>(null);
  const activeExperimentFetchedRef = useRef(false);

  // Stable fetch function for active experiment
  const fetchActiveExperiment = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiFetch('/api/experiments');
      if (!res.ok) return;
      const data = await res.json();
      const active = (data.experiments || []).find(
        (e: any) => e.status === 'active'
      );
      setActiveExperiment(active ? {
        id: active.id,
        title: active.title,
        category: active.category,
        duration: active.duration,
        startDate: active.startDate,
        endDate: active.endDate,
        dailyActions: active.dailyActions || [],
      } : null);
    } catch {
      // Silent — non-critical reminder
    }
  }, [isAuthenticated]);

  // Initial fetch + background polling
  useEffect(() => {
    if (!isAuthenticated) return;
    fetchActiveExperiment();
    activeExperimentFetchedRef.current = true;
    const interval = setInterval(fetchActiveExperiment, 60000);
    return () => clearInterval(interval);
  }, [isAuthenticated, fetchActiveExperiment]);

  // Refetch when switching to Home tab (experiment may have been started/completed on another tab)
  useEffect(() => {
    if (activeTab === 'home' && isAuthenticated && activeExperimentFetchedRef.current) {
      fetchActiveExperiment();
    }
  }, [activeTab, isAuthenticated, fetchActiveExperiment]);

  // Real-time: Listen for experiment changes from profile page (start/complete)
  useEffect(() => {
    if (!isAuthenticated) return;
    const handleExperimentChanged = () => {
      fetchActiveExperiment();
    };
    window.addEventListener('progress-companion:experiment-changed', handleExperimentChanged);
    return () => {
      window.removeEventListener('progress-companion:experiment-changed', handleExperimentChanged);
    };
  }, [isAuthenticated, fetchActiveExperiment]);

  // Safety: Force unlock scroll when tab changes to prevent stuck scroll locks
  useEffect(() => {
    // Small delay to let any modal close animations complete
    const timer = setTimeout(() => {
      // Only force unlock if we're not in a modal context
      // Check if any modal-like elements are open
      const hasOpenModal = document.querySelector('[data-modal-open="true"]') || 
                           document.querySelector('[data-state="open"]');
      if (!hasOpenModal) {
        forceUnlockScroll();
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [activeTab]);
  
  // Listen for workout tracking state changes from workouts page
  useEffect(() => {
    const checkTrackingState = () => {
      const tracking = localStorage.getItem('workout-tracking') === 'true';
      setIsWorkoutTracking(tracking);
    };
    
    // Check on mount
    checkTrackingState();
    
    // Listen for storage changes (from other tabs)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'workout-tracking') {
        checkTrackingState();
      }
    };
    
    // Listen for custom event (same-tab — avoids 1-second polling)
    const handleCustomEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ active: boolean }>).detail;
      setIsWorkoutTracking(detail.active);
    };
    
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('workout-tracking-changed', handleCustomEvent);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('workout-tracking-changed', handleCustomEvent);
    };
  }, []);

  // Listen for food scanner state changes from foods page
  useEffect(() => {
    const handleScannerEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ active: boolean }>).detail;
      setIsFoodScanning(detail.active);
    };
    window.addEventListener('food-scanner-state-changed', handleScannerEvent);
    return () => {
      window.removeEventListener('food-scanner-state-changed', handleScannerEvent);
    };
  }, []);
  
  // Initialize splash state on client mount ONLY
  useEffect(() => {
    // ═══ CRITICAL: Check if this is internal navigation from settings ═══
    // This must run BEFORE any other splash logic to prevent flash.
    // The ref guard ensures that even if this effect runs multiple times
    // (React Strict Mode), the splash can never be re-enabled.
    const returnToProfile = sessionStorage.getItem('return-to-profile');
    const skipSplashFlag = sessionStorage.getItem('skip-splash');
    
    if (returnToProfile === 'true' || skipSplashFlag === 'true') {
      // Immediately lock splash skip — no future effect can undo this
      splashSkippedRef.current = true;
      __splashHasBeenShown = true;
      // Clear all splash-related sessionStorage flags
      sessionStorage.removeItem('return-to-profile');
      sessionStorage.removeItem('skip-splash');
      document.documentElement.classList.remove('no-splash');
      // Remove the inline <style> guard injected by layout.tsx — React now controls visibility
      try { document.getElementById('splash-skip-guard')?.remove(); } catch {}
      // Switch to profile tab if returning from settings
      if (returnToProfile === 'true') {
        setActiveTab('profile');
      }
      // Force splash off — use flushSync-like batching by setting state directly
      setSkipSplash(true);
      setSplashVisible(false);
      // Do NOT check navigation type — splash is permanently disabled for this mount
      return;
    }
    
    // If the ref guard is already set (from module-level check), skip everything
    if (splashSkippedRef.current) {
      setSkipSplash(true);
      setSplashVisible(false);
      return;
    }
    
    // Clean up no-splash class if present (CSS guard handled initial paint, React takes over)
    document.documentElement.classList.remove('no-splash');
    
    // Check navigation type — ONLY for non-skip scenarios
    try {
      const navEntries = performance.getEntriesByType('navigation');
      const navEntry = navEntries[0] as PerformanceNavigationTiming | undefined;
      const navigationType = navEntry?.type;
      
      // 'reload' = page refresh, 'navigate' = fresh navigation
      // 'back_forward' = browser back/forward — skip splash
      const isFreshLoad = navigationType === 'reload' || navigationType === 'navigate';
      
      if (isFreshLoad) {
        // Fresh page load or refresh - show splash
        sessionStorage.removeItem('splash-shown');
        __splashHasBeenShown = false;
        setSkipSplash(false);
        setSplashVisible(true);
      } else {
        // Back/forward or other - always skip
        splashSkippedRef.current = true;
        __splashHasBeenShown = true;
        setSkipSplash(true);
        setSplashVisible(false);
      }
    } catch {
      // Fallback: check module flag
      if (__splashHasBeenShown) {
        splashSkippedRef.current = true;
        setSkipSplash(true);
        setSplashVisible(false);
      }
    }
  }, []); // Run once on mount
  
  // Start minimum time timer (2 seconds — enough for splash animation + auth resolution)
  // Reduced from 5s: data loads in parallel during splash; blocking beyond animation
  // duration creates an unresponsive feel that is not production-ready.
  useEffect(() => {
    if (skipSplash || splashSkippedRef.current) return;

    const timer = setTimeout(() => {
      setMinTimeElapsed(true);
    }, 2000); // 2s — covers splash entrance animation + initial network round-trip

    return () => clearTimeout(timer);
  }, [skipSplash]);
  
  // Mount flag
  useEffect(() => {
    setMounted(true);
  }, []);
  
  // Dynamic safe area handling for keyboard/notch changes
  const { isVisible: isKeyboardVisible } = useKeyboardVisibility();
  
  // Global refresh lock using ref to prevent race conditions
  // This prevents tab focus refresh from triggering while context is still syncing
  const isRefreshInProgressRef = useRef(false);
  
  const activeTabRef = useRef(activeTab);
  const refreshPending = useRef(false);
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);

  useEffect(() => {
    if (!authAccount?.id || typeof BroadcastChannel === 'undefined') return;
    let channel: BroadcastChannel;
    try { channel = new BroadcastChannel('progress-companion-sync'); } catch { return; }
    channel.onmessage = event => {
      const { type, payload, userId } = event.data ?? {};
      if (userId && userId !== authAccount.id) return;
      if (type === 'TAB_CHANGE' && payload?.tab && payload.tab !== activeTabRef.current) {
        setActiveTab(payload.tab);
      }
      if (['DATA_REFRESH', 'FOOD_LOGGED', 'WORKOUT_LOGGED', 'GOAL_CHANGED'].includes(type)) {
        if (isRefreshInProgressRef.current) refreshPending.current = true;
        else void handleRefreshRef.current();
      }
    };
    return () => {
      refreshPending.current = false;
      channel.close();
    };
  }, [authAccount?.id]);

  // Listen for same-tab navigation from notification clicks
  // The notification provider dispatches a custom DOM event because
  // BroadcastChannel only delivers to OTHER browsing contexts.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleNavigate = (event: Event) => {
      const { tab, path } = (event as CustomEvent).detail || {};
      if (tab && tab !== activeTabRef.current) {
        setActiveTab(tab);
      }
      // Handle path-based navigation (non-tab routes)
      if (path === '/coach') {
        setCoachOpen(true);
      }
    };

    window.addEventListener('progress-companion:navigate', handleNavigate);
    return () => {
      window.removeEventListener('progress-companion:navigate', handleNavigate);
    };
  }, []);
  
  // Global Context - All data is shared across all pages
  const {
    user,
    userSettings,
    userLoading,
    targets,
    targetsLoading,
    nutrition,
    nutritionLoading,
    refetchNutrition, refetchUser, refetchTargets, refetchMeasurements,
    refetchHydration, refetchSteps, refetchAnalytics, refetchHomeInsights,
    foodLogEntries, selectedFoodDate, goToToday,
    foodLogLoading,
    refetchFoodLog,
    latestWeight,
    measurements,
    measurementsLoading,
    workoutSummary,
    workoutsLoading,
    refetchWorkouts,
    hydration,
    hydrationLoading,
    steps,
    stepsLoading,
    analyticsData,
    analyticsLoading,
    userProfile,
    targets: targetsData,
    isOnline,
    offlineStats,
    xpLoading,
    supplementsLoading,
    homeInsights,
    homeInsightsLoading,
    weeklyPlannerLoading,
    notificationsLoading,
    userFoodsLoading,
    progressPhotosLoading,
    supplementCatalogLoading,
    initialDataLoaded,
  } = useApp();
  
  // ═══════════════════════════════════════════════════════════════
  // STABLE PRIMITIVE EXTRACTION (Prevents excessive re-renders)
  // ═══════════════════════════════════════════════════════════════
  // Deep objects like `targets` and `analyticsData` create new references
  // on every parent render. Extract stable primitives for useMemo deps.
  
  // Extract target primitives with stable references
  const primaryGoal = targets?.primaryGoal;
  const targetCalories = targets?.calories;
  const targetProtein = targets?.protein;
  
  // Extract analytics primitives with stable references  
  const analyticsCaloricBalanceScore = analyticsData?.nutrition?.caloricBalanceScore;
  const analyticsProteinScore = analyticsData?.nutrition?.proteinScore;
  const analyticsVolumeScore = analyticsData?.training?.volumeScore;
  const analyticsRecoveryScore = analyticsData?.training?.recoveryScore;
  const analyticsTrend = analyticsData?.trend;
  const analyticsPercentChange = analyticsData?.percentChange;
  const analyticsBodyFat = analyticsData?.bodyComposition?.currentBodyFat;
  const profileTargetWeightKg = userProfile?.targetWeightKg;

  // Live timestamp that updates every minute to keep greeting accurate
  const [currentTimestamp, setCurrentTimestamp] = useState(() => new Date());
  
  // Update timestamp every minute to ensure greeting stays correct after midnight
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTimestamp(new Date());
    }, 60000); // Update every minute
    
    return () => clearInterval(interval);
  }, []);
  
  // The food diary may be showing a previous day when returning Home.
  const homeDate = format(currentTimestamp, 'yyyy-MM-dd');
  useEffect(() => {
    if (activeTab === 'home' && selectedFoodDate !== homeDate) goToToday();
  }, [activeTab, selectedFoodDate, homeDate, goToToday]);

  // The diary contains only one day. The profile includes food and workout history.
  const userStreak = Math.max(user?.streak ?? 0,
    selectedFoodDate === homeDate && foodLogEntries.length ? 1 : 0);

  // REMOVED: dataVersion watcher was causing excessive refetches
  // The context already handles data synchronization through its own effects
  // Cross-component updates are handled by the context's refreshAll mechanism
  
  // Compute intelligent greeting using computed userStreak (deterministic)
  // PRIORITY: Always show time-based greeting first, then userName
  // Streak info is shown separately in the insight line below greeting
  const greeting = useMemo(() => {
    const hour = currentTimestamp.getHours();
    // Always return time-based greeting - streak info is in the insight line
    return hour < 12 ? t('home.greeting.morning') : hour < 17 ? t('home.greeting.afternoon') : t('home.greeting.evening');
  }, [currentTimestamp, t]);
  
  // ═══════════════════════════════════════════════════════════════
  // GOAL-AWARE BODY INTELLIGENCE SCORE
  // ═══════════════════════════════════════════════════════════════
  
  /**
   * Body Intelligence Score (0-100) - Goal-Aware Calculation
   * 
   * Weights are dynamically adjusted based on user's primary goal:
   * - fat_loss: Prioritize calorie deficit adherence, protein retention, activity
   * - muscle_gain: Prioritize protein intake, workout intensity, calorie surplus
   * - recomposition: Balance muscle preservation with fat loss
   * - maintenance: Equal balance of all health factors
   * 
   * When analytics data is available, uses computed scores (caloricBalanceScore, 
   * proteinScore, recoveryScore) for more accurate assessment.
   */
  // Stabilize body score with ref to prevent rapid recalculation
  const bodyScoreRef = useRef<{ score: number; confidence: number; isDefaultGoal: boolean } | null>(null);
  const lastBodyScoreInputsRef = useRef<string>('');
  
  const bodyScore = useMemo(() => {
    // Get goal with explicit warning for default assumption
    // Use stable primitive extracted at component level
    const explicitGoal = primaryGoal?.toLowerCase();
    const goal = explicitGoal || 'maintenance';
    const isDefaultGoal = !explicitGoal; // Flag for UI warning
    
    // Create a hash of inputs to detect actual changes vs object reference changes
    const inputHash = JSON.stringify({
      goal,
      calCurr: nutrition.calories.current,
      calTarg: nutrition.calories.target,
      proCurr: nutrition.protein.current,
      proTarg: nutrition.protein.target,
      workoutCal: workoutSummary?.totalCalories,
      workoutCount: workoutSummary?.workoutCount,
      hydrationCurr: hydration.current,
      hydrationTarg: hydration.target,
      streak: userStreak,
      analyticsCal: analyticsCaloricBalanceScore,
      analyticsPro: analyticsProteinScore,
      analyticsVol: analyticsVolumeScore,
      analyticsRec: analyticsRecoveryScore,
      analyticsTrend: analyticsTrend,
      analyticsPct: analyticsPercentChange,
      foodLogLen: foodLogEntries?.length,
    });
    
    // If inputs haven't actually changed, return cached result
    if (inputHash === lastBodyScoreInputsRef.current && bodyScoreRef.current) {
      return bodyScoreRef.current;
    }
    lastBodyScoreInputsRef.current = inputHash;
    
    // ═══════════════════════════════════════════════════════════
    // ADAPTIVE WEIGHT CONFIGURATIONS
    // Weights can be adjusted based on user behavior patterns
    // ═══════════════════════════════════════════════════════════
    const BASE_GOAL_WEIGHTS: Record<string, {
      calories: number;
      protein: number;
      workout: number;
      hydration: number;
      streak: number;
      trend: number;
    }> = {
      fat_loss: {
        // For fat loss: calorie deficit is primary, protein preserves muscle, activity burns fat
        calories: 30,  // Highest - tracking deficit is critical
        protein: 25,   // High - prevent muscle loss during deficit
        workout: 20,   // Important - additional calorie burn
        hydration: 10, // Moderate - supports metabolism
        streak: 10,    // Moderate - consistency matters
        trend: 5,      // Lower - weight will fluctuate
      },
      muscle_gain: {
        // For muscle gain: protein and workout are primary, surplus is managed
        calories: 15,  // Lower - surplus is easier to hit
        protein: 30,   // Highest - muscle building blocks
        workout: 30,   // Highest - stimulus for growth
        hydration: 10, // Moderate - supports recovery
        streak: 10,    // Moderate - consistency in training
        trend: 5,      // Lower - gradual weight gain expected
      },
      recomposition: {
        // For recomposition: balance between building muscle and losing fat
        calories: 20,  // Moderate - need controlled deficit
        protein: 25,   // High - essential for both goals
        workout: 25,   // High - drives both processes
        hydration: 10, // Moderate
        streak: 10,    // Moderate
        trend: 10,     // Higher - tracking body composition change
      },
      maintenance: {
        // For maintenance: equal balance of all health factors
        calories: 20,
        protein: 20,
        workout: 20,
        hydration: 15,
        streak: 15,
        trend: 10,
      },
    };
    
    // Calculate adaptive weights based on user behavior
    // If user has more workouts than food logs, increase workout weight
    const workoutCount = workoutSummary?.workoutCount || 0;
    const foodLogCount = foodLogEntries?.length || 0;
    const activityBias = workoutCount > foodLogCount ? 1.1 : 1.0; // Boost workout weight if more active
    
    const weights = { ...BASE_GOAL_WEIGHTS[goal] || BASE_GOAL_WEIGHTS.maintenance };
    // Apply adaptive adjustment
    weights.workout = Math.min(35, Math.round(weights.workout * activityBias));
    // Rebalance other weights
    const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0);
    if (totalWeight !== 100) {
      const scale = 100 / totalWeight;
      Object.keys(weights).forEach(key => {
        weights[key as keyof typeof weights] = Math.round(weights[key as keyof typeof weights] * scale);
      });
    }
    
    // Track confidence for the score
    let scoreConfidence = 100;
    if (isDefaultGoal) scoreConfidence -= 20; // Less confident if goal is assumed
    
    // ═══════════════════════════════════════════════════════════
    // USE ANALYTICS SCORES WHEN AVAILABLE (more accurate)
    // ═══════════════════════════════════════════════════════════
    
    let calorieScore: number;
    let proteinScore: number;
    let workoutScore: number;
    let trendScore: number;
    
    // Check if analytics data is available using stable primitive references
    const hasAnalyticsData = analyticsCaloricBalanceScore !== undefined || 
                              analyticsProteinScore !== undefined;
    
    if (hasAnalyticsData && !analyticsLoading) {
      // Use pre-calculated analytics scores (0-100 scale)
      
      // Calorie score from analytics caloricBalanceScore
      // This considers not just hitting target but timing and consistency
      calorieScore = (analyticsCaloricBalanceScore || 50) / 100 * weights.calories;
      
      // Protein score from analytics
      proteinScore = (analyticsProteinScore || 50) / 100 * weights.protein;
      
      // Workout score from training volume and recovery
      const volumeScore = analyticsVolumeScore || 50;
      const recoveryScore = analyticsRecoveryScore || 50;
      workoutScore = ((volumeScore * 0.6 + recoveryScore * 0.4) / 100) * weights.workout;
      
      // Trend score based on goal alignment
      const weightTrend = analyticsTrend;
      const percentChange = analyticsPercentChange || 0;
      
      if (goal === 'fat_loss') {
        trendScore = weightTrend === 'up' 
          ? weights.trend * Math.min(0.5 + Math.abs(percentChange) / 20, 1)
          : weightTrend === 'down' 
          ? weights.trend * 0.3  // Gaining weight when trying to lose
          : weights.trend * 0.7; // Stable
      } else if (goal === 'muscle_gain') {
        trendScore = weightTrend === 'down'
          ? weights.trend * Math.min(0.5 + Math.abs(percentChange) / 20, 1)
          : weightTrend === 'up'
          ? weights.trend * 0.3  // Losing weight when trying to gain
          : weights.trend * 0.7;
      } else {
        trendScore = weights.trend * 0.7; // Neutral for maintenance/recomp
      }
    } else {
      // Fallback: Calculate from current data when analytics not available
      const calorieTarget = nutrition.calories.target || 0;
      const calorieProgress = Math.min((nutrition.calories.current || 0) / Math.max(calorieTarget, 1), 1.5);
      
      const proteinTarget = nutrition.protein.target || 0;
      const proteinProgress = Math.min((nutrition.protein.current || 0) / Math.max(proteinTarget, 1), 1.5);
      
      const workoutProgress = Math.min((workoutSummary?.totalCalories || 0) / Math.max(300, 1), 1.5);
      
      // For fat_loss, exceeding calories is negative; for muscle_gain, it can be positive
      if (goal === 'fat_loss' && calorieProgress > 1) {
        calorieScore = weights.calories * Math.max(0.5 - (calorieProgress - 1), 0.2);
      } else if (goal === 'muscle_gain' && calorieProgress < 0.9) {
        calorieScore = weights.calories * calorieProgress * 0.8; // Penalty for undereating
      } else {
        calorieScore = Math.min(calorieProgress * weights.calories, weights.calories);
      }
      
      proteinScore = Math.min(proteinProgress * weights.protein, weights.protein);
      workoutScore = Math.min(workoutProgress * weights.workout, weights.workout);
      trendScore = weights.trend * 0.5; // Neutral when no trend data
    }
    
    // ═══════════════════════════════════════════════════════════
    // HYDRATION AND STREAK (always calculated from current data)
    // ═══════════════════════════════════════════════════════════
    const hydrationTarget = hydration.target || 0;
    const hydrationProgress = Math.min((hydration.current || 0) / Math.max(hydrationTarget, 1), 1.5);
    const hydrationScore = Math.min(hydrationProgress * weights.hydration, weights.hydration);
    
    const streakProgress = Math.min(userStreak / 30, 1); // 30 days = max streak bonus
    const streakScore = streakProgress * weights.streak;
    
    // ═══════════════════════════════════════════════════════════
    // FINAL SCORE
    // ═══════════════════════════════════════════════════════════
    const finalScore = Math.round(
      Math.max(0, Math.min(100, calorieScore + proteinScore + workoutScore + hydrationScore + streakScore + trendScore))
    );

    // Reduce confidence if analytics data is not available
    if (!hasAnalyticsData || analyticsLoading) scoreConfidence -= 30;
    if (!workoutSummary) scoreConfidence -= 10;
    if (foodLogCount < 3) scoreConfidence -= 15; // Not enough food data

    const result = { score: finalScore, confidence: Math.max(20, scoreConfidence), isDefaultGoal };
    bodyScoreRef.current = result;
    return result;
  }, [
    // Use stable primitives instead of deep object references
    primaryGoal,
    nutrition.calories.current,
    nutrition.calories.target,
    nutrition.protein.current,
    nutrition.protein.target,
    workoutSummary?.totalCalories,
    workoutSummary?.workoutCount,
    hydration.current,
    hydration.target,
    userStreak,
    // Stable analytics primitives instead of analyticsData object
    analyticsCaloricBalanceScore,
    analyticsProteinScore,
    analyticsVolumeScore,
    analyticsRecoveryScore,
    analyticsTrend,
    analyticsPercentChange,
    foodLogEntries?.length,
  ]);

  // Destructure body score results
  const { score: bodyScoreValue, confidence: bodyScoreConfidence, isDefaultGoal } = bodyScore;

  // ─── AI Home Insights ──────────────────────────────────────
  // Read from context — preloaded during splash screen
  const aiInsightText = homeInsights?.bodyIntelligenceInsight || undefined;
  const aiInsightSource = homeInsights?.source;
  const aiAggregateData = homeInsights?.aggregateData || null;
  const aiInsightsList = homeInsights?.insights || [];

  // Progress trend
  const progressTrend = useMemo(() => {
    if (latestWeight && measurements.length > 1) {
      const prev = measurements[1]?.value;
      const curr = latestWeight.value;
      if (curr < prev) return 'up';
      if (curr > prev) return 'down';
    }
    return 'stable';
  }, [latestWeight, measurements]);

  // Tabs - Unified Living System
  const tabs = [
    { id: 'home', label: t('nav.home'), icon: Home },
    { id: 'workouts', label: t('nav.workouts'), icon: Activity },
    { id: 'foods', label: t('nav.foods'), icon: Utensils },
    { id: 'community', label: t('nav.community'), icon: Users },
    { id: 'analytics', label: t('nav.intelligence'), icon: BarChart3 },
    { id: 'profile', label: t('nav.profile'), icon: User },
  ];

  // Tab IDs for prefetch (stable reference)
  const tabIds = tabs.map(t => t.id);
  
  // Pull to refresh with proper error handling and state recovery
  // Uses ref-based lock to prevent race conditions with tab focus refresh
  const handleRefresh = useCallback(async (includeInsights = true): Promise<void> => {
    // Check ref-based lock first (prevents race with tab focus)
    if (isRefreshInProgressRef.current) return;
    
    // Set both state and ref lock
    isRefreshInProgressRef.current = true;
    setIsRefreshing(true);
    setRefreshError(null);
    
    try {
      // Use Promise.allSettled to ensure all requests complete even if some fail
      const results = await Promise.allSettled([
        refetchUser(), refetchTargets(), refetchNutrition(), refetchFoodLog(),
        refetchWorkouts(), refetchMeasurements(), refetchHydration(), refetchSteps(),
        refetchAnalytics(), ...(includeInsights ? [refetchHomeInsights()] : []),
      ]);
      
      // Check for any failures
      const failures = results.filter(r => r.status === 'rejected');
      if (failures.length > 0) {
        const errorMessage = failures.length === results.length
          ? 'Failed to refresh data. Please check your connection.'
          : 'Some data failed to refresh.';
        setRefreshError(errorMessage);
        
        // Auto-clear error after 5 seconds
        setTimeout(() => setRefreshError(null), 5000);
      }
    } catch (error) {
      // Log error only in development to avoid exposing internal structure
      devError('Unexpected error refreshing data:', error);
      setRefreshError('An unexpected error occurred. Please try again.');
      
      // Auto-clear error after 5 seconds
      setTimeout(() => setRefreshError(null), 5000);
    } finally {
      // Always clear both loading state and ref lock
      setIsRefreshing(false);
      isRefreshInProgressRef.current = false;
      if (refreshPending.current) {
        refreshPending.current = false;
        void handleRefreshRef.current();
      }
    }
  }, [refetchUser, refetchTargets, refetchNutrition, refetchFoodLog, refetchWorkouts,
    refetchMeasurements, refetchHydration, refetchSteps, refetchAnalytics, refetchHomeInsights]);

  // Keep handleRefreshRef in sync so BroadcastChannel handler always calls latest version
  const handleRefreshRef = useRef(handleRefresh);
  useEffect(() => { handleRefreshRef.current = handleRefresh; }, [handleRefresh]);
  
  // Tab focus refresh - automatically refresh data when user returns to tab
  // Uses ref-based check to prevent race conditions with ongoing refresh
  // Increased throttle to 30 seconds to prevent excessive API calls
  const lastTabFocusRefreshRef = useRef(0);
  
  useTabFocus(
    useCallback(() => {
      // Check ref lock to prevent race condition
      if (!isAuthenticated || isRefreshInProgressRef.current) return;
      
      // Only refresh if more than 30 seconds since last tab focus refresh
      const now = Date.now();
      if (now - lastTabFocusRefreshRef.current < 30000) return;
      lastTabFocusRefreshRef.current = now;
      
      void handleRefresh(false);
    }, [isAuthenticated, handleRefresh]),
    [isAuthenticated, handleRefresh],
    { throttleMs: 30000 } // Minimum 30 seconds between tab focus refreshes
  );
  
  // Onboarding completion removed — personalization handled by SetupModal
  
  // ═══════════════════════════════════════════════════════════════
  // DATA LOADING — All data fetched during splash
  // The splash screen covers the full data fetch cycle so the user
  // never sees loading spinners or empty states after splash dismisses.
  // All 9 parallel fetches (user, targets, nutrition, food log,
  // measurements, workouts, hydration, steps, analytics) start
  // immediately via refreshAll() and the splash waits for all to settle.
  // ═══════════════════════════════════════════════════════════════

  // ═══ ALL DATA LOADING ═══
  // Splash waits for ALL data so the home page appears fully ready.
  // refreshAll() starts all 17 fetches in parallel during splash — no sequential waits.
  // The safety timeout (8s) prevents infinite splash if a fetch hangs.
  const isCriticalDataLoading = isAuthenticated && (
    !user?.id ||
    !userSettings ||
    !targets ||
    userLoading ||
    targetsLoading ||
    nutritionLoading ||
    foodLogLoading
  );

  const isBackgroundDataLoading = 
    measurementsLoading ||
    workoutsLoading ||
    hydrationLoading ||
    stepsLoading ||
    analyticsLoading ||
    xpLoading ||
    supplementsLoading ||
    homeInsightsLoading ||
    weeklyPlannerLoading ||
    notificationsLoading ||
    userFoodsLoading ||
    progressPhotosLoading ||
    supplementCatalogLoading;

  // All data: splash waits for everything so home page is instantly ready
  const isAllDataLoading = isCriticalDataLoading || isBackgroundDataLoading;

  // App ready once refreshAll() has resolved AND all data is loaded.
  // initialDataLoaded is the key gate — it only becomes true after refreshAll()
  // has fully resolved (all 17 fetches settled). This prevents the bug where
  // loading flags are prematurely false (reset by "unauthenticated user" effects)
  // while fetchUser hasn't completed yet, causing a visible double-reload.
  // Auth gate prevents flash of login → home (isAuthenticated starts false).
  const isAppReadyComputed = !authLoading && (!isAuthenticated || (initialDataLoaded && !isAllDataLoading));

  // STABLE READY GATE: Once isAppReady becomes true, it latches to true.
  // This prevents the splash screen from "reloading" if loading states briefly
  // flicker back to true (e.g., from a re-fetch triggered by auth state changes,
  // visibility change, or event subscriptions). Once the app is ready, it stays ready.
  const appReadyLatchedRef = useRef(false);
  if (isAppReadyComputed) appReadyLatchedRef.current = true;
  const isAppReady = appReadyLatchedRef.current;

  // Track when heavy UI computations are done (body score, AI insights, etc.)
  const [heavyComputationsDone, setHeavyComputationsDone] = useState(false);
  // Latch: once heavyComputationsDone is true, it stays true
  const heavyComputationsLatchedRef = useRef(false);

  // Defer heavy computations until after data is loaded
  // This prevents blocking the main thread during splash
  useEffect(() => {
    if (!isAppReady || heavyComputationsLatchedRef.current) return;

    // Use requestIdleCallback to run heavy computations during idle time
    // This ensures the UI remains responsive
    const runHeavyComputations = () => {
      // Small delay to let React finish initial render
      setTimeout(() => {
        heavyComputationsLatchedRef.current = true;
        setHeavyComputationsDone(true);
      }, 100);
    };

    if ('requestIdleCallback' in window) {
      requestIdleCallback(runHeavyComputations, { timeout: 500 });
    } else {
      runHeavyComputations();
    }
  }, [isAppReady]);
  
  // ═══════════════════════════════════════════════════════════════
  // SPLASH SCREEN LOGIC - Wait for ALL data + preload lazy tabs
  // ═══════════════════════════════════════════════════════════════
  
  // Preload lazy tab chunks during splash so tabs are instant on first tap
  useEffect(() => {
    if (!splashVisible || skipSplash) return;
    // Use requestIdleCallback to preload chunks without blocking splash animation
    const preload = (fn: () => Promise<unknown>) => {
      if ('requestIdleCallback' in window) {
        requestIdleCallback(() => fn().catch(() => {}));
      } else {
        setTimeout(() => fn().catch(() => {}), 100);
      }
    };
    preload(() => import('@/components/fitness/foods-page'));
    preload(() => import('@/components/fitness/workouts-page-v2'));
    preload(() => import('@/components/fitness/analytics-page'));
    preload(() => import('@/components/fitness/profile-page'));
    preload(() => import('@/components/iron-coach/iron-coach-chat'));
    preload(() => import('@/components/settings/SettingsPage'));
  }, [splashVisible, skipSplash]);

  // Dismiss splash when: critical data is ready, minimum time elapsed,
  // and heavy computations are done. Background data loads after splash —
  // secondary sections show loading states until their data arrives.
  // The inner SplashScreen handles its own exit animation (150ms delay + 500ms CSS).
  // We unlock interaction + scroll immediately so the page is usable the instant splash fades.
  // Compute a STABLE isLoading for the splash: once all conditions are met (false),
  // it latches to false permanently. This prevents the splash from "reloading" if
  // any upstream loading state briefly flickers back to true.
  const splashLoadingComputed = !isAppReady || !minTimeElapsed || !heavyComputationsDone;
  const splashLoadingLatchedRef = useRef(true);
  if (!splashLoadingComputed) splashLoadingLatchedRef.current = false;

  useEffect(() => {
    // If splash was skipped (back nav, return from settings), never show it
    if (skipSplash || splashSkippedRef.current) return;

    // Wait until conditions are met:
    // - Auth check complete + critical data loaded (isAppReady)
    // - Heavy computations done (body score, etc.)
    // - Minimum splash animation time elapsed
    if (isAppReady && heavyComputationsDone && minTimeElapsed && splashVisible) {
      // Unlock interaction + scroll immediately — the user can scroll as splash fades out.
      // forceUnlockScroll ensures the body is scrollable even if SplashScreen's
      // internal scroll lock hasn't cleaned up yet (isLoading may still be true).
      setInteractive(true);
      forceUnlockScroll();
      __splashHasBeenShown = true;
      sessionStorage.setItem('splash-shown', 'true');
      // Persist to sessionStorage so resume-from-background skips splash
      try { sessionStorage.setItem('pc-splash-shown', 'true'); } catch {}

      // Delay removing splash from DOM only long enough for the exit animation to play.
      // Inner exit animation: 150ms delay + 500ms CSS transition = ~650ms total.
      const timer = setTimeout(() => {
        setSplashVisible(false);
      }, 700); // 700ms — covers inner exit animation (650ms) + small buffer

      return () => clearTimeout(timer);
    }
  }, [isAppReady, heavyComputationsDone, minTimeElapsed, splashVisible, skipSplash]);
  
  // Track when splash overlay is fully gone from DOM (after fade animation)
  // This unmounts the SplashScreen component, releasing its internal scroll lock
  const [splashGone, setSplashGone] = useState(__splashHasBeenShown);

  useEffect(() => {
    // Once splashVisible is false and the CSS fade animation completes (~800ms),
    // mark splash as fully gone so we can unmount the SplashScreen component.
    // Unmounting triggers its cleanup effects which release the body scroll lock.
    if (!splashVisible && !splashGone) {
      const timer = setTimeout(() => setSplashGone(true), 800);
      return () => clearTimeout(timer);
    }
  }, [splashVisible, splashGone]);

  // Safety timeout - max 8 seconds to prevent infinite splash
  // 8s accounts for all 17 parallel fetches on slow networks.
  // If some background fetches haven't resolved by 8s, we dismiss splash anyway
  // and those sections will show loading states until they resolve.
  useEffect(() => {
    if (skipSplash || splashSkippedRef.current || !splashVisible) return;

    const timer = setTimeout(() => {
      setInteractive(true);
      setSplashVisible(false);
      setHeavyComputationsDone(true);
      __splashHasBeenShown = true;
      splashSkippedRef.current = true;
      sessionStorage.setItem('splash-shown', 'true');
      // Persist to sessionStorage so resume-from-background skips splash
      try { sessionStorage.setItem('pc-splash-shown', 'true'); } catch {}
      // Force unlock scroll — the SplashScreen's internal lock
      // may not release if isLoading is still true (slow background fetches)
      forceUnlockScroll();
    }, 8000); // 8s hard max

    return () => clearTimeout(timer);
  }, [skipSplash, splashVisible]);
  
  // ═══════════════════════════════════════════════════════════════
  // RENDER - Content always visible, splash overlays until ready
  // ═══════════════════════════════════════════════════════════════
  
  return (
    <>
      {/* ═══ MAIN CONTENT LAYER (always renders behind splash) ═══ */}
      {!isAuthenticated ? (
        // Auth screen — never block interaction
        <SupabaseAuthScreen />
      ) : (
        // Main app content — block taps until React has finished rendering after splash
        <div 
          className="fixed inset-0 bg-background flex flex-col overflow-hidden"
          style={!interactive ? { pointerEvents: 'none' } : undefined}
        >
          {/* Skip Link for Keyboard Navigation */}
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-emerald-500 focus:text-white focus:rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            {t('skipToContent')}
          </a>
          
          {/* Dynamic Safe Area - Top (handles notch/Dynamic Island) */}
          <div 
            className="safe-area-top-spacer" 
            aria-hidden="true"
          />
          
          {/* Main Content */}
          <main
            id="main-content"
            className="flex-1 overflow-hidden relative -webkit-overflow-scrolling-touch gymbro-page-subtle gymbro-page-subtle-strong"
            style={{ WebkitOverflowScrolling: 'touch', willChange: 'auto' }}
            role="main"
            aria-label="Main content area"
          >
            {/* Tab content — all tabs stay mounted, only active is visible (preserves state & scroll) */}
            <div
              className={cn('tab-panel absolute inset-0 overflow-y-auto', activeTab === 'home' ? 'tab-panel-active' : 'tab-panel-inactive', !isWorkoutTracking && 'pb-28')}
              role="region"
              aria-label="Home dashboard"
              aria-hidden={activeTab !== 'home'}
            >
                  <ErrorBoundary 
                    onReset={handleRefresh} 
                    showDetails={process.env.NODE_ENV === 'development'}
                  >
                    {/* ═══ REFRESH ERROR TOAST ═══ */}
                    {refreshError && (
                      <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="mx-5 my-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800"
                        role="alert"
                        aria-live="polite"
                      >
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-500" />
                          <p className="text-sm text-rose-700 dark:text-rose-300">{refreshError}</p>
                        </div>
                      </motion.div>
                    )}
                    
                    {/* ═══ DYNAMIC IDENTITY HEADER ═══ */}
                <IdentityHeader
                  name={user?.name || 'User'}
                  avatarUrl={user?.avatarUrl}
                  greeting={greeting}
                  bodyScore={bodyScoreValue}
                  trend={progressTrend}
                  streak={userStreak}
                  scoreConfidence={bodyScoreConfidence}
                  isDefaultGoal={isDefaultGoal}
                />

                {/* ═══ ACTIVE EXPERIMENT REMINDER ═══ */}
                {activeExperiment && (
                  <ExperimentReminderCard
                    experiment={activeExperiment}
                    onViewDetails={() => setActiveTab('profile')}
                  />
                )}
                
                {/* ═══ OFFLINE INDICATOR ═══ */}
                <OfflineIndicator 
                  isOnline={isOnline} 
                  pendingSyncCount={(offlineStats?.unsyncedCount || 0) + (offlineStats?.unsyncedFoodCount || 0)}
                />
                
                {/* ═══ TODAY'S TIMELINE (Today's Fuel) ═══ */}
                {selectedFoodDate === homeDate ? <TodayTimeline
                  entries={foodLogEntries}
                  nutrition={nutrition}
                  onAddFood={() => setActiveTab('foods')}
                  currentTimestamp={currentTimestamp}
                  calorieTargetMode={
                    Number(userSettings?.customCalorieTarget ?? NaN) > 0 ||
                    Boolean(targets?.customCaloriesApplied)
                      ? 'custom'
                      : 'auto'
                  }
                /> : <div className="h-40 animate-pulse rounded-3xl bg-muted" aria-busy="true" />}
                
                {/* ═══ BODY INTELLIGENCE CARD ═══ */}
                <BodyIntelligenceCard
                  bodyScore={bodyScoreValue}
                  hydration={hydration}
                  workoutSummary={workoutSummary}
                  weight={latestWeight}
                  trend={progressTrend}
                  streak={userStreak}
                  isLoading={isBackgroundDataLoading && bodyScoreValue === 0}
                  currentTimestamp={currentTimestamp}
                  scoreConfidence={bodyScoreConfidence}
                  isDefaultGoal={isDefaultGoal}
                  aiInsight={aiInsightText}
                  insightSource={aiInsightSource}
                  aiAggregateData={aiAggregateData}
                  aiInsightsList={aiInsightsList}
                />

                {/* ═══ LIVE PROGRESS MIRROR ═══ */}
                <ProgressMirrorPreview
                  trend={progressTrend}
                  weight={latestWeight?.value}
                  weightUnit={latestWeight?.unit}
                  bodyFat={analyticsBodyFat}
                  targetWeightKg={profileTargetWeightKg}
                  units={userSettings?.units}
                />
              </ErrorBoundary>
            </div>
            
            <div
              className={cn('tab-panel absolute inset-0 overflow-y-auto', activeTab === 'foods' ? 'tab-panel-active' : 'tab-panel-inactive', !isWorkoutTracking && 'pb-28')}
              role="region"
              aria-label="Foods and nutrition tracking"
              aria-hidden={activeTab !== 'foods'}
            >
              <ErrorBoundary showDetails={process.env.NODE_ENV === 'development'}>
                <Suspense fallback={null}>
                  <FoodsPage />
                </Suspense>
              </ErrorBoundary>
            </div>
            
            <div
              className={cn('tab-panel absolute inset-0 overflow-hidden', activeTab === 'community' ? 'tab-panel-active' : 'tab-panel-inactive')}
              role="region"
              aria-label="Community"
              aria-hidden={activeTab !== 'community'}
            >
              <ErrorBoundary showDetails={process.env.NODE_ENV === 'development'}>
                <Suspense fallback={null}>
                  <CommunityPage onDepthChange={setIsInsideCommunity} />
                </Suspense>
              </ErrorBoundary>
            </div>
            
            <div
              className={cn('tab-panel absolute inset-0 overflow-y-auto', activeTab === 'workouts' ? 'tab-panel-active' : 'tab-panel-inactive', !isWorkoutTracking && 'pb-28')}
              role="region"
              aria-label="Workouts and activity tracking"
              aria-hidden={activeTab !== 'workouts'}
            >
              <ErrorBoundary showDetails={process.env.NODE_ENV === 'development'}>
                <Suspense fallback={null}>
                  <WorkoutsPage />
                </Suspense>
              </ErrorBoundary>
            </div>
            
            <div
              className={cn('tab-panel absolute inset-0 overflow-y-auto', activeTab === 'analytics' ? 'tab-panel-active' : 'tab-panel-inactive', !isWorkoutTracking && 'pb-28')}
              role="region"
              aria-label="Analytics and insights"
              aria-hidden={activeTab !== 'analytics'}
            >
              <ErrorBoundary showDetails={process.env.NODE_ENV === 'development'}>
                <Suspense fallback={null}>
                  <AnalyticsPage />
                </Suspense>
              </ErrorBoundary>
            </div>
            
            <div
              className={cn('tab-panel absolute inset-0 overflow-y-auto', activeTab === 'profile' ? 'tab-panel-active' : 'tab-panel-inactive', !isWorkoutTracking && 'pb-28')}
              role="region"
              aria-label="User profile and settings"
              aria-hidden={activeTab !== 'profile'}
            >
              <div className="px-4 py-4">
                <ErrorBoundary showDetails={process.env.NODE_ENV === 'development'}>
                  <Suspense fallback={null}>
                    <ProfilePage onOpenSettings={() => setSettingsOpen(true)} />
                  </Suspense>
                </ErrorBoundary>
              </div>
            </div>
      </main>
      
      {/* Screen Reader Announcements */}
      <div 
        role="status" 
        aria-live="polite" 
        aria-atomic="true"
        className="sr-only"
      >
        {activeTab === 'home' && 'Home dashboard loaded'}
        {activeTab === 'foods' && 'Foods tracking page loaded'}
        {activeTab === 'community' && 'Community page loaded'}
        {activeTab === 'workouts' && 'Workouts tracking page loaded'}
        {activeTab === 'analytics' && 'Analytics page loaded'}
        {activeTab === 'profile' && 'Profile page loaded'}
      </div>
      

      
      {/* ═══ CONNECTED FLOATING DOCK ═══ */}
      {/* Hidden during workout tracking or food scanning */}
      {!isWorkoutTracking && !isInsideCommunity && !isFoodScanning && (
        <nav
          className="fixed bottom-3 left-0 right-0 z-40"
          role="navigation"
          aria-label="Main navigation"
        >
          <div className="flex justify-center px-4">
            <div className="inline-flex items-center gap-1 rounded-[1.75rem] bg-white/70 dark:bg-white/10 backdrop-blur-2xl border border-white/50 dark:border-white/10 shadow-lg shadow-black/[0.06] dark:shadow-black/30 px-1.5 py-1.5">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    onPointerEnter={() => prefetchTab(tab.id as any, user?.id)}
                    onTouchStart={() => prefetchTab(tab.id as any, user?.id)}
                    aria-current={isActive ? "page" : undefined}
                    aria-label={tab.label}
                    tabIndex={isActive ? 0 : -1}
                    className={cn(
                      "relative flex items-center justify-center w-12 h-12 rounded-[1.35rem] transition-all duration-300 ease-out btn-press",
                      isActive
                        ? "bg-emerald-500/15 dark:bg-emerald-400/15 text-emerald-500 dark:text-emerald-400"
                        : "text-muted-foreground/40 hover:text-muted-foreground/70 active:scale-92"
                    )}
                  >
                    <Icon className="w-[21px] h-[21px]" strokeWidth={isActive ? 2.2 : 1.5} />
                  </button>
                );
              })}
            </div>
          </div>
        </nav>
      )}
      

      
      {/* Iron Coach - Premium AI Assistant */}
      <Suspense fallback={null}>
        <IronCoach hideFab={isWorkoutTracking || activeTab !== 'home'} />
      </Suspense>
    </div>
      )}
      
      {/* ═══ SETTINGS SHEET - Embedded full-height panel (no route change) ═══ */}
      <Suspense fallback={null}>
        <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
          <SheetContent side="right" className="w-full sm:max-w-lg p-0 overflow-y-auto" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
            <SheetHeader className="sr-only">
              <SheetTitle>{t('settings.title')}</SheetTitle>
              <SheetDescription>App settings</SheetDescription>
            </SheetHeader>
            <ErrorBoundary>
              <SettingsSheet />
            </ErrorBoundary>
          </SheetContent>
        </Sheet>
      </Suspense>

      {/* ═══ SPLASH SCREEN OVERLAY - Waits until app ready, fades out smoothly ═══ */}
      {/* Background uses --splash-bg CSS variable set by layout.tsx inline script
          (reads localStorage before React hydrates). The dynamic SplashScreen
          component loads client-side with the correct theme — zero flash. */}
      {/* splashGone unmounts the entire overlay after the fade animation completes.
          This is critical: the SplashScreen component holds a body scroll lock that
          only releases on unmount or when isLoading becomes false. If background
          data fetches are slow, isLoading stays true, so we must unmount to free scroll. */}
      {!splashGone && (
        <div
          data-splash-overlay
          className="fixed inset-0 z-50 transition-opacity duration-700 ease-out"
          style={{
            opacity: splashVisible ? 1 : 0,
            pointerEvents: splashVisible ? 'auto' : 'none',
            background: splashVisible ? 'var(--splash-bg, #0a0f0d)' : undefined,
          }}
          aria-hidden={!splashVisible}
        >
          <SplashScreen isLoading={splashLoadingLatchedRef.current} theme={userSettings?.theme} />
        </div>
      )}
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// IDENTITY HEADER - Dynamic Greeting
// ═══════════════════════════════════════════════════════════════

const IdentityHeader = React.memo(function IdentityHeader({
  name,
  avatarUrl,
  greeting,
  bodyScore,
  trend,
  streak,
  scoreConfidence,
  isDefaultGoal,
}: {
  name: string;
  avatarUrl?: string | null;
  greeting: string;
  bodyScore: number;
  trend: 'up' | 'down' | 'stable';
  streak: number;
  scoreConfidence?: number;
  isDefaultGoal?: boolean;
}) {
  const gradientId = useId();
  const { t } = useLocale();
  const [showScorePopup, setShowScorePopup] = React.useState(false);
  const popupTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleRingPress = useCallback(() => {
    setShowScorePopup(prev => !prev);
    if (popupTimeout.current) clearTimeout(popupTimeout.current);
  }, []);

  const handleDismiss = useCallback(() => {
    popupTimeout.current = setTimeout(() => setShowScorePopup(false), 150);
  }, []);

  // Score color tier
  const scoreColor = useMemo(() => {
    if (bodyScore >= 80) return { ring: ['#10b981', '#14b8a6'], bg: 'from-emerald-500 to-teal-500', label: 'text-emerald-500', desc: 'home.score.excellent' };
    if (bodyScore >= 50) return { ring: ['#f59e0b', '#eab308'], bg: 'from-amber-500 to-yellow-500', label: 'text-amber-500', desc: 'home.score.good' };
    if (bodyScore > 0)   return { ring: ['#f97316', '#fb923c'], bg: 'from-orange-500 to-amber-400', label: 'text-orange-500', desc: 'home.score.gettingStarted' };
    return { ring: ['#71717a', '#a1a1aa'], bg: 'from-zinc-400 to-zinc-300', label: 'text-muted-foreground', desc: 'home.score.noData' };
  }, [bodyScore]);

  // Generate intelligent insight - prioritize non-streak insights since streak is shown elsewhere
  const insight = useMemo(() => {
    if (streak >= 14) return `🔥 ${streak}${t('home.insight.incredibleStreak')}`;
    if (bodyScore >= 80) return t('home.insight.peakState');
    if (bodyScore >= 50) return t('home.insight.solidProgress');
    if (streak >= 3) return `${streak}${t('home.insight.streak')}`;
    if (bodyScore > 0) return t('home.insight.startSmall');
    return t('home.insight.ready');
  }, [bodyScore, streak, t]);

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="show"
      className="px-5 pt-4 pb-2"
    >
      <div className="flex items-start justify-between">
        {/* Left: Greeting + Insight */}
        <div className="flex-1">
          <motion.h1
            className="text-2xl font-semibold tracking-tight"
            variants={fadeInUp}
            suppressHydrationWarning
          >
            {greeting}{greeting.includes(name) ? '' : `, ${name || 'User'}.`}
          </motion.h1>
          <motion.p
            className="text-sm text-muted-foreground mt-0.5"
            variants={fadeIn}
          >
            {insight}
          </motion.p>
          {isDefaultGoal && (
            <motion.p
              className="text-xs text-amber-600 dark:text-amber-400 mt-1"
              variants={fadeIn}
            >
              {t('home.defaultGoalWarning')}
            </motion.p>
          )}
        </div>

        {/* Right: Premium Progress Halo (Tappable) */}
        <div className="relative" style={{ zIndex: showScorePopup ? 200 : undefined }}>
          <motion.button
            type="button"
            onClick={handleRingPress}
            className="relative w-14 h-14 focus:outline-none active:scale-95 transition-transform"
            aria-label={`Body Intelligence Score: ${Math.round(bodyScore)}`}
            variants={scaleIn}
          >
            {/* Animated Progress Ring */}
            <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
              <circle
                cx="28" cy="28" r="24"
                fill="none" stroke="currentColor" strokeWidth="2"
                className="text-muted/20"
              />
              <motion.circle
                cx="28" cy="28" r="24"
                fill="none"
                stroke={`url(#${gradientId})`}
                strokeWidth="2.5" strokeLinecap="round"
                strokeDasharray={150.8}
                initial={{ strokeDashoffset: 150.8 }}
                animate={{ strokeDashoffset: 150.8 - (150.8 * bodyScore) / 100 }}
                transition={{ duration: 1.2, ease: "easeOut" }}
              />
              <defs>
                <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={scoreColor.ring[0]} />
                  <stop offset="100%" stopColor={scoreColor.ring[1]} />
                </linearGradient>
              </defs>
            </svg>

            {/* Center Avatar */}
            <div className="absolute inset-0 flex items-center justify-center">
              <motion.div
                className="w-10 h-10 rounded-full overflow-hidden flex items-center justify-center text-white text-sm font-semibold ring-2 ring-background"
                animate={{ scale: [1, 1.02, 1] }}
                transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
              >
                {avatarUrl && sanitizeUrl(avatarUrl) ? (
                  <img src={sanitizeUrl(avatarUrl)} alt={name} className="w-full h-full object-cover" />
                ) : (
                  <div className={`w-full h-full bg-linear-to-br ${scoreColor.bg} flex items-center justify-center`}>
                    {name.charAt(0).toUpperCase()}
                  </div>
                )}
              </motion.div>
            </div>
          </motion.button>

          {/* Breathing Glow */}
          <motion.div
            className="absolute inset-0 rounded-full blur-xl pointer-events-none"
            style={{ background: `${scoreColor.ring[0]}33` }}
            animate={{ scale: [1, 1.3, 1], opacity: [0.3, 0.5, 0.3] }}
            transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
          />

          {/* Score Badge (always visible) */}
          <motion.div
            className="absolute -bottom-1 -right-1 min-w-[20px] h-5 rounded-full flex items-center justify-center px-1 text-[10px] font-bold text-white shadow-lg"
            style={{ background: `linear-gradient(135deg, ${scoreColor.ring[0]}, ${scoreColor.ring[1]})` }}
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.8, type: "spring", stiffness: 300, damping: 20 }}
          >
            {Math.round(bodyScore)}
          </motion.div>

          {/* ── Tap-to-reveal Score Popup ── */}
          <AnimatePresence>
            {showScorePopup && (
              <>
                {/* Backdrop */}
                <motion.div
                  className="fixed inset-0 z-[199]"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={handleDismiss}
                />
                <motion.div
                  className="absolute top-full right-0 mt-3 z-[200] w-56 rounded-2xl bg-popover border shadow-2xl overflow-hidden"
                  initial={{ opacity: 0, y: -8, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.95 }}
                  transition={{ type: "spring", stiffness: 400, damping: 25 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Score Header */}
                  <div className={`px-4 pt-4 pb-3 bg-linear-to-br ${scoreColor.bg} text-white`}>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[11px] sm:text-[11px] uppercase tracking-wider opacity-80 font-medium">{t('dashboard.bodyIntelligence')}</p>
                        <p className="text-3xl font-bold leading-tight">{Math.round(bodyScore)}<span className="text-base font-normal opacity-80">/100</span></p>
                      </div>
                      <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                        {trend === 'up' && <TrendingUp className="w-5 h-5" />}
                        {trend === 'down' && <TrendingDown className="w-5 h-5" />}
                        {trend === 'stable' && <Minus className="w-5 h-5" />}
                      </div>
                    </div>
                    <p className="text-xs opacity-90 mt-1">{t(scoreColor.desc as TranslationKey)}{streak > 0 ? ` · ${streak} ${t('home.score.dayStreak')}` : ''}</p>
                  </div>

                  {/* Breakdown */}
                  <div className="px-4 py-3 space-y-2">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">{t('home.popup.whatRingMeans')}</p>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {t('home.popup.ringFillsDescription')}
                    </p>
                    <div className="flex items-center gap-1.5 pt-1">
                      <div className="w-2 h-2 rounded-full bg-amber-500" />
                      <span className="text-[11px] text-muted-foreground">{t('dashboard.nutrition')}</span>
                      <div className="w-2 h-2 rounded-full bg-cyan-500 ml-2" />
                      <span className="text-[11px] text-muted-foreground">{t('dashboard.hydration')}</span>
                      <div className="w-2 h-2 rounded-full bg-orange-500 ml-2" />
                      <span className="text-[11px] text-muted-foreground">{t('dashboard.workout')}</span>
                    </div>
                  </div>

                  {/* Tap outside hint */}
                  <div className="px-4 py-2 border-t bg-muted/30">
                    <p className="text-[10px] text-center text-muted-foreground">{t('home.popup.tapOutsideToClose')}</p>
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
});

// ═══════════════════════════════════════════════════════════════
// BODY INTELLIGENCE CARD - Glassmorphism Hero
// ═══════════════════════════════════════════════════════════════

/** Tap-friendly info panel for Body Intelligence — works on mobile and desktop.
 *  Uses a React Portal to escape the card's overflow-hidden clipping. */
const BodyScoreInfoPanel = React.memo(function BodyScoreInfoPanel() {
  const { t } = useLocale();
  const [open, setOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const [pos, setPos] = React.useState<{ top: number; left: number } | null>(null);

  // Recalculate popover position whenever it opens
  React.useEffect(() => {
    if (!open || !triggerRef.current) { setPos(null); return; }
    const rect = triggerRef.current.getBoundingClientRect();
    setPos({
      top: rect.bottom + 8,          // 8px gap below the icon
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 8 - 256)), // keep within viewport
    });
  }, [open]);

  // Close on outside tap/click
  React.useEffect(() => {
    if (!open) return;
    const handler = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-body-score-info]')) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', handler);
    return () => document.removeEventListener('pointerdown', handler);
  }, [open]);

  const popover = open && pos ? ReactDOM.createPortal(
    <div
      data-body-score-info=""
      className="fixed z-[9999] w-64 p-3 rounded-xl bg-popover text-popover-foreground border shadow-xl animate-in fade-in-0 zoom-in-95 duration-150"
      style={{ top: pos.top, left: pos.left }}
      role="dialog"
      aria-label={t('home.info.whatIsBodyIntelligence')}
    >
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="font-semibold text-sm">{t('home.info.whatIsBodyIntelligence')}</p>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-0.5 rounded-full hover:bg-muted transition-colors"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {t('home.info.holisticDescription')}
        </p>
        <div className="pt-1.5 border-t text-xs text-muted-foreground">
          <p className="font-medium mb-1">{t('home.info.scoreFactors')}</p>
          <ul className="space-y-0.5">
            <li className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> {t('home.info.nutritionCalorieProtein')}</li>
            <li className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-cyan-500" /> {t('home.info.hydrationWaterIntake')}</li>
            <li className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-orange-500" /> {t('home.info.activityWorkoutCalories')}</li>
            <li className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-yellow-500" /> {t('home.info.streakConsecutiveDays')}</li>
          </ul>
        </div>
        <p className="text-[10px] text-muted-foreground italic">
          {t('home.info.weightsAdaptGoal')}
        </p>
      </div>
    </div>,
    document.body,
  ) : null;

  return (
    <div className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(!open)}
        className="rounded-full p-0.5 hover:bg-amber-100 dark:hover:bg-amber-800/30 active:scale-90 transition-all"
        aria-label={t('home.info.whatIsBodyIntelligence')}
        aria-expanded={open}
      >
        <Info className="w-3.5 h-3.5 text-amber-500/70 dark:text-amber-400/70" />
      </button>
      {popover}
    </div>
  );
});

const BodyIntelligenceCard = React.memo(function BodyIntelligenceCard({
  bodyScore,
  hydration,
  workoutSummary,
  weight,
  trend,
  streak,
  isLoading,
  currentTimestamp,
  scoreConfidence,
  isDefaultGoal,
  aiInsight,
  insightSource,
  aiAggregateData,
  aiInsightsList,
}: {
  bodyScore: number;
  hydration: { current: number; target: number };
  workoutSummary: TodayWorkoutSummary | null;
  weight?: { value: number; unit: string } | null;
  trend: 'up' | 'down' | 'stable';
  streak: number;
  isLoading: boolean;
  currentTimestamp: Date;
  scoreConfidence?: number;
  isDefaultGoal?: boolean;
  aiInsight?: string;
  insightSource?: 'ai' | 'rule';
  aiAggregateData?: {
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
  aiInsightsList?: Array<{
    title: string;
    description: string;
    actionSuggestion?: string;
    category: string;
    confidence: number;
    dataSources: string[];
  }>;
}) {
  const { t } = useLocale();
  const [animatedScore, setAnimatedScore] = useState(0);
  const [showInsightDetails, setShowInsightDetails] = React.useState(false);
  const animationRef = useRef<number | null>(null);
  
  // Animate score using requestAnimationFrame (memory efficient)
  useEffect(() => {
    const startTime = performance.now();
    const startScore = animatedScore;
    const targetScore = isNaN(bodyScore) ? 0 : bodyScore;
    
    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / SCORE_ANIMATION_DURATION, 1);
      // Cubic ease-out for smooth deceleration
      const eased = 1 - Math.pow(1 - progress, 3);
      
      setAnimatedScore(Math.round(startScore + (targetScore - startScore) * eased));
      
      if (progress < 1) {
        animationRef.current = requestAnimationFrame(animate);
      }
    };
    
    animationRef.current = requestAnimationFrame(animate);
    
    return () => {
      if (animationRef.current !== null) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [bodyScore]);
  
  // Trend message
  const trendMessage = useMemo(() => {
    if (trend === 'up') return t('home.trendingLeaner');
    if (trend === 'down') return t('home.buildingStrength');
    return t('home.stableProgress');
  }, [trend, t]);

  // Get score color based on value
  const getScoreColor = (score: number) => {
    if (score >= 80) return 'from-emerald-500 to-teal-500';
    if (score >= 50) return 'from-amber-500 to-orange-500';
    return 'from-rose-400 to-pink-500';
  };
  
  // Check hydration danger level using utility function
  const hydrationPercent = calculateHydrationPercent(hydration.current, hydration.target);
  const hydrationDangerous = isHydrationDangerous(hydrationPercent);

  // Use aggregate data for provenance when available, otherwise fall back to client state
  const provenanceData = aiAggregateData ? [
    `${t('home.provenance.hydration')}: ${aiAggregateData.hydrationMl}ml/day avg`,
    `${t('home.provenance.workoutCalBurned')}: ${aiAggregateData.caloriesBurned} cal burned`,
    `${t('home.provenance.proteinAvg')}: ${Math.round(aiAggregateData.proteinG / 7)}g/day avg`,
    `${t('home.provenance.goalLabel')}: ${aiAggregateData.primaryGoal}`,
  ] : [
    `${t('home.provenance.hydration')}: ${Math.round(hydration.current)}ml`,
    workoutSummary ? `${t('home.provenance.workoutCalBurned')}: ${workoutSummary.totalCalories} cal burned` : t('home.noWorkoutToday'),
    isDefaultGoal ? t('home.goalDefault') : t('home.goalUserDefined')
  ];

  const insightConfidence = insightSource === 'ai' ? 82 : scoreConfidence || 70;
  
  return (
    <motion.div
      className="px-5 py-3"
      variants={staggerContainer}
      initial="hidden"
      animate="show"
    >
      <motion.div 
        className="relative overflow-hidden rounded-3xl white-card athena-card-marble athena-accent-inlay"
        variants={fadeInUp}
      >
        {/* Warm Glassmorphism Background */}
        <div className="absolute inset-0 bg-linear-to-br from-card/80 via-card/60 to-card/40 backdrop-blur-xl" />
        <div className="absolute inset-0 bg-linear-to-br from-amber-500/5 via-orange-500/3 to-rose-500/5" />
        <div className="absolute inset-0 border border-amber-200/20 dark:border-amber-800/10 rounded-3xl" />
        
        {/* Subtle Inner Glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-32 bg-linear-to-b from-amber-100/20 to-transparent dark:from-amber-500/5 rounded-full blur-2xl" />
        {/* Shimmer animation when loading */}
        {isLoading && (
          <motion.div
            className="absolute inset-0 bg-linear-to-r from-transparent via-white/10 to-transparent"
            animate={{ x: ['-100%', '100%'] }}
            transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }}
          />
        )}
        
        {/* Content */}
        <div className="relative p-4 sm:p-5">
          {/* Top Row: Score + Trend */}
          <div className="flex items-start justify-between mb-3 sm:mb-4">
            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-[10px] sm:text-xs text-amber-600/70 dark:text-amber-400/70 uppercase tracking-wider font-medium">{t('dashboard.bodyIntelligence')}</p>
                <BodyScoreInfoPanel />
              </div>
              <div className="flex items-baseline gap-1 mt-1">
                {isLoading ? (
                  <div className="h-9 w-16 rounded-lg bg-muted/60 animate-pulse" />
                ) : (
                  <>
                    <motion.span
                      className={cn("text-3xl sm:text-4xl font-bold tracking-tight bg-linear-to-r bg-clip-text text-transparent", getScoreColor(bodyScore))}
                    >
                      {animatedScore}
                    </motion.span>
                    <span className="text-muted-foreground text-xs sm:text-sm">/ 100</span>
                  </>
                )}
              </div>
            </div>

            {/* Trend Indicator — hide while loading */}
            {!isLoading && (
              <motion.div
                className={cn(
                  "flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-full text-[10px] sm:text-xs font-medium",
                  trend === 'up' && "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                  trend === 'down' && "bg-amber-500/15 text-amber-600 dark:text-amber-400",
                  trend === 'stable' && "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                )}
                animate={trend === 'up' ? { y: [0, -2, 0] } : {}}
                transition={{ duration: 2, repeat: Infinity }}
              >
                {trend === 'up' && <ArrowUp className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}
                {trend === 'down' && <ArrowDown className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}
                {trend === 'stable' && <Minus className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}
                {trendMessage}
              </motion.div>
            )}
            {isLoading && <div className="h-7 w-20 rounded-full bg-muted/60 animate-pulse" />}
          </div>

          {/* Metrics Row — show skeletons while loading, real data after */}
          <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-4">
            {isLoading ? (
              <>
                <div className="text-center"><div className="h-6 w-12 mx-auto rounded bg-muted/60 animate-pulse" /><div className="h-3 w-10 mx-auto mt-1 rounded bg-muted/40 animate-pulse" /></div>
                <div className="text-center"><div className="h-6 w-12 mx-auto rounded bg-muted/60 animate-pulse" /><div className="h-3 w-10 mx-auto mt-1 rounded bg-muted/40 animate-pulse" /></div>
                <div className="text-center"><div className="h-6 w-12 mx-auto rounded bg-muted/60 animate-pulse" /><div className="h-3 w-10 mx-auto mt-1 rounded bg-muted/40 animate-pulse" /></div>
              </>
            ) : (
              <>
                {/* Activity - Workout Calories Burned */}
                <div className="text-center">
                  <div className="flex items-center justify-center gap-0.5 sm:gap-1">
                    <Flame className="w-3 h-3 sm:w-4 sm:h-4 text-orange-500" />
                    <p className="text-lg sm:text-2xl font-semibold">{workoutSummary?.totalCalories || 0}</p>
                  </div>
                  <p className="text-[10px] sm:text-xs text-muted-foreground">{t('home.calories.burned')}</p>
                  <div className="mt-2 h-1.5 bg-muted rounded-full overflow-hidden">
                    <motion.div
                      className="h-full bg-linear-to-r from-orange-400 via-red-500 to-rose-500 rounded-full"
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(((workoutSummary?.totalCalories || 0) / 500) * 100, 100)}%` }}
                      transition={{ duration: 0.8, ease: "easeOut" }}
                    />
                  </div>
                </div>

                {/* Hydration */}
                <div className="text-center">
                  <div className="flex items-center justify-center gap-0.5 sm:gap-1">
                    <Droplets className={cn("w-3 h-3 sm:w-4 sm:h-4", hydrationDangerous ? "text-red-500" : "text-cyan-500")} />
                    <p className={cn("text-lg sm:text-2xl font-semibold", hydrationDangerous && "text-red-600 dark:text-red-400")}>
                      {Math.round(hydration.current / 250)}<span className="text-sm sm:text-base text-muted-foreground">/{Math.round(hydration.target / 250)}</span>
                    </p>
                  </div>
                  <p className={cn("text-[10px] sm:text-xs", hydrationDangerous ? "text-red-500/70 dark:text-red-400/70" : "text-muted-foreground")}>
                    {hydrationDangerous ? (hydrationPercent > 150 ? t('home.hydration.tooMuch') : t('home.hydration.drinkMore')) : t('home.hydration.glasses')}
                  </p>
                  <div className="mt-2 h-1.5 bg-muted rounded-full overflow-hidden">
                    <motion.div
                      className={cn(
                        "h-full rounded-full",
                        hydrationDangerous
                          ? "bg-linear-to-r from-red-400 to-red-600"
                          : "bg-linear-to-r from-sky-400 via-cyan-500 to-teal-500"
                      )}
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min((hydration.current / Math.max(hydration.target, 1)) * 100, 100)}%` }}
                      transition={{ duration: 0.8, ease: "easeOut" }}
                    />
                  </div>
                </div>

                {/* Streak */}
                <div className="text-center">
                  <div className="flex items-center justify-center gap-0.5 sm:gap-1">
                    <Zap className="w-3 h-3 sm:w-4 sm:h-4 text-amber-500" />
                    <p className="text-lg sm:text-2xl font-semibold">{streak}</p>
                  </div>
                  <p className="text-[10px] sm:text-xs text-muted-foreground">{t('home.score.dayStreak')}</p>
                  <div className="mt-2 h-1.5 bg-muted rounded-full overflow-hidden">
                    <motion.div
                      className="h-full bg-linear-to-r from-amber-400 via-yellow-500 to-orange-500 rounded-full"
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(streak * 10, 100)}%` }}
                      transition={{ duration: 0.8, ease: "easeOut" }}
                    />
                  </div>
                </div>
              </>
            )}
          </div>
          
          {/* AI Insight with warm accent */}
          <motion.div
            data-ai-insight
            className="p-3.5 rounded-2xl bg-linear-to-br from-amber-50/50 to-orange-50/30 dark:from-amber-950/20 dark:to-orange-950/10 border border-amber-200/20 dark:border-amber-800/10"
            variants={fadeIn}
          >
            <div className="flex items-start gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-linear-to-br from-amber-400 to-orange-500 flex items-center justify-center shrink-0 mt-0.5">
                <Brain className="w-3.5 h-3.5 text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                    {t('home.insight.aiInsight')}
                    {insightSource === 'ai' && (
                      <span className="ml-1.5 inline-flex items-center px-1.5 py-0 rounded-full text-[10px] font-medium bg-amber-500/20 text-amber-600 dark:text-amber-400">AI</span>
                    )}
                  </p>
                  {/* Tap-friendly info button for mobile — expands details inline */}
                  <button
                    type="button"
                    onClick={() => setShowInsightDetails(!showInsightDetails)}
                    className={cn(
                      "inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[10px] font-medium transition-all",
                      "bg-muted/60 text-muted-foreground hover:bg-muted active:scale-95",
                      showInsightDetails && "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    )}
                    aria-label="Toggle insight details"
                    aria-expanded={showInsightDetails}
                  >
                    <Info className="w-3 h-3" />
                    <span>{insightConfidence >= 80 ? t('home.insight.confidenceHigh') : insightConfidence >= 50 ? t('home.insight.confidenceMed') : t('home.insight.confidenceLow')} ({insightConfidence}%)</span>
                    <ChevronDown className={cn("w-3 h-3 transition-transform duration-200", showInsightDetails && "rotate-180")} />
                  </button>
                </div>
                <p className="text-sm text-foreground/80 leading-relaxed">
                  {isLoading
                    ? <span className="block h-4 w-3/4 rounded bg-muted/60 animate-pulse" />
                    : (aiInsight || (bodyScore >= 80 
                      ? t('home.excellentMomentum')
                      : bodyScore >= 50
                      ? t('home.steadyProgress')
                      : t('home.smallWins')))}
                </p>

                {/* Expandable details — tap to show on mobile, always visible info */}
                {showInsightDetails && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="mt-3 pt-3 border-t border-amber-200/20 dark:border-amber-800/10 space-y-2.5"
                  >
                    {/* Source */}
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <Brain className="w-3 h-3" />
                      <span className="font-medium">{insightSource === 'ai' ? t('home.insight.aiModel') : t('home.insight.ruleBased')}</span>
                      <span className="text-muted-foreground/60">·</span>
                      <span>{t('home.insight.recorded')} {currentTimestamp.toLocaleDateString()}</span>
                    </div>

                    {/* Data Sources */}
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground/70 font-medium mb-1">{t('home.insight.dataSourcesUsed')}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {provenanceData.map((item, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-muted/50 text-[11px] text-muted-foreground"
                          >
                            <span className="w-1 h-1 rounded-full bg-amber-500/70" />
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* How derived */}
                    <p className="text-[11px] text-muted-foreground/80 italic leading-relaxed">
                      {insightSource === 'ai' ? t('home.insight.howDerivedAi') : t('home.insight.howDerivedRule')}
                    </p>

                    {/* Additional Insight Cards */}
                    {aiInsightsList && aiInsightsList.length > 0 && (
                      <div className="space-y-2 mt-2">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground/70 font-medium">{t('home.insight.detailedInsights')}</p>
                        {aiInsightsList.map((insight, i) => (
                          <div
                            key={i}
                            className={cn(
                              "p-2.5 rounded-xl text-xs space-y-1 border",
                              insight.category === 'anomaly' && "bg-rose-50/50 dark:bg-rose-950/10 border-rose-200/20 dark:border-rose-800/10",
                              insight.category === 'trend' && "bg-emerald-50/50 dark:bg-emerald-950/10 border-emerald-200/20 dark:border-emerald-800/10",
                              insight.category === 'prediction' && "bg-amber-50/50 dark:bg-amber-950/10 border-amber-200/20 dark:border-amber-800/10",
                              insight.category === 'correlation' && "bg-cyan-50/50 dark:bg-cyan-950/10 border-cyan-200/20 dark:border-cyan-800/10",
                            )}
                          >
                            <div className="flex items-center justify-between">
                              <p className="font-medium text-foreground/90">{insight.title}</p>
                              <span className={cn(
                                "text-[10px] font-medium px-1.5 py-0.5 rounded-full",
                                insight.confidence >= 80 ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" :
                                insight.confidence >= 50 ? "bg-amber-500/15 text-amber-600 dark:text-amber-400" :
                                "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                              )}>
                                {insight.confidence}%
                              </span>
                            </div>
                            <p className="text-foreground/70 leading-relaxed">{insight.description}</p>
                            {insight.actionSuggestion && (
                              <p className="text-foreground/60 italic">→ {insight.actionSuggestion}</p>
                            )}
                            <div className="flex flex-wrap gap-1 mt-1">
                              {insight.dataSources.map((ds, j) => (
                                <span key={j} className="text-[10px] text-muted-foreground/60 bg-muted/30 px-1.5 py-0.5 rounded">{ds}</span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </motion.div>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </motion.div>
    </motion.div>
  );
});

// ═══════════════════════════════════════════════════════════════
// DAILY ACTION STRIP - Horizontal Modules with Warm Accents
// ═══════════════════════════════════════════════════════════════

const DailyActionStrip = React.memo(function DailyActionStrip({
  modules,
  onModuleTap,
}: {
  modules: Array<{
    id: string;
    icon: React.ElementType;
    label: string;
    value: number;
    color: string;
    bgColor: string;
    comingSoon?: boolean;
  }>;
  onModuleTap: (id: string) => void;
}) {
  const { t } = useLocale();
  
  // Check if module value indicates a dangerous condition (uses utility function)
  const checkDangerous = (id: string, value: number) => {
    if (id === 'hydration') {
      return isHydrationDangerous(value);
    }
    return false;
  };

  return (
    <motion.section
      className="px-4 py-2"
      variants={staggerContainer}
      initial="hidden"
      animate="show"
      aria-label="Daily action modules"
    >
      {/* Centered responsive grid */}
      <div className="flex justify-center">
        <ul 
          className="grid grid-cols-4 sm:flex sm:flex-row sm:gap-3 gap-3 w-full max-w-md sm:max-w-none sm:w-auto"
        >
        {modules.map((module) => {
          const safeValue = Math.max(0, toFiniteNumber(module.value, 0));
          const Icon = module.icon;
          const isComingSoon = module.comingSoon === true;
          const isExceeded = safeValue > 100;
          const isDangerous = checkDangerous(module.id, safeValue);
          const showWarning = isExceeded || isDangerous;
          
          return (
            <li key={module.id} className="list-none snap-start">
              <motion.button
                variants={fadeInUp}
                whileTap={isComingSoon ? {} : { scale: 0.95 }}
                onClick={() => !isComingSoon && onModuleTap(module.id)}
                disabled={isComingSoon}
                aria-label={isComingSoon 
                  ? `${module.label}: Coming soon` 
                  : showWarning
                  ? (isExceeded 
                    ? `${module.label}: Over target at ${safeValue}%`
                    : `${module.label}: Low intake at ${safeValue}%`)
                  : `${module.label}: ${safeValue}% progress. Tap to view details.`
                }
                className={cn(
                  "shrink-0 w-full sm:w-20 p-3 sm:p-3 rounded-2xl flex flex-col items-center gap-2 relative",
                  "border transition-all duration-300",
                  showWarning
                    ? "bg-red-50 dark:bg-red-950/30 border-red-400 dark:border-red-600 shadow-lg shadow-red-500/20"
                    : "bg-card/50 dark:bg-card/30 border-border/50",
                  isComingSoon 
                    ? "opacity-70 cursor-not-allowed" 
                  : "hover:bg-accent/50 cursor-pointer active:scale-95"
              )}
              >
              {/* Coming Soon Badge */}
              {isComingSoon && (
                <div className="absolute -top-2 right-0 px-1.5 py-0.5 bg-emerald-500 text-white text-[11px] font-semibold rounded-full shadow-md">
                  {t('home.soon')}
                </div>
              )}
              
              {/* Warning Badge - More Visible */}
              {showWarning && !isComingSoon && (
                <motion.div 
                  className={cn(
                    "absolute -top-2 right-0 px-1.5 py-0.5 text-white text-[11px] font-bold rounded-full shadow-lg z-10",
                    isExceeded ? "bg-red-500" : "bg-amber-500"
                  )}
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: "spring" }}
                >
                  <motion.span
                    animate={{ opacity: [1, 0.7, 1] }}
                    transition={{ duration: 1, repeat: Infinity }}
                  >
                    {isExceeded ? t('home.over') : t('home.low')}
                  </motion.span>
                </motion.div>
              )}
              
              {/* Progress Ring with gradient */}
              <div className="relative w-12 h-12 sm:w-10 sm:h-10" aria-hidden="true">
                <svg className="w-12 h-12 sm:w-10 sm:h-10 -rotate-90" viewBox="0 0 40 40">
                  <circle
                    cx="20"
                    cy="20"
                    r="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className={showWarning ? "text-red-200/30 dark:text-red-800/20" : "text-emerald-200/30 dark:text-emerald-800/20"}
                  />
                  {!isComingSoon && (
                    <motion.circle
                      cx="20"
                      cy="20"
                      r="16"
                      fill="none"
                      stroke={`url(#modGrad-${module.id})`}
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeDasharray={100.5}
                      initial={{ strokeDashoffset: 100.5 }}
                      animate={{ strokeDashoffset: 100.5 - (100.5 * Math.min(safeValue, 100)) / 100 }}
                      transition={{ duration: 0.8, ease: "easeOut" }}
                    />
                  )}
                  <defs>
                    <linearGradient id={`modGrad-${module.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor={showWarning ? "#ef4444" : "#10b981"} />
                      <stop offset="100%" stopColor={showWarning ? "#dc2626" : "#14b8a6"} />
                    </linearGradient>
                  </defs>
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <Icon className={cn(
                    "w-5 h-5 sm:w-4 sm:h-4",
                    isComingSoon ? "text-muted-foreground/50" : showWarning ? "text-red-500 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"
                  )} />
                </div>
              </div>
              
              <div className="text-center">
                <p className={cn(
                  "text-xs sm:text-xs font-semibold",
                  isComingSoon && "text-muted-foreground",
                  showWarning && !isComingSoon && "text-red-600 dark:text-red-400"
                )}>
                  {module.label}
                </p>
                <p className={cn(
                  "text-[11px] sm:text-[10px] font-medium mt-0.5",
                  isComingSoon 
                    ? "text-muted-foreground" 
                    : showWarning 
                    ? "text-red-500 dark:text-red-400" 
                    : "text-emerald-600/70 dark:text-emerald-400/70"
                )}>
                  {isComingSoon ? t('home.comingSoon') : `${Math.round(safeValue)}%`}
                </p>
              </div>
              </motion.button>
            </li>
          );
        })}
      </ul>
      </div>
    </motion.section>
  );
});

// ═══════════════════════════════════════════════════════════════
// EXPERIMENT REMINDER CARD - Premium active experiment nudge
// ═══════════════════════════════════════════════════════════════
const ExperimentReminderCard = React.memo(function ExperimentReminderCard({
  experiment,
  onViewDetails,
}: {
  experiment: ActiveExperiment;
  onViewDetails: () => void;
}) {
  const { t } = useLocale();

  // Calculate progress
  const now = Date.now();
  const startMs = experiment.startDate ? new Date(experiment.startDate).getTime() : null;
  const totalMs = experiment.duration * 86400000;
  const elapsedMs = startMs ? now - startMs : 0;
  const daysElapsed = startMs ? Math.max(1, Math.ceil(elapsedMs / 86400000)) : 1;
  const progressPercent = startMs ? Math.min(100, Math.round((elapsedMs / totalMs) * 100)) : 5;

  // Category config
  const categoryConfig: Record<string, { gradient: string; iconBg: string; text: string; badgeBg: string; badgeText: string }> = {
    nutrition: {
      gradient: 'from-emerald-500/15 via-emerald-500/5 to-transparent',
      iconBg: 'bg-emerald-500/15',
      text: 'text-emerald-600 dark:text-emerald-400',
      badgeBg: 'bg-emerald-500/10 border-emerald-500/20',
      badgeText: 'text-emerald-700 dark:text-emerald-300',
    },
    training: {
      gradient: 'from-orange-500/15 via-orange-500/5 to-transparent',
      iconBg: 'bg-orange-500/15',
      text: 'text-orange-600 dark:text-orange-400',
      badgeBg: 'bg-orange-500/10 border-orange-500/20',
      badgeText: 'text-orange-700 dark:text-orange-300',
    },
    habit: {
      gradient: 'from-violet-500/15 via-violet-500/5 to-transparent',
      iconBg: 'bg-violet-500/15',
      text: 'text-violet-600 dark:text-violet-400',
      badgeBg: 'bg-violet-500/10 border-violet-500/20',
      badgeText: 'text-violet-700 dark:text-violet-300',
    },
  };

  const cfg = categoryConfig[experiment.category] || categoryConfig.habit;

  // Motivational subtext
  const motivationalText = progressPercent < 30
    ? t('home.experiment.justStarted')
    : progressPercent > 75
    ? t('home.experiment.almostDone')
    : '';

  return (
    <motion.div
      className="px-5 py-2"
      variants={fadeInUp}
      initial="hidden"
      animate="show"
    >
      <motion.button
        className="relative w-full overflow-hidden rounded-2xl white-card text-left"
        onClick={onViewDetails}
        whileTap={{ scale: 0.98 }}
        whileHover={{ scale: 1.005 }}
        transition={{ type: 'spring', stiffness: 400, damping: 25 }}
        aria-label={`${t('home.experiment.activeLabel')}: ${experiment.title}`}
      >
        {/* Category-tinted gradient overlay */}
        <div className={`absolute inset-0 bg-linear-to-br ${cfg.gradient}`} />
        <div className="absolute inset-0 border border-white/10 dark:border-white/5 rounded-2xl" />

        {/* Subtle shimmer line */}
        <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />

        {/* Content */}
        <div className="relative p-4 flex items-center gap-3.5">
          {/* Category Icon */}
          <div className={`flex-shrink-0 w-10 h-10 rounded-xl ${cfg.iconBg} flex items-center justify-center`}>
            <FlaskConical className={`w-5 h-5 ${cfg.text}`} />
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-0.5">
              <span className={`text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-md border ${cfg.badgeBg} ${cfg.badgeText}`}>
                {t(`home.experiment.category.${experiment.category}` as TranslationKey)}
              </span>
              <span className="text-[10px] text-muted-foreground">
                {t('home.experiment.dayOf').replace('{current}', String(daysElapsed)).replace('{total}', String(experiment.duration))}
              </span>
            </div>
            <p className="text-sm font-semibold text-foreground truncate">{experiment.title}</p>
            {motivationalText && (
              <p className="text-[11px] text-muted-foreground mt-0.5">{motivationalText}</p>
            )}
          </div>

          {/* Progress Ring + Chevron */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <div className="relative w-10 h-10">
              <svg className="w-10 h-10 -rotate-90" viewBox="0 0 36 36">
                <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="3" className="text-muted/20" />
                <circle
                  cx="18" cy="18" r="15" fill="none"
                  stroke="currentColor" strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={`${progressPercent * 0.94} 94`}
                  className={cfg.text}
                  style={{ transition: 'stroke-dasharray 0.6s ease-out' }}
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-[11px] font-bold text-foreground">
                {progressPercent}%
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground/50" />
          </div>
        </div>

        {/* Daily Actions */}
        {experiment.dailyActions.length > 0 && (
          <div className="relative px-4 pb-3 pt-1">
            <div className="border-t border-white/5 dark:border-white/5 pt-2">
              <p className="text-[10px] font-medium text-muted-foreground mb-1.5 uppercase tracking-wider">{t('dashboard.dailyActions')}</p>
              <div className="space-y-1">
                {experiment.dailyActions.map((action, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <div className={`mt-1 w-1.5 h-1.5 rounded-full flex-shrink-0 ${experiment.category === 'nutrition' ? 'bg-emerald-500' : experiment.category === 'training' ? 'bg-orange-500' : 'bg-violet-500'}`} />
                    <p className="text-[11px] text-muted-foreground leading-tight">{action}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Thin progress bar at bottom */}
        <div className="relative h-0.5 bg-muted/20">
          <motion.div
            className={`h-full ${experiment.category === 'nutrition' ? 'bg-emerald-500' : experiment.category === 'training' ? 'bg-orange-500' : 'bg-violet-500'}`}
            initial={{ width: 0 }}
            animate={{ width: `${progressPercent}%` }}
            transition={{ duration: 0.8, ease: 'easeOut', delay: 0.3 }}
          />
        </div>
      </motion.button>
    </motion.div>
  );
});

// ═══════════════════════════════════════════════════════════════
// PROGRESS MIRROR PREVIEW - Abstract Evolution Visualization
// ═══════════════════════════════════════════════════════════════

const ProgressMirrorPreview = React.memo(function ProgressMirrorPreview({
  trend,
  weight,
  weightUnit,
  bodyFat,
  targetWeightKg,
  units,
}: {
  trend: 'up' | 'down' | 'stable';
  weight?: number | null;
  weightUnit?: string;
  bodyFat?: number | null;
  targetWeightKg?: number | null;
  units?: 'metric' | 'imperial';
}) {
  const { t } = useLocale();
  // Display weight using user's unit preference
  const displayWeight = useMemo(() => {
    if (!weight || !Number.isFinite(weight)) return null;
    // Derive unit from user settings, not from the potentially corrupted DB row
    const isImperial = units === 'imperial';
    const displayVal = isImperial ? weight * 2.20462 : weight;
    const unit = isImperial ? 'lbs' : 'kg';
    return { value: displayVal, unit };
  }, [weight, units]);

  // Display target weight using user's unit preference
  const displayTargetWeight = useMemo(() => {
    if (!targetWeightKg || !Number.isFinite(targetWeightKg)) return null;
    const isImperial = units === 'imperial';
    const displayVal = isImperial ? targetWeightKg * 2.20462 : targetWeightKg;
    const unit = isImperial ? 'lbs' : 'kg';
    return { value: displayVal, unit };
  }, [targetWeightKg, units]);

  // Cycle through only: Weight, Body Fat %, Target Weight — rotating every 4s
  const metrics = useMemo(() => {
    const items: Array<{ label: string; value: string }> = [];
    if (displayWeight) {
      items.push({ label: t('analytics.weight'), value: `${Math.round(displayWeight.value)} ${displayWeight.unit}` });
    }
    if (bodyFat != null && bodyFat > 0 && Number.isFinite(bodyFat) && bodyFat >= 3 && bodyFat <= 70) {
      items.push({ label: t('analytics.bodyFat'), value: `${Math.round(bodyFat)}%` });
    }
    if (displayTargetWeight) {
      items.push({ label: t('profile.targetWeight'), value: `${Math.round(displayTargetWeight.value)} ${displayTargetWeight.unit}` });
    }
    return items;
  }, [displayWeight, bodyFat, displayTargetWeight, t]);

  const [metricIndex, setMetricIndex] = useState(0);
  const currentMetric = metrics[metricIndex] || metrics[0];

  useEffect(() => {
    if (metrics.length <= 1) return;
    const timer = setInterval(() => {
      setMetricIndex(prev => (prev + 1) % metrics.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [metrics.length]);
  
  return (
    <motion.div
      className="px-5 py-3"
      variants={fadeIn}
      initial="hidden"
      animate="show"
    >
      <div className="relative h-32 rounded-2xl bg-linear-to-br from-card/60 to-card/40 backdrop-blur-sm border border-border/50 overflow-hidden">
        {/* Abstract Silhouette Visualization */}
        <div className="absolute inset-0 flex items-center justify-center">
          <motion.div
            className="relative"
            animate={trend === 'up' ? { scale: [1, 1.02, 1] } : {}}
            transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
          >
            {/* Abstract body shape */}
            <svg width="80" height="100" viewBox="0 0 80 100" className="opacity-30">
              {/* Head */}
              <circle cx="40" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-emerald-500" />
              {/* Torso */}
              <path
                d="M25 28 Q40 25 55 28 L52 65 Q40 68 28 65 Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                className="text-teal-500"
              />
              {/* Arms */}
              <path d="M25 30 L12 55 L18 57" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-emerald-500" />
              <path d="M55 30 L68 55 L62 57" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-emerald-500" />
              {/* Legs */}
              <path d="M28 65 L22 95" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-emerald-400" />
              <path d="M52 65 L58 95" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-emerald-400" />
            </svg>
            
            {/* Glowing Aura */}
            <motion.div
              className="absolute inset-0 -m-4 rounded-full bg-linear-to-br from-emerald-500/10 via-teal-500/5 to-transparent blur-2xl"
              animate={{ scale: [1, 1.1, 1], opacity: [0.3, 0.5, 0.3] }}
              transition={{ duration: 4, repeat: Infinity }}
            />
          </motion.div>
        </div>
        
        {/* Metric Display — bottom right, cycles through available metrics */}
        <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
          <AnimatePresence mode="wait">
            <motion.span
              key={currentMetric?.label || 'empty'}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.25 }}
              className="flex items-center gap-1.5"
            >
              <span className="text-[10px] text-muted-foreground">{currentMetric?.label || ''}</span>
              <span className="text-xs font-semibold text-foreground">
                {currentMetric?.value || '—'}
              </span>
            </motion.span>
          </AnimatePresence>
        </div>
        {/* Trend Overlay — Evolving at bottom-left */}
        <div className="absolute bottom-3 left-3 flex items-center gap-1.5">
          <motion.div
            className="w-2 h-2 rounded-full bg-emerald-500"
            animate={{ scale: [1, 1.2, 1] }}
            transition={{ duration: 2, repeat: Infinity }}
          />
          <span className="text-xs text-muted-foreground">{t('home.progressMirror.evolving')}</span>
        </div>
      </div>
    </motion.div>
  );
});

// ═══════════════════════════════════════════════════════════════
// TODAY'S TIMELINE - Daily Nutrition Summary
// ═══════════════════════════════════════════════════════════════

function TodayTimeline({
  entries,
  nutrition,
  onAddFood,
  currentTimestamp,
  calorieTargetMode,
}: {
  entries: FoodLogEntry[];
  nutrition: {
    calories: { current: number; target: number };
    protein: { current: number; target: number };
    carbs: { current: number; target: number };
    fat: { current: number; target: number };
  };
  onAddFood: () => void;
  currentTimestamp: Date;
  calorieTargetMode: 'auto' | 'custom';
}) {
  const { t } = useLocale();
  // Calculate progress percentages (uncapped for visual feedback)
  const caloriePercent = nutrition.calories.target > 0 
    ? calculatePercent(nutrition.calories.current, nutrition.calories.target)
    : 0;
  const calorieProgress = Math.min(caloriePercent, 100);
  const calorieExceeded = caloriePercent > 100;
  
  const proteinPercent = nutrition.protein.target > 0 
    ? calculatePercent(nutrition.protein.current, nutrition.protein.target)
    : 0;
  const proteinExceeded = proteinPercent > 100;
  
  const carbsPercent = nutrition.carbs.target > 0 
    ? calculatePercent(nutrition.carbs.current, nutrition.carbs.target)
    : 0;
  const carbsExceeded = carbsPercent > 100;
  
  const fatPercent = nutrition.fat.target > 0 
    ? calculatePercent(nutrition.fat.current, nutrition.fat.target)
    : 0;
  const fatExceeded = fatPercent > 100;
  
  return (
    <motion.section
      className="px-5 py-3"
      variants={staggerContainer}
      initial="hidden"
      animate="show"
      aria-label="Today's nutrition summary"
    >
      <motion.div 
        className="flex items-center justify-between mb-3"
        variants={fadeIn}
      >
        <h3 className="text-sm font-medium text-muted-foreground">{t('home.todaysFuel')}</h3>
        <span className="text-xs text-muted-foreground">{format(currentTimestamp, 'EEEE, MMM d')}</span>
      </motion.div>
      
      {/* Warm Nutrition Card */}
      <motion.div
        variants={fadeInUp}
        className="relative overflow-hidden rounded-3xl"
        data-fuel-card
        onClick={onAddFood}
        role="button"
        tabIndex={0}
        aria-label="View nutrition details"
        onKeyDown={(e) => e.key === 'Enter' && onAddFood()}
      >
        {/* Warm gradient background */}
        <div className="absolute inset-0 bg-linear-to-br from-amber-50 via-orange-50 to-rose-50 dark:from-amber-950/30 dark:via-orange-950/20 dark:to-rose-950/30" />
        <div data-fuel-card-glow className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(251,191,36,0.15),transparent_50%)]" />
        <div className="absolute inset-0 border border-amber-200/30 dark:border-amber-800/20 rounded-3xl" />
        
        <div className="relative p-5">
          {/* Auto Target Badge - Top Right */}
          <div className="absolute top-4 right-4">
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-medium border",
                calorieTargetMode === 'custom'
                  ? "bg-purple-500/10 text-purple-600 border-purple-500/20 dark:text-purple-400"
                  : "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:text-emerald-400"
              )}
            >
              {calorieTargetMode === 'custom' ? t('home.customTarget') : t('home.autoTarget')}
            </span>
          </div>

          {/* Header with calorie ring */}
          <div className="flex items-center gap-4 mb-4">
            {/* Calorie Ring - Bigger */}
            <div className="relative w-28 h-28 shrink-0">
              <svg className="w-28 h-28 -rotate-90" viewBox="0 0 64 64">
                <circle
                  cx="32"
                  cy="32"
                  r="26"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4"
                  className={calorieExceeded ? "text-red-100 dark:text-red-900/50" : "text-amber-100 dark:text-amber-900/50"}
                />
                <motion.circle
                  cx="32"
                  cy="32"
                  r="26"
                  fill="none"
                  stroke={calorieExceeded ? "url(#exceededGradient)" : "url(#warmGradient)"}
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={163.4}
                  initial={{ strokeDashoffset: 163.4 }}
                  animate={{ strokeDashoffset: 163.4 - (163.4 * calorieProgress) / 100 }}
                  transition={{ duration: 1, ease: "easeOut" }}
                />
                <defs>
                  <linearGradient id="warmGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#f59e0b" />
                    <stop offset="100%" stopColor="#ef4444" />
                  </linearGradient>
                  <linearGradient id="exceededGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#ef4444" />
                    <stop offset="100%" stopColor="#dc2626" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className={cn(
                  "text-2xl font-bold",
                  calorieExceeded ? "text-red-600 dark:text-red-400" : "text-amber-700 dark:text-amber-300"
                )}>
                  {Math.round(nutrition.calories.current || 0)}
                </span>
                <span className={cn(
                  "text-[10px]",
                  calorieExceeded ? "text-red-500/60 dark:text-red-400/60" : "text-amber-600/60 dark:text-amber-400/60"
                )}>kcal</span>
              </div>
            </div>
            
            {/* Stats */}
            <div className="flex-1">
              <p className={cn(
                "text-sm font-medium mb-1",
                calorieExceeded ? "text-red-700 dark:text-red-300" : "text-amber-800 dark:text-amber-200"
              )}>
                {calorieExceeded 
                  ? t('home.kcalOverGoal').replace('{value}', String(Math.round((nutrition.calories.current || 0) - (nutrition.calories.target || 0))))
                  : (nutrition.calories.current || 0) > 0 
                  ? t('home.kcalRemaining').replace('{value}', String(Math.round((nutrition.calories.target || 0) - (nutrition.calories.current || 0))))
                  : t('home.startLogging')
                }
              </p>
              <p className="text-xs text-amber-600/70 dark:text-amber-400/70">
                {t('home.dailyGoal').replace('{value}', String(nutrition.calories.target))}
              </p>
            </div>
          </div>
          
          {/* Macro Pills */}
          <div className="flex gap-2">
            {/* Protein */}
            <div className={cn(
              "flex-1 p-2.5 rounded-2xl border transition-colors duration-300",
              proteinExceeded 
                ? "bg-red-100/50 dark:bg-red-900/20 border-red-200/30 dark:border-red-800/20"
                : "bg-rose-100/50 dark:bg-rose-900/20 border border-rose-200/30 dark:border-rose-800/20"
            )}>
              <div className="flex items-center justify-between mb-1">
                <span className={cn(
                  "text-[10px] font-medium",
                  proteinExceeded ? "text-red-600 dark:text-red-400" : "text-rose-600 dark:text-rose-400"
                )}>{t('home.protein')}</span>
                <span className={cn(
                  "text-[10px]",
                  proteinExceeded ? "text-red-500/60 dark:text-red-400/60" : "text-rose-500/60 dark:text-rose-400/60"
                )}>
                  {Math.round(nutrition.protein.current || 0)}g
                </span>
              </div>
              <div className={cn(
                "h-1.5 rounded-full overflow-hidden",
                proteinExceeded ? "bg-red-200/80 dark:bg-red-800/30" : "bg-rose-200/80 dark:bg-rose-800/30"
              )}>
                <motion.div
                  key={`protein-${nutrition.protein.current}-${nutrition.protein.target}`}
                  className={cn(
                    "h-full rounded-full",
                    proteinExceeded 
                      ? "bg-linear-to-r from-red-400 to-red-600" 
                      : "bg-linear-to-r from-rose-500 to-pink-600"
                  )}
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(proteinPercent, 100)}%` }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                />
              </div>
            </div>
            
            {/* Carbs */}
            <div className={cn(
              "flex-1 p-2.5 rounded-2xl border transition-colors duration-300",
              carbsExceeded 
                ? "bg-red-100/50 dark:bg-red-900/20 border-red-200/30 dark:border-red-800/20"
                : "bg-sky-100/50 dark:bg-sky-900/20 border border-sky-200/30 dark:border-sky-800/20"
            )}>
              <div className="flex items-center justify-between mb-1">
                <span className={cn(
                  "text-[10px] font-medium",
                  carbsExceeded ? "text-red-600 dark:text-red-400" : "text-sky-600 dark:text-sky-400"
                )}>{t('home.carbs')}</span>
                <span className={cn(
                  "text-[10px]",
                  carbsExceeded ? "text-red-500/60 dark:text-red-400/60" : "text-sky-500/60 dark:text-sky-400/60"
                )}>
                  {Math.round(nutrition.carbs.current || 0)}g
                </span>
              </div>
              <div className={cn(
                "h-1.5 rounded-full overflow-hidden",
                carbsExceeded ? "bg-red-200/80 dark:bg-red-800/30" : "bg-sky-200/80 dark:bg-sky-800/30"
              )}>
                <motion.div
                  key={`carbs-${nutrition.carbs.current}-${nutrition.carbs.target}`}
                  className={cn(
                    "h-full rounded-full",
                    carbsExceeded 
                      ? "bg-linear-to-r from-red-400 to-red-600" 
                      : "bg-linear-to-r from-sky-500 to-cyan-600"
                  )}
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(carbsPercent, 100)}%` }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                />
              </div>
            </div>
            
            {/* Fat */}
            <div className={cn(
              "flex-1 p-2.5 rounded-2xl border transition-colors duration-300",
              fatExceeded 
                ? "bg-red-100/50 dark:bg-red-900/20 border-red-200/30 dark:border-red-800/20"
                : "bg-amber-100/50 dark:bg-amber-900/20 border border-amber-200/30 dark:border-amber-800/20"
            )}>
              <div className="flex items-center justify-between mb-1">
                <span className={cn(
                  "text-[10px] font-medium",
                  fatExceeded ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400"
                )}>{t('home.fat')}</span>
                <span className={cn(
                  "text-[10px]",
                  fatExceeded ? "text-red-500/60 dark:text-red-400/60" : "text-amber-500/60 dark:text-amber-400/60"
                )}>
                  {Math.round(nutrition.fat.current || 0)}g
                </span>
              </div>
              <div className={cn(
                "h-1.5 rounded-full overflow-hidden",
                fatExceeded ? "bg-red-200/80 dark:bg-red-800/30" : "bg-amber-200/80 dark:bg-amber-800/30"
              )}>
                <motion.div
                  key={`fat-${nutrition.fat.current}-${nutrition.fat.target}`}
                  className={cn(
                    "h-full rounded-full",
                    fatExceeded 
                      ? "bg-linear-to-r from-red-400 to-red-600" 
                      : "bg-linear-to-r from-amber-500 to-orange-600"
                  )}
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(fatPercent, 100)}%` }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                />
              </div>
            </div>
          </div>
          
          {/* Tap hint */}
          <p className="text-center text-[10px] text-amber-500/50 dark:text-amber-400/50 mt-3">
            {t('home.tapToLogMeals')}
          </p>
        </div>
      </motion.div>
    </motion.section>
  );
}

// ═══════════════════════════════════════════════════════════════
// AI COACH PRESENCE - Floating Icon
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// Default Export with AppProvider wrapper for global state
// ═══════════════════════════════════════════════════════════════

export default function App() {
  // AppProvider is already in layout.tsx — do NOT wrap again here.
  // A duplicate provider would create two independent data-fetching
  // loops, doubling every /api/profile call and causing a request flood.
  return <ProgressCompanionHome />;
}
 
