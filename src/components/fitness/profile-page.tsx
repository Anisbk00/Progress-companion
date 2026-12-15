"use client";

import * as React from "react";
import { displayWeight, weightKg as toKg, profileDate, profileFields } from "@/lib/profile-values";
import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSupabaseAuth } from "@/lib/supabase/auth-context";
import { useLocale } from "@/lib/i18n/locale-context";
import { useRouter } from "next/navigation";
import {
  User,
  Crown,
  Flame,
  TrendingUp,
  TrendingDown,
  Minus,
  Target,
  Camera,
  CameraOff,
  Star,
  Zap,
  Activity,
  Calendar,
  Utensils,
  Dumbbell,
  Brain,
  Award,
  Lock,
  Check,
  Plus,
  ChevronRight,
  ChevronLeft,
  Scale,
  Edit3,
  Upload,
  Play,
  Beaker,
  Sparkles,
  Gauge,
  X,
  Save,
  Loader2,
  Settings,
  LogOut,
  Bell,
  RefreshCcw,
  Trash2,
  AlertTriangle,
  Fingerprint,
  Shield,
  ShieldOff,
  ChevronDown,
  ImageOff,
  Grid3x3,
  Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ConfidenceBadge } from "@/components/fitness/confidence-badge";
import { ProvenanceTag } from "@/components/fitness/provenance-tag";
import { SignOutAnimation } from "@/components/auth/sign-out-animation";
import { ProgressPhotoUploadSheet } from "@/components/fitness/progress-photo-upload-sheet";
import { useSetup } from "@/contexts/setup-context";
import { useNotificationContext } from "@/components/notifications/notification-provider";
import { NotificationBadge } from "@/components/notifications/notification-center";
import { cn } from "@/lib/utils";
import { format, subDays } from "date-fns";
import { useApp } from "@/contexts/app-context";
import { toast } from "sonner";
import { apiFetch, isMobileApp } from "@/lib/mobile-api";
import { calculatePersonalizedTargets } from "@/lib/personalized-targets";
// Capacitor plugins — lazy-loaded to avoid bundling native code in web builds
type FilesystemType = typeof import('@capacitor/filesystem');
type ShareType = typeof import('@capacitor/share');
let _Filesystem: FilesystemType | null = null;
let _Share: ShareType | null = null;
async function getFilesystem(): Promise<FilesystemType> {
  if (!_Filesystem) _Filesystem = await import('@capacitor/filesystem');
  return _Filesystem;
}
async function getShare(): Promise<ShareType> {
  if (!_Share) _Share = await import('@capacitor/share');
  return _Share;
}
// Dropdown imports removed (settings button now navigates directly)
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// ============================================
// Types
// ============================================

export interface ProfileData {
  profile?: {
    id: string;
    name: string | null;
    email: string;
    avatarUrl?: string;
    level: number;
    xp: number;
    xpToNextLevel: number;
    streak: number;
    consistency: number;
    active: boolean;
    trajectory: "improving" | "stable" | "declining";
    joinedAt: string;
    coachingTone: string;
  };
  // Real UserProfile data from database
  userProfile?: {
    heightCm: number | null;
    biologicalSex: string | null;
    birthDate: Date | null;
    activityLevel: string;
    fitnessLevel: string;
    primaryGoal: string | null;
    targetWeightKg: number | null;
    customCalorieTarget?: number | null;
  };
  stats?: {
    currentWeight: number | null;
    weightUnit: string;
    goalWeight: number | null;
    goalType: string;
    consistency: number;
    streak: number;
    weightTrend: "up" | "down" | "neutral";
    weightChange: number | null;
  };
  goal?: {
    primaryGoal: string;
    activityLevel: string;
    dailyCalorieTarget: number;
    proteinTarget: number;
    workoutDaysPerWeek: number;
    todayCalories: number;
    customCalorieTarget?: number | null;
  };
  settings?: {
    customCalorieTarget?: number | null;
    customProteinTarget?: number | null;
    customCarbsTarget?: number | null;
    customFatTarget?: number | null;
  };
  bodyComposition?: {
    id: string;
    date: string;
    bodyFatMin: number;
    bodyFatMax: number;
    bodyFatAvg?: number;
    muscleTone: number;
    confidence: number;
    photoCount: number;
    source: "model" | "device" | "manual";
    commentary: string;
  } | null;
  progressPhotos?: Array<{
    id: string;
    date: string;
    imageUrl: string;
    thumbnailUrl?: string | null;
    weight?: number | null;
    notes?: string | null;
    isHighlight?: boolean;
    bodyFat?: {
      min: number;
      max: number;
      confidence: number;
    } | null;
    muscleMass?: number | null;
    changeZones?: Array<{area: string; direction: string; confidence: number}> | null;
  }>;
  experiments?: Array<{
    id: string;
    title: string;
    description: string;
    duration: number;
    adherence: number;
    status: "available" | "active" | "completed";
    startedAt?: string;
    expectedOutcome: string;
    category: "nutrition" | "training" | "habit";
    dailyActions?: string[];
    whyItWorks?: string;
    tipsForSuccess?: string[];
  }>;
  snapshot?: {
    level: number;
    xp: number;
    streak: number;
    nutritionScore: number;
    totalPhotos: number;
    totalMeals: number;
    totalWorkouts: number;
    daysTracked: number;
  };
  milestones?: Array<{
    id: string;
    title: string;
    description: string;
    achievedAt?: string;
    progress?: number;
    totalRequired: number;
  }>;
}

// Default snapshot for new users
const DEFAULT_SNAPSHOT = {
  level: 1,
  xp: 0,
  streak: 0,
  nutritionScore: 0,
  totalPhotos: 0,
  totalMeals: 0,
  totalWorkouts: 0,
  daysTracked: 0,
};

const DEFAULT_PROFILE = {
  id: '',
  name: null,
  email: '',
  level: 1,
  xp: 0,
  xpToNextLevel: 100,
  streak: 0,
  consistency: 0,
  active: true,
  trajectory: 'stable' as const,
  joinedAt: new Date().toISOString(),
  coachingTone: 'supportive',
};

const DEFAULT_STATS = {
  currentWeight: null,
  weightUnit: 'kg',
  goalWeight: null,
  goalType: 'maintenance',
  consistency: 0,
  streak: 0,
  weightTrend: 'neutral' as const,
  weightChange: null,
};

const DEFAULT_GOAL = {
  primaryGoal: 'maintenance',
  activityLevel: 'moderate',
  dailyCalorieTarget: 2000,
  proteinTarget: 150,
  workoutDaysPerWeek: 3,
  todayCalories: 0,
};

// ============================================
// Profile Data Hook
// ============================================

function useProfileData(owner: string) {
  const sequence = useRef(0);
  const [data, setData] = useState<ProfileData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isMounted = useRef(true);
  const { t } = useLocale();
  const fetchData = useCallback(async () => {
    if (!isMounted.current) return;
    const mySequence = ++sequence.current;
    try {
      const response = await apiFetch('/api/profile', { cache: 'no-store' });
      if (!response.ok) throw new Error(t('profile.errors.fetchFailed'));
      const result = await response.json();
      if (result.user?.id !== owner) throw new Error(t('profile.errors.fetchFailed'));
      // Get latest weight for stats
      const latestWeight = result.latestWeight;
      const activeGoal = Array.isArray(result.goals) && result.goals.length > 0 ? result.goals[0] : null;
      const goalCalories = Number(activeGoal?.caloriesTarget ?? NaN);
      const goalProtein = Number(activeGoal?.proteinTargetG ?? NaN);

      // ── STRATEGY: Smart-calculated targets are the BASE, custom overrides layer on top ──
      // Same logic as nutrition-context.tsx fetchTargets():
      // 1. Always calculate fresh targets from profile data
      // 2. Overlay ONLY truly custom user overrides (customCalorieTarget from settings)
      // 3. Do NOT use auto-calculated goal row columns — those are stale snapshots
      //    of previous calculations and should not override fresh smart formulas
      const customCal = Number(result.settings?.customCalorieTarget ?? NaN);
      const hasCustomCal = Number.isFinite(customCal) && customCal > 0;

      let calculatedCalories = NaN;
      let calculatedProtein = NaN;
      const weightKg = toKg(Number(latestWeight?.value ?? NaN), latestWeight?.unit);
      if (Number.isFinite(weightKg) && weightKg > 0) {
        const calcInput = {
          weightKg,
          heightCm: result.profile?.heightCm ?? null,
          birthDate: result.profile?.birthDate ?? null,
          biologicalSex: result.profile?.biologicalSex ?? 'female',
          activityLevel: result.profile?.activityLevel ?? 'moderate',
          fitnessLevel: result.profile?.fitnessLevel ?? 'beginner',
          primaryGoal: result.profile?.primaryGoal ?? 'maintenance',
          targetWeightKg: result.profile?.targetWeightKg ?? null,
          targetDate: result.profile?.targetDate ?? null,
        };
        try {
          const calcTargets = calculatePersonalizedTargets(calcInput);
          calculatedCalories = calcTargets.dailyCalories;
          calculatedProtein = calcTargets.protein;
        } catch { /* fallback to defaults below */ }
      }

      // Priority: customCalorieTarget (explicitly user-set) > fresh calculated > stale goal row > 2000
      const resolvedCalorieTarget = hasCustomCal
        ? Math.round(customCal)
        : (Number.isFinite(calculatedCalories) && calculatedCalories > 0
          ? Math.round(calculatedCalories)
          : (Number.isFinite(goalCalories) && goalCalories > 0
            ? Math.round(goalCalories)
            : 2000));
      const resolvedProteinTarget = Number.isFinite(calculatedProtein) && calculatedProtein > 0
        ? Math.round(calculatedProtein)
        : (Number.isFinite(goalProtein) && goalProtein > 0
          ? Math.round(goalProtein)
          : 150);
      
      // Transform API response to ProfileData format
      const profileData: ProfileData = {
        profile: {
          id: result.user.id,
          name: result.user.name,
          email: result.user.email,
          avatarUrl: result.user.avatarUrl,
          level: result.user?.level || result.stats?.level || 1,
          xp: result.user?.xpProgress ?? (result.user?.xp || 0),
          xpToNextLevel: result.user?.xpToNextLevel || 100,
          streak: result.stats?.currentStreak || 0,
          consistency: result.stats?.consistencyScore || 0,
          active: true,
          trajectory: 'stable',
          joinedAt: result.user.createdAt,
          coachingTone: result.user.coachingTone || 'supportive',
        },
        userProfile: result.profile ? {
          heightCm: result.profile.heightCm,
          biologicalSex: result.profile.biologicalSex,
          birthDate: result.profile.birthDate,
          // Reverse map activityLevel: 'athlete' -> 'very_active' for UI compatibility
          activityLevel: result.profile.activityLevel === 'athlete' 
            ? 'very_active' 
            : (result.profile.activityLevel || 'moderate'),
          fitnessLevel: result.profile.fitnessLevel || 'beginner',
          // Reverse map primaryGoal: 'weight_loss' -> 'fat_loss' for UI compatibility
          primaryGoal: result.profile.primaryGoal === 'weight_loss' 
            ? 'fat_loss' 
            : (result.profile.primaryGoal || 'maintenance'),
          targetWeightKg: result.profile.targetWeightKg,
          customCalorieTarget: Number(result.settings?.customCalorieTarget ?? NaN) > 0
            ? Math.round(Number(result.settings?.customCalorieTarget))
            : null,
        } : undefined,
        stats: {
          currentWeight: latestWeight?.value || null,
          weightUnit: latestWeight?.unit || 'kg',
          goalWeight: result.profile?.targetWeightKg || null,
          // Reverse map goalType for display
          goalType: result.profile?.primaryGoal === 'weight_loss' 
            ? 'fat_loss' 
            : (result.profile?.primaryGoal || 'maintenance'),
          consistency: result.stats?.consistencyScore || 0,
          streak: result.stats?.currentStreak || 0,
          weightTrend: 'neutral' as const,
          weightChange: null,
        },
        goal: {
          // Reverse map primaryGoal: 'weight_loss' -> 'fat_loss' for UI
          primaryGoal: result.profile?.primaryGoal === 'weight_loss' 
            ? 'fat_loss' 
            : (result.profile?.primaryGoal || 'maintenance'),
          // Reverse map activityLevel: 'athlete' -> 'very_active' for UI
          activityLevel: result.profile?.activityLevel === 'athlete' 
            ? 'very_active' 
            : (result.profile?.activityLevel || 'moderate'),
          // Priority: customCalorieTarget > activeGoal.caloriesTarget > calculated > 2000
          // Previously fell back to hardcoded 2000 when goal row had no calories_target,
          // ignoring the calculated personalized target.
          dailyCalorieTarget: resolvedCalorieTarget,
          proteinTarget: resolvedProteinTarget,
          workoutDaysPerWeek: 3,
          todayCalories: 0,
          customCalorieTarget: Number(result.settings?.customCalorieTarget ?? NaN) > 0
            ? Math.round(Number(result.settings?.customCalorieTarget))
            : null,
        },
        settings: {
          customCalorieTarget: Number(result.settings?.customCalorieTarget ?? NaN) > 0
            ? Math.round(Number(result.settings?.customCalorieTarget))
            : null,
          customProteinTarget: Number(result.settings?.customProteinTarget ?? NaN) > 0
            ? Math.round(Number(result.settings?.customProteinTarget))
            : null,
          customCarbsTarget: Number(result.settings?.customCarbsTarget ?? NaN) > 0
            ? Math.round(Number(result.settings?.customCarbsTarget))
            : null,
          customFatTarget: Number(result.settings?.customFatTarget ?? NaN) > 0
            ? Math.round(Number(result.settings?.customFatTarget))
            : null,
        },
        bodyComposition: result.bodyComposition ? {
          id: result.bodyComposition.id,
          date: result.bodyComposition.date,
          bodyFatMin: Number(result.bodyComposition.bodyFatMin),
          bodyFatMax: Number(result.bodyComposition.bodyFatMax),
          bodyFatAvg: result.bodyComposition.bodyFatAvg != null ? Number(result.bodyComposition.bodyFatAvg) : Math.round((Number(result.bodyComposition.bodyFatMin) + Number(result.bodyComposition.bodyFatMax)) / 2),
          muscleTone: result.bodyComposition.muscleTone != null ? Number(result.bodyComposition.muscleTone) : 0,
          confidence: Number(result.bodyComposition.confidence),
          photoCount: Number(result.bodyComposition.photoCount) || 0,
          source: result.bodyComposition.source as 'model' | 'device' | 'manual',
          commentary: result.bodyComposition.commentary || '',
        } : null,
        progressPhotos: result.progressPhotos?.map((p: {
          id: string;
          capturedAt: Date | string;
          imageUrl: string;
          thumbnailUrl?: string;
          weight?: number | null;
          notes?: string;
          bodyFat?: { min: number; max: number; confidence: number } | null;
          muscleMass?: number | null;
          analysisSource?: string | null;
          analysisConfidence?: number | null;
          changeZones?: Array<{ area: string; direction: string; confidence: number }> | null;
        }) => ({
          id: p.id,
          date: typeof p.capturedAt === 'string' ? p.capturedAt : p.capturedAt.toISOString(),
          imageUrl: p.imageUrl,
          thumbnailUrl: p.thumbnailUrl,
          weight: p.weight,
          notes: p.notes,
          bodyFat: p.bodyFat,
          muscleMass: p.muscleMass,
          changeZones: p.changeZones,
          isHighlight: false,
        })) || [],
        experiments: result.experiments?.map((e: { 
          id: string; 
          title: string; 
          description?: string | null; 
          duration?: number;
          durationWeeks?: number; 
          adherence?: number;
          adherenceScore?: number | null; 
          status: string; 
          startedAt?: Date | string; 
          expectedOutcome?: string | null; 
          experimentType?: string;
          category?: string;
          dailyActions?: string[];
          whyItWorks?: string;
          tipsForSuccess?: string[];
        }) => ({
          id: e.id,
          title: e.title,
          description: e.description || '',
          duration: e.duration || (e.durationWeeks ? e.durationWeeks * 7 : 14),
          adherence: e.adherence || e.adherenceScore || 0,
          status: e.status as 'available' | 'active' | 'completed',
          startedAt: e.startedAt ? (typeof e.startedAt === 'string' ? e.startedAt : e.startedAt.toISOString()) : undefined,
          expectedOutcome: e.expectedOutcome || '',
          category: (e.category || e.experimentType === 'nutrition' ? 'nutrition' : e.experimentType === 'training' ? 'training' : 'habit') as 'nutrition' | 'training' | 'habit',
          dailyActions: e.dailyActions || [],
          whyItWorks: e.whyItWorks || '',
          tipsForSuccess: e.tipsForSuccess || [],
        })) || [],
        snapshot: {
          level: result.stats?.level || result.user?.level || 1,
          xp: result.stats?.xp || result.user?.xp || 0,
          streak: result.stats?.currentStreak || 0,
          nutritionScore: result.stats?.nutritionScore || 0,
          totalPhotos: result.stats?.totalProgressPhotos || 0,
          totalMeals: result.stats?.totalMeals || result.stats?.totalFoodLogEntries || 0,
          totalWorkouts: result.stats?.totalWorkouts || 0,
          daysTracked: result.stats?.totalMeasurements || 0,
        },
        milestones: result.goals?.map((g: { id: string; goalType: string; targetValue: number; currentValue?: number | null; status: string }) => ({
          id: g.id,
          title: g.goalType.replace('_', ' ').replace(/\b\w/g, (c: string) => c.toUpperCase()),
          description: `${t('profile.target')}: ${g.targetValue}`,
          achievedAt: g.status === 'completed' ? new Date().toISOString() : undefined,
          progress: g.currentValue || 0,
          totalRequired: g.targetValue,
        })) || [],
      };
      
      // Discard stale fetch results — a newer fetch has since started
      if (mySequence !== sequence.current) return;
      

      if (isMounted.current) {
        setData(profileData);
        setError(null);
      }
    } catch (err) {
      // Discard stale errors too
      if (mySequence !== sequence.current) return;
      if (isMounted.current) {
        setError(err instanceof Error ? err.message : t('common.unknownError'));
      }
    } finally {
      if (isMounted.current && mySequence === sequence.current) setIsLoading(false);
    }
  }, [t, owner]);

  useEffect(() => {
    isMounted.current = true;
    void fetchData();
    return () => {
      isMounted.current = false;
      sequence.current++;
    };
  }, [fetchData]);

  // Optimistic remove: instantly removes a photo from local state before API confirms
  // This prevents the "ghost photo" where deleted photos briefly reappear
  const removePhotoOptimistic = useCallback((photoId: string) => {
    setData(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        progressPhotos: prev.progressPhotos?.filter(p => p.id !== photoId) ?? [],
        snapshot: prev.snapshot ? {
          ...prev.snapshot,
          totalPhotos: Math.max(0, (prev.snapshot.totalPhotos || 0) - 1),
        } : prev.snapshot,
      };
    });
  }, []);

  return { data, isLoading, error, refetch: fetchData, refetchSilent: fetchData, removePhotoOptimistic };
}

// ============================================
// Utility Functions
// ============================================

function getTrajectoryGradient(trajectory: "improving" | "stable" | "declining"): string {
  switch (trajectory) {
    case "improving": return "from-orange-500/20 via-amber-500/10 to-transparent";
    case "stable": return "from-slate-500/20 via-gray-500/10 to-transparent";
    case "declining": return "from-blue-500/20 via-sky-500/10 to-transparent";
  }
}

function getTrajectoryColor(trajectory: "improving" | "stable" | "declining"): string {
  switch (trajectory) {
    case "improving": return "text-orange-500";
    case "stable": return "text-slate-500";
    case "declining": return "text-blue-500";
  }
}

function getGoalLabel(goal: string, t: (key: string) => string): string {
  switch (goal) {
    case "fat_loss": return t('profile.goal.fat_loss');
    case "muscle_gain": return t('profile.goal.muscle_gain');
    case "recomposition": return t('profile.goal.recomposition');
    case "maintenance": return t('profile.goal.maintenance');
    default: return goal;
  }
}

function getActivityLabel(level: string, t: (key: string) => string): string {
  switch (level) {
    case "sedentary": return t('profile.activity.sedentary');
    case "light": return t('profile.activity.light');
    case "moderate": return t('profile.activity.moderate');
    case "active": return t('profile.activity.active');
    case "very_active": return t('profile.activity.very_active');
    default: return level;
  }
}

function getGreeting(t: (key: string) => string): string {
  const hour = new Date().getHours();
  if (hour < 12) return t('home.greeting.morning');
  if (hour < 18) return t('home.greeting.afternoon');
  return t('home.greeting.evening');
}

// ============================================
// Components
// ============================================

// Profile Header
function ProfileHeader({
  profile,
  stats,
  onEditProfile,
  onOpenSettings,
  t,
}: {
  profile: NonNullable<ProfileData["profile"]>;
  stats: NonNullable<ProfileData["stats"]>;
  onEditProfile: () => void;
  onOpenSettings?: () => void;
  t: (key: string) => string;
}) {
  const { signOut } = useSupabaseAuth();
  const router = useRouter();
  const { needsSetup, openSetupModal } = useSetup();
  const { unreadCount, openNotificationCenter } = useNotificationContext();
  const xpProgress = (profile.xp / profile.xpToNextLevel) * 100;
  
  const handleGoToSettings = () => {
    onOpenSettings?.();
  };
  const trajectoryIcon = profile.trajectory === "improving" 
    ? <TrendingUp className="w-3 h-3" />
    : profile.trajectory === "declining"
    ? <TrendingDown className="w-3 h-3" />
    : <Minus className="w-3 h-3" />;
  
  const [showResetDialog, setShowResetDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [showSignOutAnimation, setShowSignOutAnimation] = useState(false);
  const [signOutStage, setSignOutStage] = useState<'processing' | 'success' | 'complete'>('processing');
  
  const handleSignOut = async () => {
    setIsSigningOut(true);
    setShowSignOutAnimation(true);
    setSignOutStage('processing');
    
    try {
      await signOut();
      
      // Show success stage
      setSignOutStage('success');
      
      // Wait for animation, then complete
      setTimeout(() => {
        setSignOutStage('complete');
        // Navigation is handled by signOut
      }, 1200);
      
    } catch (error) {
      // Lock errors are handled internally, but just in case
      const errorMsg = error instanceof Error ? error.message : String(error);
      if (!errorMsg.toLowerCase().includes('lock') && 
          !errorMsg.toLowerCase().includes('abort') &&
          !errorMsg.toLowerCase().includes('steal')) {
      }
      // Still redirect on error after brief delay
      setShowSignOutAnimation(false);
      window.location.href = '/';
    }
  };
  
  const handleResetApp = async () => {
    setIsResetting(true);
    try {
      const response = await apiFetch('/api/auth/reset', {
        method: 'POST',
      });
      
      if (response.ok) {
        toast.success(t('profile.resetSuccess'), {
          description: t('profile.resetSuccessDesc'),
        });
        // Refresh the page to show fresh state
        window.location.reload();
      } else {
        toast.error(t('profile.resetFailed'));
      }
    } catch (error) {
      toast.error(t('profile.resetFailedRetry'));
    } finally {
      setIsResetting(false);
      setShowResetDialog(false);
    }
  };
  
  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    try {
      const response = await apiFetch('/api/auth/delete', {
        method: 'DELETE',
      });
      
      if (response.ok) {
        toast.success(t('profile.deleteAccountSuccess'), {
          description: t('profile.deleteAccountSuccessDesc'),
        });
        // Clear all local caches to prevent stale data on next sign-in
        try { localStorage.removeItem('progress-companion-settings-cache'); } catch {}
        try { localStorage.removeItem('progress-companion-profile-cache'); } catch {}
        // Clear local state and redirect to home
        window.location.href = '/';
      } else {
        const data = await response.json();
        toast.error(data.error || t('profile.deleteAccountFailed'));
      }
    } catch (error) {
      toast.error(t('profile.deleteAccountFailedRetry'));
    } finally {
      setIsDeleting(false);
      setShowDeleteDialog(false);
    }
  };

  return (
    <motion.div
      data-testid="profile-header"
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        "relative overflow-hidden rounded-3xl p-4 sm:p-6",
        "bg-linear-to-br",
        getTrajectoryGradient(profile.trajectory),
        "border border-border"
      )}
    >
      <div className="absolute top-0 right-0 w-32 h-32 bg-linear-to-br from-emerald-500/20 to-teal-500/20 rounded-full blur-3xl" />
      
      {/* Mobile: 3-col row (photo | xp+level | edit), Desktop: horizontal */}
      <div className="relative flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-4">
        {/* Mobile: Photo | XP Bar + Level | Edit/Settings */}
        <div className="flex items-center gap-3 sm:justify-start sm:gap-4">
          {/* Avatar */}
          <div className="relative shrink-0">
            <div className={cn(
              "w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-linear-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white text-xl sm:text-2xl font-bold",
              profile.active && "ring-2 ring-emerald-500 ring-offset-2 ring-offset-background"
            )}>
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt={profile.name ?? 'User'} className="w-full h-full rounded-full object-cover" />
              ) : (
                (profile.name ?? 'U').charAt(0).toUpperCase()
              )}
            </div>

            {profile.active && (
              <motion.div
                className="absolute inset-0 rounded-full border-2 border-emerald-500"
                animate={{ scale: [1, 1.1, 1], opacity: [0.5, 0, 0.5] }}
                transition={{ duration: 2, repeat: Infinity }}
              />
            )}

            <div className="absolute -bottom-1 -right-1 w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-linear-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg">
              <Crown className="w-3 h-3 sm:w-4 sm:h-4 text-white" />
            </div>
          </div>

          {/* XP Bar + Level — mobile only, hidden on desktop (shown in Info section) */}
          <div className="flex-1 min-w-0 sm:hidden">
            <div className="h-2.5 bg-muted/80 rounded-full overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${xpProgress}%` }}
                transition={{ duration: 1, ease: "easeOut" }}
                className="h-full bg-linear-to-r from-emerald-500 to-teal-500 rounded-full"
              />
            </div>
            <div className="flex items-center justify-between mt-1">
              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                {t('profile.level')} {profile.level}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {profile.xp}/{profile.xpToNextLevel} {t('profile.xp')}
              </span>
            </div>
          </div>

          {/* Edit buttons - visible on mobile, hidden on desktop */}
          <div className="flex items-center gap-1 sm:hidden shrink-0">
            <NotificationBadge count={unreadCount} onClick={openNotificationCenter} />
            <button
              onClick={onEditProfile}
              className="p-2 rounded-lg bg-muted/50 hover:bg-muted transition-colors"
              aria-label="Edit Profile"
            >
              <Edit3 className="w-4 h-4 text-muted-foreground" />
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="p-2 rounded-lg bg-muted/50 hover:bg-muted transition-colors"
                  aria-label="More Options"
                >
                  <Settings className="w-4 h-4 text-muted-foreground" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>{t('profile.myAccount')}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleGoToSettings}>
                  <Settings className="w-4 h-4 mr-2" />
                  {t('settings.title')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleSignOut} className="text-red-600 focus:text-red-600">
                  <LogOut className="w-4 h-4 mr-2" />
                  {t('profile.signOut')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Info — desktop shows XP bar here, mobile hides it */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg sm:text-xl font-bold truncate">{profile.name ?? t('profile.defaultName')}</h1>
            <Badge className="bg-linear-to-r from-emerald-500 to-teal-600 text-white text-xs shrink-0 sm:inline-flex hidden">
              {t('profile.level')} {profile.level}
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            {t('profile.buildingHabits')}
          </p>
          
          {/* XP Bar — desktop only */}
          <div className="mt-3 hidden sm:block">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-muted-foreground">{t('profile.xpProgress')}</span>
              <span className="font-medium">{profile.xp} / {profile.xpToNextLevel}</span>
            </div>
            <div className="h-1.5 bg-muted rounded-full overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${xpProgress}%` }}
                transition={{ duration: 1, ease: "easeOut" }}
                className="h-full bg-linear-to-r from-emerald-500 to-teal-500 rounded-full"
              />
            </div>
          </div>

          {/* Badges row */}
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-orange-500/10 border border-orange-500/20">
              <Flame className="w-3 h-3 sm:w-4 sm:h-4 text-orange-500" />
              <span className="text-xs sm:text-sm font-medium text-orange-600">{profile.streak} {t('home.streak.days')} {t('home.streak.label')}</span>
            </div>

            <div className={cn(
              "flex items-center gap-1 px-2 py-1 rounded-lg",
              profile.trajectory === "improving" && "bg-orange-500/10 border border-orange-500/20",
              profile.trajectory === "stable" && "bg-slate-500/10 border border-slate-500/20",
              profile.trajectory === "declining" && "bg-blue-500/10 border border-blue-500/20"
            )}>
              <span className={getTrajectoryColor(profile.trajectory)}>
                {trajectoryIcon}
              </span>
              <span className={cn("text-xs sm:text-sm font-medium", getTrajectoryColor(profile.trajectory))}>
                {profile.trajectory === "improving" ? t('profile.improving') : 
                 profile.trajectory === "stable" ? t('profile.stable') : 
                 t('profile.declining')}
              </span>
            </div>
          </div>
        </div>

        {/* Desktop edit buttons - hidden on mobile */}
        <div className="hidden sm:flex items-center gap-1 shrink-0">
          <NotificationBadge count={unreadCount} onClick={openNotificationCenter} />
          <button
            onClick={onEditProfile}
            className="p-2 rounded-lg bg-muted/50 hover:bg-muted transition-colors"
            aria-label="Edit Profile"
          >
            <Edit3 className="w-4 h-4 text-muted-foreground" />
          </button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="p-2 rounded-lg bg-muted/50 hover:bg-muted transition-colors outline-none"
                aria-label="Settings"
              >
                <Settings className="w-4 h-4 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>{t('profile.myAccount')}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => {
                onOpenSettings?.();
              }}>
                <Settings className="mr-2 h-4 w-4" />
                <span>{t('settings.title')}</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem 
                className="text-red-600 focus:text-red-600"
                onClick={async () => {
                  await signOut();
                  router.push('/');
                }}
              >
                <LogOut className="mr-2 h-4 w-4" />
                <span>{t('settings.account.signOut')}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <p className="text-sm text-muted-foreground mt-4">
        {getGreeting(t)}, {profile.name ?? t('profile.defaultName')}. {t('profile.journeyToday')}
      </p>
      
      {/* Reset Confirmation Dialog */}
      <AlertDialog open={showResetDialog} onOpenChange={setShowResetDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('profile.resetApp')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('profile.resetAppDesc')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isResetting}>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleResetApp}
              disabled={isResetting}
              className="bg-red-500 hover:bg-red-600 focus:ring-red-500"
            >
              {isResetting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {t('profile.resetting')}
                </>
              ) : (
                t('profile.resetEverything')
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      
      {/* Delete Account Confirmation Dialog */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-red-600">{t('dialog.deleteAccount.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('profile.deleteAccount.warning')} <strong>{t('profile.deleteAccount.permanentlyDelete')}</strong> {t('profile.deleteAccount.allDataIncluding')}
              <br /><br />
              • {t('profile.deleteItem.profile')}<br />
              • {t('profile.deleteItem.meals')}<br />
              • {t('profile.deleteItem.workouts')}<br />
              • {t('profile.deleteItem.photos')}<br />
              • {t('profile.deleteItem.goals')}
              <br /><br />
              <strong>{t('profile.deleteCannotUndo')}</strong> {t('profile.deleteNeedNewAccount')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteAccount}
              disabled={isDeleting}
              className="bg-red-600 hover:bg-red-700 focus:ring-red-500"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {t('dialog.deleteAccount.deleting')}
                </>
              ) : (
                t('dialog.deleteAccount.confirm')
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      
      {/* Sign Out Animation */}
      <SignOutAnimation
        isVisible={showSignOutAnimation}
        stage={signOutStage}
        userName={profile.name ?? undefined}
      />
    </motion.div>
  );
}
const MemoizedProfileHeader = React.memo(ProfileHeader);

// Evolution Metrics Strip - APPROVED BY USER
function EvolutionMetricsStrip({
  stats,
  bodyComposition,
  snapshot,
  onMetricTap,
  t,
}: {
  stats: NonNullable<ProfileData["stats"]>;
  bodyComposition: ProfileData["bodyComposition"];
  snapshot: NonNullable<ProfileData["snapshot"]>;
  onMetricTap: (id: string) => void;
  t: (key: string) => string;
}) {
  // Calculate weight progress
  const weightProgress = useMemo(() => stats.goalWeight && stats.currentWeight
    ? stats.goalType === 'fat_loss'
      ? Math.min(100, ((stats.goalWeight - stats.currentWeight + 10) / 20) * 100)
      : Math.min(100, ((stats.currentWeight - stats.goalWeight + 10) / 20) * 100)
    : 0, [stats.goalWeight, stats.currentWeight, stats.goalType]);

  const metrics = useMemo(() => [
    { 
      id: "weight", 
      label: stats.goalWeight ? `${stats.currentWeight?.toFixed(1) || "--"} → ${stats.goalWeight.toFixed(1)}` : t('profile.currentWeight'), 
      value: stats.currentWeight?.toFixed(1) || "--", 
      unit: stats.weightUnit, 
      icon: Scale,
      subtext: stats.goalWeight ? `${t('profile.target')}: ${stats.goalWeight.toFixed(1)} kg` : undefined
    },
    { id: "bodyFat", label: t('analytics.bodyFat'), value: bodyComposition ? (bodyComposition.bodyFatAvg ?? Math.round((bodyComposition.bodyFatMin + bodyComposition.bodyFatMax) / 2)).toString() : "--", unit: "%", icon: Activity },
    { id: "streak", label: t('home.streak.label'), value: `${stats.streak}`, unit: t('home.streak.days'), icon: Flame },
    { 
      id: "consistency", 
      label: t('profile.consistency'), 
      value: `${stats.consistency}`, 
      unit: "%", 
      icon: Gauge,
      subtext: stats.consistency >= 80 ? t('profile.excellent') : stats.consistency >= 50 ? t('profile.goodProgress') : t('profile.keepTracking')
    },
  ], [stats, bodyComposition, t]);

  return (
    <div className="flex gap-3">
      {metrics.map((metric, index) => {
        const Icon = metric.icon;
        return (
          <motion.button
            key={metric.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.05 }}
            onClick={() => onMetricTap(metric.id)}
            className="flex-1 p-3 rounded-xl bg-card/80 backdrop-blur-sm border border-border/50 hover:border-emerald-500/30 transition-all active:scale-95 shadow-sm"
          >
            <Icon className="w-4 h-4 text-muted-foreground mx-auto mb-1.5" />
            <div className="text-center">
              <span className="text-lg font-bold block leading-tight">{metric.value}</span>
              <span className="text-[10px] text-muted-foreground">{metric.unit}</span>
            </div>
            <p className="text-[10px] text-muted-foreground mt-1 text-center truncate">{metric.label}</p>
            {metric.subtext && (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5 text-center truncate">{metric.subtext}</p>
            )}
          </motion.button>
        );
      })}
    </div>
  );
}
const MemoizedEvolutionMetricsStrip = React.memo(EvolutionMetricsStrip);

// AI Evolution Summary - APPROVED BY USER (Enhanced visibility)
function AIEvolutionSummary({ stats, bodyComposition }: { stats: NonNullable<ProfileData["stats"]>; bodyComposition: ProfileData["bodyComposition"] }) {
  const { t } = useLocale();
  const summary = useMemo(() => {
    const parts: string[] = [];
    
    if (stats.weightTrend === "down") {
      parts.push(t('profile.weightTrendingDown'));
    } else if (stats.weightTrend === "up") {
      parts.push(t('profile.weightTrendingUp'));
    }
    
    if (bodyComposition) {
      parts.push(`${t('profile.bodyFatEstimatedAt')} ${bodyComposition.bodyFatMin}-${bodyComposition.bodyFatMax}%`);
    }
    
    if (stats.consistency >= 80) {
      parts.push(t('profile.excellentConsistency'));
    } else if (stats.consistency >= 50) {
      parts.push(t('profile.steadyProgressEvolution'));
    }
    
    if (parts.length === 0) {
      return t('profile.keepLoggingEvolution');
    }
    
    return parts.join(". ") + `. ${t('profile.stayConsistentTracking')}`;
  }, [stats.weightTrend, stats.consistency, bodyComposition, t]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative overflow-hidden p-4 rounded-2xl bg-linear-to-br from-violet-500/20 via-purple-500/15 to-fuchsia-500/10 border-2 border-purple-500/30 shadow-lg shadow-purple-500/5"
    >
      {/* Animated background gradient */}
      <div className="absolute inset-0 bg-linear-to-r from-purple-500/5 via-violet-500/10 to-purple-500/5 animate-pulse" />
      
      <div className="relative flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-linear-to-br from-purple-500 to-violet-600 flex items-center justify-center shrink-0 shadow-md">
          <Sparkles className="w-5 h-5 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-base font-semibold text-purple-700 dark:text-purple-300">{t('profile.aiEvolutionSummary')}</p>
            <Badge className="bg-purple-500/20 text-purple-600 text-[10px] px-1.5 py-0.5">{t('profile.ai')}</Badge>
          </div>
          <p className="text-sm text-foreground/80 mt-1.5 leading-relaxed">
            {summary}
          </p>
        </div>
      </div>
    </motion.div>
  );
}
const MemoizedAIEvolutionSummary = React.memo(AIEvolutionSummary);

// Milestones Section - APPROVED BY USER
function MilestonesSection({
  milestones,
  onMilestoneTap,
  isLoading,
}: {
  milestones: NonNullable<ProfileData["milestones"]>;
  onMilestoneTap: (milestone: NonNullable<ProfileData["milestones"]>[0]) => void;
  isLoading?: boolean;
}) {
  const { t } = useLocale();
  const milestonesList = milestones ?? [];
  const achievedCount = useMemo(() => milestonesList.filter(m => m.achievedAt).length, [milestonesList]);
  
  return (
    <Card className="white-card athena-card-marble athena-accent-inlay">
      <CardHeader className="pb-2 pt-4 px-4">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Award className="w-4 h-4 text-emerald-500" />
            {t('profile.milestones')}
          </CardTitle>
          <span className="text-xs text-muted-foreground">
            {achievedCount} {t('profile.achieved')}
          </span>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 space-y-2">
        {isLoading && milestonesList.length === 0 ? (
          <div className="flex items-center justify-center py-6 gap-2 text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span className="text-xs">{t('profile.loadingMilestones')}</span>
          </div>
        ) : milestonesList.map((milestone, index) => {
          const isAchieved = !!milestone.achievedAt;
          const progress = milestone.progress ? (milestone.progress / milestone.totalRequired) * 100 : 0;
          
          return (
            <motion.button
              key={milestone.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.05 }}
              onClick={() => onMilestoneTap(milestone)}
              className={cn(
                "w-full p-3 rounded-xl border text-left transition-all active:scale-[0.98]",
                isAchieved
                  ? "bg-linear-to-r from-emerald-500/10 to-teal-500/10 border-emerald-500/20"
                  : "bg-card/60 border-border/50 hover:border-emerald-500/30"
              )}
            >
              <div className="flex items-center gap-3">
                <div className={cn(
                  "w-9 h-9 rounded-xl flex items-center justify-center",
                  isAchieved ? "bg-emerald-500/20" : "bg-muted/50"
                )}>
                  {isAchieved ? (
                    <Award className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <Target className="w-4 h-4 text-muted-foreground" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{milestone.title}</p>
                  <p className="text-xs text-muted-foreground truncate">{milestone.description}</p>
                  {!isAchieved && milestone.progress !== undefined && (
                    <div className="mt-1.5 h-1 bg-muted/50 rounded-full overflow-hidden">
                      <motion.div
                        className="h-full bg-linear-to-r from-emerald-500 to-teal-500 rounded-full"
                        initial={{ width: 0 }}
                        animate={{ width: `${progress}%` }}
                        transition={{ duration: 0.5, delay: 0.3 }}
                      />
                    </div>
                  )}
                </div>
                {isAchieved && milestone.achievedAt && (
                  <span className="text-xs text-muted-foreground">
                    {format(new Date(milestone.achievedAt), "MMM d")}
                  </span>
                )}
                {!isAchieved && milestone.progress !== undefined && (
                  <span className="text-xs text-muted-foreground">
                    {milestone.progress}/{milestone.totalRequired}
                  </span>
                )}
              </div>
            </motion.button>
          );
        })}
      </CardContent>
    </Card>
  );
}
const MemoizedMilestonesSection = React.memo(MilestonesSection);

// Goal Architecture Card
function GoalArchitectureCard({
  goal,
  onAdjust,
  t,
}: {
  goal: NonNullable<ProfileData["goal"]>;
  onAdjust: () => void;
  t: (key: string) => string;
}) {
  const calorieProgress = goal.dailyCalorieTarget > 0 
    ? Math.min(100, (goal.todayCalories / goal.dailyCalorieTarget) * 100)
    : 0;

  return (
    <Card>
      <CardHeader className="pb-2 pt-4 px-4">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-500" />
            {t('profile.goalArchitecture')}
          </CardTitle>
          <Button variant="outline" size="sm" onClick={onAdjust} className="h-7 text-xs">
            {t('common.edit')}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground">{t('profile.primaryGoalLabel')}</p>
            <Badge className={cn(
              "mt-1",
              goal.primaryGoal === "fat_loss" && "bg-rose-500/20 text-rose-600",
              goal.primaryGoal === "muscle_gain" && "bg-blue-500/20 text-blue-600",
              goal.primaryGoal === "recomposition" && "bg-purple-500/20 text-purple-600",
              goal.primaryGoal === "maintenance" && "bg-slate-500/20 text-slate-600"
            )}>
              {getGoalLabel(goal.primaryGoal, t)}
            </Badge>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted-foreground">{t('profile.activityLevel')}</p>
            <p className="text-sm font-medium mt-1">{getActivityLabel(goal.activityLevel, t)}</p>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-muted/50">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium">{t('profile.dailyCalorieTarget')}</span>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-emerald-500">{goal.dailyCalorieTarget} kcal</span>
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium border",
                  goal.customCalorieTarget
                    ? "bg-purple-500/10 text-purple-600 border-purple-500/20 dark:text-purple-400"
                    : "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:text-emerald-400"
                )}
              >
                {goal.customCalorieTarget ? t('profile.custom') : t('profile.auto')}
              </span>
            </div>
          </div>
          <div className="h-2 bg-muted rounded-full overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${calorieProgress}%` }}
              transition={{ duration: 0.5 }}
              className="h-full bg-linear-to-r from-emerald-500 to-teal-500 rounded-full"
            />
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            {t('profile.proteinTarget')}: {goal.proteinTarget}g • {goal.workoutDaysPerWeek} {t('profile.workoutDaysPerWeek')}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
const MemoizedGoalArchitectureCard = React.memo(GoalArchitectureCard);

// AI Body Composition
function AIBodyComposition({
  result,
  onUploadPhoto,
}: {
  result: ProfileData["bodyComposition"];
  onUploadPhoto: () => void;
}) {
  const { t } = useLocale();
  if (!result) {
    return (
      <Card className="overflow-hidden">
        <CardHeader className="pb-2 pt-4 px-4">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <Brain className="w-4 h-4 text-purple-500" />
              {t('profile.aiBodyComposition')}
            </CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={onUploadPhoto}
              className="h-7 text-xs"
            >
              <Upload className="w-3 h-3 mr-1" />
              {t('profile.setup')}
            </Button>
          </div>
          <CardDescription>
            {t('profile.uploadToEnableAnalysis')}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          <div className="text-center py-6">
            <Camera className="w-12 h-12 mx-auto mb-3 text-muted-foreground/30" />
            <p className="text-sm text-muted-foreground">
              {t('profile.uploadForEstimates')}
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const bodyFatAvg = (result.bodyFatMin + result.bodyFatMax) / 2;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-2 pt-4 px-4">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Brain className="w-4 h-4 text-purple-500" />
            {t('profile.aiBodyComposition')}
          </CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={onUploadPhoto}
            className="h-7 text-xs"
          >
            <Upload className="w-3 h-3 mr-1" />
            {t('profile.update')}
          </Button>
        </div>
        <CardDescription>
          {t('profile.photoPoweredEstimation')}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        <div className="flex gap-4">
          <div className="relative w-24 h-24 shrink-0">
            <svg viewBox="0 0 100 100" className="w-full h-full">
              <circle
                cx="50"
                cy="50"
                r="40"
                fill="none"
                stroke="currentColor"
                strokeWidth="10"
                className="text-muted opacity-20"
              />
              <circle
                cx="50"
                cy="50"
                r="40"
                fill="none"
                stroke="#a855f7"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={`${bodyFatAvg * 2.51} 251`}
                transform="rotate(-90 50 50)"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-lg font-bold">{bodyFatAvg}%</span>
              <span className="text-[10px] text-muted-foreground">{t('profile.bodyFat')}</span>
            </div>
          </div>

          <div className="flex-1 space-y-2">
            <div className="p-2 rounded-lg bg-purple-500/10 border border-purple-500/20">
              <p className="text-xs text-muted-foreground">{t('profile.estimatedRange')}</p>
              <p className="text-sm font-bold text-purple-600">
                {result.bodyFatMin}–{result.bodyFatMax}%
              </p>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">{t('profile.muscleTone')}</span>
              <span className="font-medium">{result.muscleTone}/100</span>
            </div>

            <div className="flex items-center gap-2">
              <ConfidenceBadge confidence={result.confidence} size="xs" />
              <span className="text-xs text-muted-foreground">
                {result.photoCount} {t('profile.photos')}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-3 p-3 rounded-xl bg-muted/50">
          <p className="text-xs text-muted-foreground">{result.commentary}</p>
        </div>

        <div className="mt-2">
          <ProvenanceTag
            source={result.source}
            timestamp={new Date(result.date)}
            rationale={t('profile.aiEstimationFromPhotos')}
          />
        </div>
      </CardContent>
    </Card>
  );
}
const MemoizedAIBodyComposition = React.memo(AIBodyComposition);

// Transformation Archive
function TransformationArchive({
  photos,
  onPhotoTap,
  onUploadPhoto,
  onViewAll,
  isLoading,
}: {
  photos: NonNullable<ProfileData["progressPhotos"]>;
  onPhotoTap: (photo: NonNullable<ProfileData["progressPhotos"]>[0]) => void;
  onUploadPhoto: () => void;
  onViewAll?: () => void;
  isLoading?: boolean;
}) {
  const { t } = useLocale();
  const [loadedImages, setLoadedImages] = useState<Set<string>>(new Set());
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());

  const MAX_VISIBLE = 4;
  // Photos are already sorted recent-first from API; ensure it
  const sortedPhotos = useMemo(() => 
    [...photos].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [photos]
  );
  const visiblePhotos = sortedPhotos.slice(0, MAX_VISIBLE);
  const hasMore = sortedPhotos.length > MAX_VISIBLE;
  const hasRealImage = (photo: NonNullable<ProfileData["progressPhotos"]>[0]) =>
    !!photo.imageUrl && !photo.imageUrl.startsWith('test://');

  return (
    <Card>
      <CardHeader className="pb-2 pt-4 px-4">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Camera className="w-4 h-4 text-emerald-500" />
            {t('profile.transformationArchive')}
            {photos.length > 0 && (
              <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] px-1.5 py-0">
                {photos.length}
              </Badge>
            )}
          </CardTitle>
          <Button
            size="sm"
            onClick={onUploadPhoto}
            className="h-7 text-xs bg-emerald-500 hover:bg-emerald-600"
          >
            <Plus className="w-3 h-3 mr-1" />
            {t('profile.upload')}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        {photos.length === 0 ? (
          isLoading ? (
            <div className="flex items-center justify-center py-8 gap-2 text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="text-xs">{t('profile.loadingPhotos')}</span>
            </div>
          ) : (
          <div className="text-center py-8">
            <div className="w-14 h-14 rounded-full bg-muted/80 flex items-center justify-center mx-auto mb-3">
              <CameraOff className="w-7 h-7 text-muted-foreground/50" />
            </div>
            <p className="text-sm text-muted-foreground">
              {t('profile.uploadForAnalysis')}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={onUploadPhoto}
              className="mt-3"
            >
              {t('profile.uploadFirstPhoto')}
            </Button>
          </div>
          )
        ) : (
          <>
            {/* 2x2 grid of most recent 4 photos */}
            <div className="grid grid-cols-2 gap-2">
              {visiblePhotos.map((photo, index) => {
                const isLoaded = loadedImages.has(photo.id);
                const isFailed = failedImages.has(photo.id);
                const showRealImage = hasRealImage(photo);

                return (
                  <motion.button
                    key={photo.id}
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: index * 0.04, duration: 0.25 }}
                    onClick={(e) => { (e.currentTarget as HTMLElement).blur(); onPhotoTap(photo); }}
                    className="aspect-square rounded-xl overflow-hidden relative touch-manipulation bg-muted/50"
                  >
                    {/* Loading skeleton */}
                    {showRealImage && !isLoaded && !isFailed && (
                      <div className="absolute inset-0 bg-muted animate-pulse flex items-center justify-center">
                        <Loader2 className="w-4 h-4 text-muted-foreground/30 animate-spin" />
                      </div>
                    )}

                    {/* Image */}
                    {showRealImage && !isFailed && (
                      <img
                        src={photo.imageUrl}
                        alt="Progress photo"
                        className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300"
                        style={{ opacity: isLoaded ? 1 : 0 }}
                        onLoad={() =>
                          setLoadedImages((prev) => new Set(prev).add(photo.id))
                        }
                        onError={() => {
                          setLoadedImages((prev) => {
                            const next = new Set(prev);
                            next.delete(photo.id);
                            return next;
                          });
                          setFailedImages((prev) => new Set(prev).add(photo.id));
                        }}
                      />
                    )}

                    {/* Placeholder */}
                    {(!showRealImage || isFailed) && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-linear-to-br from-muted to-muted/50">
                        {isFailed ? (
                          <ImageOff className="w-6 h-6 text-muted-foreground/40" />
                        ) : (
                          <User className="w-7 h-7 text-emerald-500/30" />
                        )}
                      </div>
                    )}

                    {/* Body fat overlay — top left */}
                    {photo.bodyFat && isLoaded && (
                      <div className="absolute top-1.5 left-1.5">
                        <div className="bg-black/60 backdrop-blur-sm rounded-full px-2 py-0.5 inline-flex items-center gap-1">
                          <Activity className="w-2 h-2.5 text-emerald-400" />
                          <span className="text-[11px] text-white font-semibold leading-none">
                            {Math.round((photo.bodyFat.min + photo.bodyFat.max) / 2)}% {t('profile.bf')}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Weight overlay — top right */}
                    {photo.weight && isLoaded && (
                      <div className="absolute top-1.5 right-1.5">
                        <div className="bg-black/60 backdrop-blur-sm rounded-full px-2 py-0.5 inline-flex items-center gap-1">
                          <Scale className="w-2 h-2.5 text-blue-400" />
                          <span className="text-[11px] text-white font-semibold leading-none">
                            {photo.weight}{t('profile.kg')}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Date label */}
                    {isLoaded && (
                      <div className="absolute bottom-0 left-0 right-0 p-1.5 bg-linear-to-t from-black/60 to-transparent pointer-events-none">
                        <p className="text-[11px] text-white font-medium leading-none">
                          {format(new Date(photo.date), "MMM d")}
                        </p>
                      </div>
                    )}
                  </motion.button>
                );
              })}
            </div>

            {/* View All button when there are more photos */}
            {hasMore && (
              <motion.button
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: visiblePhotos.length * 0.04 }}
                onClick={onViewAll}
                className="w-full mt-2 py-3 rounded-xl bg-muted/30 border border-dashed border-muted-foreground/20 flex items-center justify-center gap-2 hover:bg-muted/50 active:scale-[0.98] transition-all touch-manipulation"
              >
                <Grid3x3 className="w-4 h-4 text-muted-foreground" />
                <span className="text-xs text-muted-foreground font-medium">{t('profile.viewAll')} {photos.length} {t('profile.photos')}</span>
              </motion.button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
const MemoizedTransformationArchive = React.memo(TransformationArchive);

// Countdown timer hook for active experiments
function useExperimentCountdown(startDate: string | undefined, durationDays: number) {
  const [timeLeft, setTimeLeft] = useState<{ days: number; hours: number; minutes: number } | null>(null);

  useEffect(() => {
    if (!startDate) return;

    const calculateTimeLeft = () => {
      const start = new Date(startDate).getTime();
      const now = Date.now();
      const end = start + durationDays * 24 * 60 * 60 * 1000;
      const diff = end - now;

      if (diff <= 0) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0 });
        return;
      }

      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      setTimeLeft({ days, hours, minutes });
    };

    calculateTimeLeft();
    const interval = setInterval(calculateTimeLeft, 60000); // update every minute
    return () => clearInterval(interval);
  }, [startDate, durationDays]);

  return timeLeft;
}

// Micro-Experiments Carousel
function MicroExperimentsCarousel({
  experiments,
  onStartExperiment,
  onCompleteExperiment,
  startingExperimentId,
  completingExperimentId,
  onGenerateExperiments,
  isGenerating,
  isLoading,
}: {
  experiments: NonNullable<ProfileData["experiments"]>;
  onStartExperiment: (experiment: NonNullable<ProfileData["experiments"]>[0]) => void;
  onCompleteExperiment: (experiment: NonNullable<ProfileData["experiments"]>[0]) => void;
  startingExperimentId: string | null;
  completingExperimentId: string | null;
  onGenerateExperiments: () => void;
  isGenerating: boolean;
  isLoading?: boolean;
}) {
  const { t } = useLocale();
  const [selectedExperiment, setSelectedExperiment] = useState<NonNullable<ProfileData["experiments"]>[0] | null>(null);
  const [showDetail, setShowDetail] = useState(false);

  const getCategoryIcon = (category: NonNullable<ProfileData["experiments"]>[0]["category"]) => {
    switch (category) {
      case "nutrition": return <Utensils className="w-4 h-4" />;
      case "training": return <Dumbbell className="w-4 h-4" />;
      case "habit": return <Zap className="w-4 h-4" />;
    }
  };

  const getCategoryColor = (category: NonNullable<ProfileData["experiments"]>[0]["category"]) => {
    switch (category) {
      case "nutrition": return "text-emerald-500 bg-emerald-500/10";
      case "training": return "text-blue-500 bg-blue-500/10";
      case "habit": return "text-purple-500 bg-purple-500/10";
    }
  };

  const getCategoryLabel = (category: NonNullable<ProfileData["experiments"]>[0]["category"]) => {
    switch (category) {
      case "nutrition": return t('profile.category.nutrition');
      case "training": return t('profile.category.training');
      case "habit": return t('profile.category.habit');
    }
  };

  // Sort: active first, then available (newest), then completed at the back
  const sortedExperiments = useMemo(() => {
    return [...experiments].sort((a, b) => {
      const order = { active: 0, available: 1, completed: 2 };
      const aOrder = order[a.status as keyof typeof order] ?? 1;
      const bOrder = order[b.status as keyof typeof order] ?? 1;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return 0;
    });
  }, [experiments]);

  const activeExperiment = sortedExperiments.find(exp => exp.status === 'active');
  const nonActiveExperiments = sortedExperiments.filter(exp => exp.status !== 'active');
  const countdown = useExperimentCountdown(activeExperiment?.startedAt, activeExperiment?.duration ?? 0);

  const handleExperimentClick = (exp: NonNullable<ProfileData["experiments"]>[0]) => {
    setSelectedExperiment(exp);
    setShowDetail(true);
  };

  return (
    <>
      <Card>
        <CardHeader className="pb-2 pt-4 px-4">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Beaker className="w-4 h-4 text-emerald-500" />
                {t('profile.microExperiments')}
              </CardTitle>
              <CardDescription className="mt-1">
                {activeExperiment 
                  ? `${t('profile.activeLabel')}: ${activeExperiment.title}` 
                  : nonActiveExperiments.length > 0
                    ? `${nonActiveExperiments.filter(e => e.status !== 'completed').length} ${t('profile.experimentsReady')}`
                    : t('profile.aiPoweredExperiments')}
              </CardDescription>
            </div>
            {!activeExperiment && nonActiveExperiments.length === 0 && (
              <Button
                size="sm"
                onClick={onGenerateExperiments}
                disabled={isGenerating}
                className="bg-emerald-500 hover:bg-emerald-600"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                    {t('profile.generating')}
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3 h-3 mr-1" />
                    {t('profile.generate')}
                  </>
                )}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          {/* Show active experiment status if exists */}
          {activeExperiment && (
            <div className="mb-4 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center">
                  <Check className="w-3 h-3 text-white" />
                </div>
                <span className="text-sm font-medium text-emerald-600">{t('profile.activeExperiment')}</span>
                {countdown && (
                  <Badge variant="outline" className="text-[10px] ml-auto font-mono">
                    <Clock className="w-3 h-3 mr-1" />
                    {countdown.days > 0 && `${countdown.days}d `}
                    {countdown.hours}h {countdown.minutes}m {t('profile.left')}
                  </Badge>
                )}
              </div>
              <p className="text-sm font-semibold">{activeExperiment.title}</p>
              <p className="text-xs text-muted-foreground mt-1">{activeExperiment.description}</p>

              {/* Progress bar based on time elapsed */}
              {activeExperiment.startedAt && (
                <div className="mt-3">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-muted-foreground">{t('profile.timeProgress')}</span>
                    <span className="font-medium">
                      {activeExperiment.duration - (countdown?.days ?? activeExperiment.duration)} / {activeExperiment.duration} {t('profile.days')}
                    </span>
                  </div>
                  <div className="h-2 bg-muted rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full transition-all"
                      style={{ width: `${Math.min(100, ((activeExperiment.duration - (countdown?.days ?? activeExperiment.duration)) / activeExperiment.duration) * 100)}%` }}
                    />
                  </div>
                </div>
              )}
              
              {/* Daily Actions */}
              {activeExperiment.dailyActions && activeExperiment.dailyActions.length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-medium text-muted-foreground mb-1">{t('profile.dailyActions')}:</p>
                  <ul className="text-xs text-muted-foreground space-y-1">
                    {activeExperiment.dailyActions.map((action: any, idx: any) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <Check className="w-3 h-3 text-emerald-500 mt-0.5 shrink-0" />
                        <span>{action}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              
              {/* Complete Button */}
              <Button
                className="w-full mt-3 bg-emerald-500 hover:bg-emerald-600"
                onClick={() => onCompleteExperiment(activeExperiment)}
                disabled={completingExperimentId === activeExperiment.id}
              >
                {completingExperimentId === activeExperiment.id ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    {t('profile.completing')}
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 mr-2" />
                    {t('profile.markAsCompleted')}
                  </>
                )}
              </Button>
            </div>
          )}
          
          {/* Available / Completed experiments — horizontal scroll */}
          {nonActiveExperiments.length > 0 ? (
            <div className="overflow-x-auto -mx-1 px-1 pb-1 scrollbar-thin">
              <div className="flex gap-3" style={{ minWidth: 'max-content' }}>
                {nonActiveExperiments.map((exp) => {
                  const isStarting = startingExperimentId === exp.id;
                  const isDisabled = !!activeExperiment || isStarting;
                  const isCompleted = exp.status === 'completed';
                  
                  return (
                    <motion.div
                      key={exp.id}
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      className={cn(
                        "shrink-0 w-64 p-4 rounded-2xl border cursor-pointer transition-all flex flex-col",
                        isCompleted
                          ? "bg-muted/30 border-border/50 opacity-50"
                          : "bg-gradient-to-br from-emerald-500/10 to-teal-500/10 border-emerald-500/20 hover:border-emerald-500/40",
                        !isDisabled && !isCompleted && "hover:shadow-md"
                      )}
                      onClick={() => handleExperimentClick(exp)}
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <div className={cn(
                          "w-8 h-8 rounded-lg flex items-center justify-center",
                          getCategoryColor(exp.category)
                        )}>
                          {isCompleted ? <Check className="w-4 h-4" /> : getCategoryIcon(exp.category)}
                        </div>
                        <Badge variant="outline" className="text-[10px]">
                          {exp.duration} {t('profile.days')}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {getCategoryLabel(exp.category)}
                        </Badge>
                        {isCompleted && (
                          <Badge variant="outline" className="text-[10px] text-emerald-600 border-emerald-500/30 ml-auto">
                            {t('profile.done')}
                          </Badge>
                        )}
                      </div>

                      <h4 className="text-sm font-semibold">{exp.title}</h4>
                      <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{exp.description}</p>

                      {/* Daily action preview */}
                      {exp.dailyActions && exp.dailyActions.length > 0 && (
                        <div className="mt-2 p-2 rounded-lg bg-muted/30">
                          <p className="text-[10px] font-medium text-muted-foreground mb-1">{t('profile.whatYouWillDo')}</p>
                          <p className="text-[10px] text-muted-foreground line-clamp-1">
                            • {exp.dailyActions[0]}
                          </p>
                        </div>
                      )}

                      <p className="text-[10px] text-emerald-600 font-medium mt-2 line-clamp-2">
                        🎯 {exp.expectedOutcome}
                      </p>

                      <div className="mt-auto pt-3 border-t border-border/50">
                        <Button
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onStartExperiment(exp);
                          }}
                          disabled={isDisabled}
                          className={cn(
                            "w-full h-8 text-xs",
                            isCompleted
                              ? "bg-muted text-muted-foreground"
                              : "bg-emerald-500 hover:bg-emerald-600"
                          )}
                        >
                          {isStarting ? (
                            <>
                              <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                              {t('profile.starting')}
                            </>
                          ) : isCompleted ? (
                            <>
                              <Check className="w-3 h-3 mr-1" />
                              {t('profile.completed')}
                            </>
                          ) : activeExperiment ? (
                            <>
                              <Lock className="w-3 h-3 mr-1" />
                              {t('profile.oneAtATime')}
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3 mr-1" />
                              {t('profile.startExperiment')}
                            </>
                          )}
                        </Button>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          ) : !activeExperiment && isLoading && experiments.length === 0 ? (
            <div className="flex items-center justify-center py-8 gap-2 text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="text-xs">{t('profile.loadingExperiments')}</span>
            </div>
          ) : !activeExperiment && (
            <div className="text-center py-8">
              <div className="w-16 h-16 mx-auto mb-3 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-teal-500/20 flex items-center justify-center">
                <Beaker className="w-8 h-8 text-emerald-500/50" />
              </div>
              <p className="text-sm text-muted-foreground mb-1">{t('profile.noExperiments')}</p>
              <p className="text-xs text-muted-foreground">
                {t('profile.tapGenerateAbove')}
              </p>
            </div>
          )}

          <p className="text-[10px] text-muted-foreground mt-3 text-center">
            {t('profile.tapForDetailsOneActive')}
          </p>
        </CardContent>
      </Card>

      {/* Experiment Detail Dialog */}
      <Dialog open={showDetail} onOpenChange={setShowDetail}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selectedExperiment && (
                <div className={cn(
                  "w-8 h-8 rounded-lg flex items-center justify-center",
                  getCategoryColor(selectedExperiment.category)
                )}>
                  {selectedExperiment.status === 'completed' 
                    ? <Check className="w-4 h-4" /> 
                    : getCategoryIcon(selectedExperiment.category)}
                </div>
              )}
              {selectedExperiment?.title}
            </DialogTitle>
            <DialogDescription>
              {selectedExperiment?.duration} {t('profile.dayExperiment')} • {selectedExperiment && getCategoryLabel(selectedExperiment.category)}
              {selectedExperiment?.status === 'completed' && ` • ${t('profile.completed')}`}
            </DialogDescription>
          </DialogHeader>
          
          {selectedExperiment && (
            <div className="space-y-4">
              <div>
                <p className="text-sm">{selectedExperiment.description}</p>
              </div>

              {/* Expected Outcome */}
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                <p className="text-xs font-medium text-emerald-600 mb-1">{t('profile.expectedOutcome')}</p>
                <p className="text-sm">{selectedExperiment.expectedOutcome}</p>
              </div>

              {/* Daily Actions */}
              {selectedExperiment.dailyActions && selectedExperiment.dailyActions.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-2">{t('profile.dailyActions')}</p>
                  <ul className="space-y-2">
                    {selectedExperiment.dailyActions.map((action: any, idx: any) => (
                      <li key={idx} className="flex items-start gap-2 text-sm">
                        <div className="w-5 h-5 rounded-full bg-emerald-500/20 flex items-center justify-center shrink-0 mt-0.5">
                          <span className="text-[10px] font-medium text-emerald-600">{idx + 1}</span>
                        </div>
                        <span>{action}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Why It Works */}
              {selectedExperiment.whyItWorks && (
                <div className="p-3 rounded-lg bg-muted/50">
                  <p className="text-xs font-medium text-muted-foreground mb-1">{t('profile.whyItWorks')}</p>
                  <p className="text-xs text-muted-foreground">{selectedExperiment.whyItWorks}</p>
                </div>
              )}

              {/* Tips */}
              {selectedExperiment.tipsForSuccess && selectedExperiment.tipsForSuccess.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-2">{t('profile.tipsForSuccess')}</p>
                  <ul className="text-xs text-muted-foreground space-y-1">
                    {selectedExperiment.tipsForSuccess.map((tip: any, idx: any) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="text-emerald-500">💡</span>
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Action Button — only show for non-completed experiments */}
              {selectedExperiment.status !== 'completed' && (
                <Button
                  className="w-full bg-emerald-500 hover:bg-emerald-600"
                  onClick={() => {
                    onStartExperiment(selectedExperiment);
                    setShowDetail(false);
                  }}
                  disabled={!!activeExperiment || startingExperimentId === selectedExperiment.id}
                >
                  {startingExperimentId === selectedExperiment.id ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      {t('profile.starting')}
                    </>
                  ) : activeExperiment ? (
                    <>
                      <Lock className="w-4 h-4 mr-2" />
                      {t('profile.completeCurrentFirst')}
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 mr-2" />
                      {t('profile.startThisExperiment')}
                    </>
                  )}
                </Button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
const MemoizedMicroExperimentsCarousel = React.memo(MicroExperimentsCarousel);

// Identity Snapshot
function IdentitySnapshot({
  snapshot,
  t,
}: {
  snapshot: NonNullable<ProfileData["snapshot"]>;
  t: (key: string) => string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2 pt-4 px-4">
        <CardTitle className="text-base flex items-center gap-2">
          <User className="w-4 h-4 text-emerald-500" />
          {t('profile.identitySnapshot')}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 rounded-xl bg-linear-to-br from-yellow-500/10 to-amber-500/10 border border-yellow-500/20">
            <div className="flex items-center gap-2 mb-1">
              <Crown className="w-4 h-4 text-yellow-500" />
              <span className="text-xs text-muted-foreground">{t('profile.level')}</span>
            </div>
            <p className="text-2xl font-bold">{snapshot.level}</p>
          </div>

          <div className="p-3 rounded-xl bg-linear-to-br from-purple-500/10 to-violet-500/10 border border-purple-500/20">
            <div className="flex items-center gap-2 mb-1">
              <Star className="w-4 h-4 text-purple-500" />
              <span className="text-xs text-muted-foreground">{t('profile.totalXP')}</span>
            </div>
            <p className="text-2xl font-bold">{snapshot.xp.toLocaleString()}</p>
          </div>

          <div className="p-3 rounded-xl bg-linear-to-br from-orange-500/10 to-amber-500/10 border border-orange-500/20">
            <div className="flex items-center gap-2 mb-1">
              <Flame className="w-4 h-4 text-orange-500" />
              <span className="text-xs text-muted-foreground">{t('home.streak.label')}</span>
            </div>
            <p className="text-2xl font-bold">{snapshot.streak} {t('home.streak.days')}</p>
          </div>

          <div className="p-3 rounded-xl bg-linear-to-br from-emerald-500/10 to-teal-500/10 border border-emerald-500/20">
            <div className="flex items-center gap-2 mb-1">
              <Activity className="w-4 h-4 text-emerald-500" />
              <span className="text-xs text-muted-foreground">{t('profile.nutritionScore')}</span>
            </div>
            <p className="text-2xl font-bold">{snapshot.nutritionScore}%</p>
          </div>
        </div>

        <div className="mt-3 p-3 rounded-xl bg-muted/50">
          <div className="grid grid-cols-4 gap-2 text-center">
            <div>
              <p className="text-lg font-bold">{snapshot.totalPhotos}</p>
              <p className="text-[10px] text-muted-foreground">{t('profile.photos')}</p>
            </div>
            <div>
              <p className="text-lg font-bold">{snapshot.totalMeals}</p>
              <p className="text-[10px] text-muted-foreground">{t('profile.meals')}</p>
            </div>
            <div>
              <p className="text-lg font-bold">{snapshot.totalWorkouts}</p>
              <p className="text-[10px] text-muted-foreground">{t('profile.workouts')}</p>
            </div>
            <div>
              <p className="text-lg font-bold">{snapshot.daysTracked}</p>
              <p className="text-[10px] text-muted-foreground">{t('profile.days')}</p>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
const MemoizedIdentitySnapshot = React.memo(IdentitySnapshot);

// Photo Detail Sheet - Shows AI insights when clicking a progress photo
function PhotoDetailSheet({
  open,
  onClose,
  photo,
  onDelete,
  heightCm,
}: {
  open: boolean;
  onClose: () => void;
  photo: NonNullable<ProfileData["progressPhotos"]>[0] | null;
  onDelete?: (photoId: string) => void;
  heightCm?: number | null;
}) {
  const { t } = useLocale();
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  if (!photo) return null;

  const avgBodyFat = photo.bodyFat ? ((photo.bodyFat.min + photo.bodyFat.max) / 2).toFixed(1) : null;

  const handleDelete = async () => {
    if (!onDelete || !photo) {
      return;
    }
    setIsDeleting(true);
    try {
      await onDelete(photo.id);
      setShowDeleteConfirm(false);
      onClose();
    } catch (error) {
      const message = error instanceof Error ? error.message : t('profile.couldNotDeletePhoto');
      // Keep the sheet open so the user sees the error toast and can retry
      toast.error(t('profile.deleteFailed'), { description: message });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onClose}>
      <SheetContent side="bottom" className="rounded-t-3xl px-0 max-h-[90vh] overflow-y-auto">
        <div className="h-1 w-12 bg-muted rounded-full mx-auto mt-2 mb-4" />
        <SheetHeader className="px-6 pb-4">
          <SheetTitle className="flex items-center gap-2">
            <Camera className="w-5 h-5 text-emerald-500" />
            {t('profile.progressPhoto')}
          </SheetTitle>
          <SheetDescription>
            {format(new Date(photo.date), "MMMM d, yyyy")} {t('profile.at')} {format(new Date(photo.date), "h:mm a")}
          </SheetDescription>
        </SheetHeader>
        
        <div className="px-6 space-y-4">
          {/* Photo Preview */}
          <div className="aspect-3/4 max-h-[40vh] rounded-2xl overflow-hidden bg-linear-to-br from-emerald-500/20 to-teal-500/20 flex items-center justify-center relative mx-auto w-full shadow-lg ring-1 ring-black/5">
            {photo.imageUrl && !photo.imageUrl.startsWith('test://') ? (
              <img src={photo.imageUrl} alt="Progress photo" className="w-full h-full object-cover" />
            ) : (
              <div className="flex flex-col items-center justify-center">
                <User className="w-16 h-16 text-emerald-500/40" />
                <p className="text-xs text-muted-foreground mt-2">{t('profile.photoStoredSecurely')}</p>
              </div>
            )}
            {/* Body fat overlay for test URLs */}
            {photo.bodyFat && photo.imageUrl?.startsWith('test://') && (
              <div className="absolute top-4 left-4 right-4">
                <div className="bg-black/50 backdrop-blur-sm rounded-xl p-3">
                  <div className="flex items-center gap-2">
                    <Brain className="w-4 h-4 text-purple-400" />
                    <span className="text-sm text-white font-medium">
                      {t('profile.bf')}: {photo.bodyFat.min.toFixed(0)}-{photo.bodyFat.max.toFixed(0)}%
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Date & Weight Section */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-4 rounded-xl bg-muted/50">
              <div className="flex items-center gap-2 mb-1">
                <Calendar className="w-4 h-4 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">{t('profile.date')}</span>
              </div>
              <p className="font-semibold">{format(new Date(photo.date), "MMM d, yyyy")}</p>
            </div>
            <div className="p-4 rounded-xl bg-muted/50">
              <div className="flex items-center gap-2 mb-1">
                <Scale className="w-4 h-4 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">{t('profile.bodyWeight')}</span>
              </div>
              <p className="font-semibold">{photo.weight ? `${photo.weight} ${t('profile.kg')}` : `${t('profile.notAvailable')} ${t('profile.kg')}`}</p>
            </div>
          </div>

          {/* BMI Indicator */}
          {photo.weight && heightCm && heightCm >= 100 && (() => {
            const bmi = photo.weight! / ((heightCm / 100) ** 2);
            const bmiRounded = Math.round(bmi * 10) / 10;
            let category: string, colorClass: string, bgClass: string, dotClass: string;
            if (bmi < 16) {
              category = t('profile.bmi.severelyUnderweight');
              colorClass = 'text-blue-600 dark:text-blue-400';
              bgClass = 'bg-blue-500/10 border-blue-500/20';
              dotClass = 'bg-blue-500';
            } else if (bmi < 18.5) {
              category = t('profile.bmi.underweight');
              colorClass = 'text-sky-600 dark:text-sky-400';
              bgClass = 'bg-sky-500/10 border-sky-500/20';
              dotClass = 'bg-sky-500';
            } else if (bmi < 25) {
              category = t('profile.bmi.normalWeight');
              colorClass = 'text-emerald-600 dark:text-emerald-400';
              bgClass = 'bg-emerald-500/10 border-emerald-500/20';
              dotClass = 'bg-emerald-500';
            } else if (bmi < 30) {
              category = t('profile.bmi.overweight');
              colorClass = 'text-amber-600 dark:text-amber-400';
              bgClass = 'bg-amber-500/10 border-amber-500/20';
              dotClass = 'bg-amber-500';
            } else if (bmi < 35) {
              category = t('profile.bmi.obese1');
              colorClass = 'text-orange-600 dark:text-orange-400';
              bgClass = 'bg-orange-500/10 border-orange-500/20';
              dotClass = 'bg-orange-500';
            } else if (bmi < 40) {
              category = t('profile.bmi.obese2');
              colorClass = 'text-red-500 dark:text-red-400';
              bgClass = 'bg-red-500/10 border-red-500/20';
              dotClass = 'bg-red-500';
            } else {
              category = t('profile.bmi.obese3');
              colorClass = 'text-red-700 dark:text-red-500';
              bgClass = 'bg-red-600/10 border-red-500/30';
              dotClass = 'bg-red-600';
            }
            const barPos = Math.min(100, Math.max(0, ((bmi - 10) / 40) * 100));
            return (
              <div className={cn("p-4 rounded-xl border", bgClass)}>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div className={cn("w-2 h-2 rounded-full", dotClass)} />
                    <span className={cn("text-sm font-bold", colorClass)}>{t('profile.bmi')} {bmiRounded}</span>
                  </div>
                  <span className={cn("text-xs font-medium", colorClass)}>{category}</span>
                </div>
                <div className="relative h-2 rounded-full overflow-hidden bg-white/30 dark:bg-black/20">
                  <div className="absolute inset-0 flex">
                    <div className="flex-1 bg-blue-400" />
                    <div className="flex-1 bg-sky-400" />
                    <div className="flex-[2] bg-emerald-400" />
                    <div className="flex-1 bg-amber-400" />
                    <div className="flex-1 bg-orange-400" />
                    <div className="flex-1 bg-red-500" />
                    <div className="flex-1 bg-red-700" />
                  </div>
                  <div
                    className="absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 border-white dark:border-gray-900 shadow-sm"
                    style={{ left: `calc(${barPos}% - 8px)` }}
                  />
                </div>
                <div className="flex justify-between mt-1">
                  <span className="text-[11px] text-muted-foreground/50">10</span>
                  <span className="text-[11px] text-muted-foreground/50">25</span>
                  <span className="text-[11px] text-muted-foreground/50">40</span>
                  <span className="text-[11px] text-muted-foreground/50">50</span>
                </div>
              </div>
            );
          })()}

          {/* AI Body Composition Insights */}
          {photo.bodyFat && (
            <div className="p-4 rounded-xl bg-linear-to-br from-violet-500/10 to-purple-500/10 border border-purple-500/20">
              <div className="flex items-center gap-2 mb-3">
                <Brain className="w-5 h-5 text-purple-500" />
                <p className="font-semibold text-purple-700">{t('profile.aiBodyComposition')}</p>
                <Badge className="bg-purple-500/20 text-purple-600 text-[10px]">{t('profile.ai')}</Badge>
              </div>

              <div className="grid grid-cols-3 gap-3 mb-3">
                <div>
                  <p className="text-xs text-muted-foreground mb-1">{t('profile.bodyFat')}</p>
                  <p className="text-xl font-bold text-purple-600">
                    {avgBodyFat}%
                  </p>
                  <ConfidenceBadge confidence={photo.bodyFat.confidence} size="xs" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">{t('profile.range')}</p>
                  <p className="text-lg font-bold">
                    {photo.bodyFat.min}–{photo.bodyFat.max}%
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">{t('profile.muscleMass')}</p>
                  <p className="text-lg font-bold text-emerald-600">
                    {photo.muscleMass ? `${photo.muscleMass.toFixed(1)}` : '—'} {t('profile.kg')}
                  </p>
                </div>
              </div>

              {/* Body Fat Visual */}
              <div className="relative h-2.5 bg-muted rounded-full overflow-hidden">
                <div
                  className="absolute h-full bg-linear-to-r from-purple-500 to-violet-500 rounded-full transition-all"
                  style={{ width: `${Math.min(100, (avgBodyFat ? parseFloat(avgBodyFat) : 0) * 2)}%` }}
                />
              </div>
            </div>
          )}

          {/* Muscle Mass — only show if no bodyFat (already shown in AI section above) */}
          {photo.muscleMass && !photo.bodyFat && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
              <div className="flex items-center gap-2 mb-2">
                <Dumbbell className="w-5 h-5 text-emerald-500" />
                <p className="font-semibold text-emerald-700">{t('profile.estimatedLeanMass')}</p>
              </div>
              <p className="text-2xl font-bold">{photo.muscleMass.toFixed(1)} {t('profile.kg')}</p>
              <p className="text-xs text-muted-foreground mt-1">{t('profile.leanMassDescription')}</p>
            </div>
          )}

          {/* Change Zones - Where AI detected changes */}
          {photo.changeZones && photo.changeZones.length > 0 && (
            <div className="p-4 rounded-xl bg-muted/50">
              <div className="flex items-center gap-2 mb-3">
                <Activity className="w-4 h-4 text-muted-foreground" />
                <p className="text-sm font-medium">{t('profile.detectedChanges')}</p>
              </div>
              <div className="space-y-2">
                {photo.changeZones.map((zone: any, index: any) => (
                  <div key={index} className="flex items-center justify-between p-2 rounded-lg bg-background">
                    <span className="text-sm capitalize">{zone.area.replace("_", " ")}</span>
                    <div className="flex items-center gap-2">
                      <span className={cn(
                        "text-xs font-medium",
                        zone.direction === "improved" && "text-emerald-500",
                        zone.direction === "regressed" && "text-rose-500",
                        zone.direction === "stable" && "text-muted-foreground"
                      )}>
                        {zone.direction}
                      </span>
                      <ConfidenceBadge confidence={zone.confidence} size="xs" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Notes */}
          {photo.notes && (
            <div className="p-4 rounded-xl bg-muted/50">
              <p className="text-xs text-muted-foreground mb-1">{t('profile.notes')}</p>
              <p className="text-sm">{photo.notes}</p>
            </div>
          )}

          {/* Provenance */}
          <div className="p-3 rounded-lg bg-muted/30">
            <ProvenanceTag
              source="model"
              timestamp={photo.date}
              modelName={t('profile.visionLanguageModel')}
              rationale={t('profile.bodyCompositionFromPhoto')}
            />
          </div>

          {/* Disclaimer */}
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-700/80">
                {t('profile.aiEstimatesDisclaimer')}
              </p>
            </div>
          </div>

          {photo.isHighlight && (
            <div className="flex items-center justify-center gap-2 text-yellow-600">
              <Star className="w-4 h-4 fill-yellow-400" />
              <span className="text-sm font-medium">{t('profile.highlightedPhoto')}</span>
            </div>
          )}

          {/* Delete Photo Button */}
          {onDelete && (
            <>
              <Button
                variant="destructive"
                onClick={() => {
                  setShowDeleteConfirm(true);
                }}
                disabled={isDeleting}
                className="w-full"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                {t('profile.deletePhoto')}
              </Button>
              <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle className="flex items-center gap-2">
                      <AlertTriangle className="w-5 h-5 text-red-500" />
                      {t('profile.deleteThisPhoto')}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      {t('profile.deletePhotoDesc')}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={isDeleting}>{t('common.cancel')}</AlertDialogCancel>
                    {/* Using Button instead of AlertDialogAction to prevent Radix auto-closing
                        the dialog before the async delete completes. We control close manually. */}
                    <Button
                      onClick={(e) => { e.stopPropagation(); handleDelete(); }}
                      disabled={isDeleting}
                      className="bg-red-600 hover:bg-red-700 focus:ring-red-500"
                    >
                      {isDeleting ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          {t('profile.deleting')}
                        </>
                      ) : (
                        t('profile.deletePermanently')
                      )}
                    </Button>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>
          )}
        </div>
        <div className="h-[env(safe-area-inset-bottom,0px)]" />
      </SheetContent>
    </Sheet>
  );
}
const MemoizedPhotoDetailSheet = React.memo(PhotoDetailSheet);

// Full-screen photo gallery for browsing all progress photos
function PhotoGallerySheet({
  open,
  onClose,
  photos,
  onPhotoTap,
}: {
  open: boolean;
  onClose: () => void;
  photos: NonNullable<ProfileData["progressPhotos"]>;
  onPhotoTap: (photo: NonNullable<ProfileData["progressPhotos"]>[0]) => void;
}) {
  const { t } = useLocale();
  const [loadedImages, setLoadedImages] = useState<Set<string>>(new Set());
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);

  const hasRealImage = (photo: NonNullable<ProfileData["progressPhotos"]>[0]) =>
    !!photo.imageUrl && !photo.imageUrl.startsWith('test://');

  // Don't render empty sheet content, but keep Sheet mounted to prevent flicker
  const displayPhotos = photos && photos.length > 0 ? photos : [];

  return (
    <Sheet open={open && displayPhotos.length > 0} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent side="bottom" className="rounded-t-3xl px-0 max-h-[92vh] flex flex-col">
        <div className="h-1 w-12 bg-muted rounded-full mx-auto mt-2 mb-3" />
        <SheetHeader className="px-6 pb-3 shrink-0">
          <SheetTitle className="flex items-center gap-2">
            <Camera className="w-5 h-5 text-emerald-500" />
            {t('profile.allPhotos')}
            <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] px-1.5 py-0">
              {photos.length}
            </Badge>
          </SheetTitle>
          <SheetDescription>{t('profile.tapToViewDetails')}</SheetDescription>
        </SheetHeader>

        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 pb-6">
          <div className="grid grid-cols-3 gap-2">
            {displayPhotos.map((photo, index) => {
              const isLoaded = loadedImages.has(photo.id);
              const isFailed = failedImages.has(photo.id);
              const showRealImage = hasRealImage(photo);

              return (
                <motion.button
                  key={photo.id}
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: Math.min(index * 0.03, 0.6), duration: 0.2 }}
                  onClick={(e) => { (e.currentTarget as HTMLElement).blur(); onPhotoTap(photo); }}
                  className="aspect-square rounded-xl overflow-hidden relative touch-manipulation bg-muted/50"
                >
                  {/* Loading skeleton */}
                  {showRealImage && !isLoaded && !isFailed && (
                    <div className="absolute inset-0 bg-muted animate-pulse flex items-center justify-center">
                      <Loader2 className="w-4 h-4 text-muted-foreground/30 animate-spin" />
                    </div>
                  )}

                  {/* Image */}
                  {showRealImage && !isFailed && (
                    <img
                      src={photo.imageUrl}
                      alt="Progress photo"
                      className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300"
                      style={{ opacity: isLoaded ? 1 : 0 }}
                      onLoad={() =>
                        setLoadedImages((prev) => new Set(prev).add(photo.id))
                      }
                      onError={() => {
                        setLoadedImages((prev) => {
                          const next = new Set(prev);
                          next.delete(photo.id);
                          return next;
                        });
                        setFailedImages((prev) => new Set(prev).add(photo.id));
                      }}
                    />
                  )}

                  {/* Placeholder */}
                  {(!showRealImage || isFailed) && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-linear-to-br from-muted to-muted/50">
                      {isFailed ? (
                        <ImageOff className="w-6 h-6 text-muted-foreground/40" />
                      ) : (
                        <User className="w-7 h-7 text-emerald-500/30" />
                      )}
                    </div>
                  )}

                  {/* Body fat overlay */}
                  {photo.bodyFat && isLoaded && (
                    <div className="absolute top-1 left-1 right-1">
                      <div className="bg-black/50 backdrop-blur-sm rounded-md px-1.5 py-0.5 flex items-center gap-1">
                        <Activity className="w-2.5 h-2.5 text-emerald-400" />
                        <span className="text-[11px] text-white font-medium leading-none">
                          {photo.bodyFat.min.toFixed(0)}-{photo.bodyFat.max.toFixed(0)}%
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Date label */}
                  {isLoaded && (
                    <div className="absolute bottom-0 left-0 right-0 p-1.5 bg-linear-to-t from-black/60 to-transparent pointer-events-none">
                      <p className="text-[11px] text-white font-medium leading-none">
                        {format(new Date(photo.date), "MMM d")}
                      </p>
                    </div>
                  )}

                  {/* Weight badge */}
                  {photo.weight && isLoaded && (
                    <div className="absolute top-1 right-1">
                      <div className="bg-black/50 backdrop-blur-sm rounded-md px-1 py-0.5">
                        <span className="text-[11px] text-white font-medium leading-none">
                          {photo.weight}{t('profile.kg')}
                        </span>
                      </div>
                    </div>
                  )}
                </motion.button>
              );
            })}
          </div>
        </div>

        <div className="h-[env(safe-area-inset-bottom,0px)] shrink-0" />
      </SheetContent>
    </Sheet>
  );
}
const MemoizedPhotoGallerySheet = React.memo(PhotoGallerySheet);

// Extended profile data for editing (includes UserProfile fields)
interface EditableProfileData {
  // User fields
  name: string | null;
  email: string;
  // UserProfile fields
  heightCm: number | null;
  biologicalSex: string | null;
  birthDate: Date | null;
  activityLevel: string;
  fitnessLevel: string;
  primaryGoal: string | null;
  targetWeightKg: number | null;
  // Current weight (stored as measurement)
  currentWeight: number | null;
  weightUnit: string;
  customCalorieTarget: number | null;
  customProteinTarget: number | null;
  customCarbsTarget: number | null;
  customFatTarget: number | null;
}

// Edit Profile Form
function EditProfileForm({
  profile,
  userProfile,
  stats,
  settings,
  onSave,
  onCancel,
  onAvatarChange,
}: {
  profile: NonNullable<ProfileData["profile"]>;
  userProfile?: EditableProfileData;
  stats?: ProfileData["stats"];
  settings?: ProfileData["settings"];
  onSave: (updates: EditableProfileData) => Promise<void>;
  onCancel: () => void;
  onAvatarChange?: () => void;
}) {
  const { t } = useLocale();
  const [name, setName] = useState(profile.name ?? '');
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl ?? null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(profile.avatarUrl ?? null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [currentWeight, setCurrentWeight] = useState(stats?.currentWeight?.toString() ?? '');
  const [weightUnit, setWeightUnit] = useState(stats?.weightUnit === 'lb' ? 'lbs' : stats?.weightUnit ?? 'kg');
  const [heightCm, setHeightCm] = useState(userProfile?.heightCm?.toString() ?? '');
  const [biologicalSex, setBiologicalSex] = useState(userProfile?.biologicalSex ?? '');
  const [birthDate, setBirthDate] = useState(
    profileDate(userProfile?.birthDate)
  );
  const [activityLevel, setActivityLevel] = useState(userProfile?.activityLevel ?? 'moderate');
  const [primaryGoal, setPrimaryGoal] = useState(userProfile?.primaryGoal ?? 'maintenance');
  const [targetWeightKg, setTargetWeightKg] = useState(userProfile?.targetWeightKg?.toString() ?? '');
  const [customCalorieTarget, setCustomCalorieTarget] = useState(
    String(settings?.customCalorieTarget ?? userProfile?.customCalorieTarget ?? '')
  );
  const [customProteinTarget, setCustomProteinTarget] = useState(
    settings?.customProteinTarget ? String(settings.customProteinTarget) : ''
  );
  const [customCarbsTarget, setCustomCarbsTarget] = useState(
    settings?.customCarbsTarget ? String(settings.customCarbsTarget) : ''
  );
  const [customFatTarget, setCustomFatTarget] = useState(
    settings?.customFatTarget ? String(settings.customFatTarget) : ''
  );
  const [macrosExpanded, setMacrosExpanded] = useState(
    !!(settings?.customProteinTarget || settings?.customCarbsTarget || settings?.customFatTarget)
  );
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const currentWeightNumber = currentWeight ? Number(currentWeight) : NaN;
  const isCurrentWeightInvalid = !Number.isFinite(currentWeightNumber) || toKg(currentWeightNumber, weightUnit) < 20 || toKg(currentWeightNumber, weightUnit) > 500;

  const goalTargetValidation = useMemo(() => {
    const current = toKg(currentWeightNumber, weightUnit);
    const target = targetWeightKg ? parseFloat(targetWeightKg) : null;

    if (!current || !target || !Number.isFinite(current) || !Number.isFinite(target)) {
      return { invalid: false, message: null as string | null };
    }

    if (target < 30 || target > 300) {
      return {
        invalid: true,
        message: t('profile.validation.targetWeightRange'),
      };
    }

    if (primaryGoal === 'fat_loss' && target >= current) {
      return {
        invalid: true,
        message: `${t('profile.validation.fatLossTargetAbove')} (${current.toFixed(1)}kg).`
      };
    }

    if (primaryGoal === 'muscle_gain' && target <= current) {
      return {
        invalid: true,
        message: `${t('profile.validation.muscleGainTargetBelow')} (${current.toFixed(1)}kg).`
      };
    }

    if (primaryGoal === 'maintenance' && Math.abs(target - current) > 2) {
      return {
        invalid: true,
        message: t('profile.validation.maintenanceClose'),
      };
    }

    if (primaryGoal === 'recomposition' && Math.abs(target - current) > 5) {
      return {
        invalid: true,
        message: t('profile.validation.recompositionClose'),
      };
    }

    return { invalid: false, message: null as string | null };
  }, [currentWeightNumber, weightUnit, targetWeightKg, primaryGoal, t]);

  // Handle avatar file selection
  const handleAvatarSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      toast.error(t('profile.selectImageFile'));
      return;
    }

    // Validate file size (max 2MB)
    if (file.size > 2 * 1024 * 1024) {
      toast.error(t('profile.imageLessThan2MB'));
      return;
    }

    // Show preview immediately
    const reader = new FileReader();
    reader.onload = async (e) => {
      const base64 = e.target?.result as string;
      setAvatarPreview(base64);

      // Upload to server
      setIsUploadingAvatar(true);
      try {
        const response = await apiFetch('/api/user/avatar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: base64 }),
        });

        if (response.ok) {
          const result = await response.json();
          setAvatarUrl(result.user.avatarUrl);
          toast.success(t('profile.avatarUpdated'));
          // Notify parent to refresh user data in AppContext
          onAvatarChange?.();
        } else {
          let errorMessage = t('profile.avatarUploadFailed');
          try {
            const errorData = await response.json();
            errorMessage = errorData.error || errorMessage;
          } catch (e) {
            // Check if text response exists
            const textError = await response.text().catch(() => '');
            if (textError) errorMessage = textError;
          }
          toast.error(errorMessage);
          setAvatarPreview(avatarUrl); // Revert to previous
        }
      } catch (error) {
        toast.error(t('profile.avatarUploadFailed'));
        setAvatarPreview(avatarUrl); // Revert to previous
      } finally {
        setIsUploadingAvatar(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const saving = useRef(false);
  const handleSave = async () => {
    if (saving.current || isUploadingAvatar) return;
    if (isCurrentWeightInvalid) {
      toast.error(t('profile.currentWeightRequiredToast'), {
        description: t('profile.currentWeightRequiredDesc'),
      });
      return;
    }

    if (goalTargetValidation.invalid) {
      toast.error(t('profile.goalWeightMismatch'), {
        description: goalTargetValidation.message || t('profile.adjustGoalOrWeight'),
      });
      return;
    }

    saving.current = true;
    setIsSaving(true);
    try {
      await onSave({
        name,
        email: profile.email,
        heightCm: heightCm ? parseFloat(heightCm) : null,
        biologicalSex: biologicalSex || null,
        birthDate: birthDate ? new Date(birthDate) : null,
        activityLevel,
        fitnessLevel: userProfile?.fitnessLevel ?? 'beginner',
        primaryGoal,
        targetWeightKg: targetWeightKg ? parseFloat(targetWeightKg) : null,
        currentWeight: stats?.currentWeight != null && Math.abs(toKg(currentWeightNumber, weightUnit) - toKg(stats.currentWeight, stats.weightUnit)) < 0.006 ? null : currentWeightNumber,
        weightUnit,
        customCalorieTarget: customCalorieTarget ? parseFloat(customCalorieTarget) : null,
        customProteinTarget: customProteinTarget ? parseFloat(customProteinTarget) : null,
        customCarbsTarget: customCarbsTarget ? parseFloat(customCarbsTarget) : null,
        customFatTarget: customFatTarget ? parseFloat(customFatTarget) : null,
      });
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  };

  return (
    <div className="px-6 space-y-4 pb-6">
      {/* Avatar */}
      <div className="flex justify-center">
        <div className="relative">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleAvatarSelect}
            accept="image/jpeg,image/png,image/gif,image/webp"
            className="hidden"
            aria-label="Upload avatar"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploadingAvatar}
            className="relative group"
            aria-label="Change avatar"
          >
            {avatarPreview ? (
              <img
                src={avatarPreview}
                alt={name || 'User'}
                className="w-24 h-24 rounded-full object-cover ring-2 ring-emerald-500 ring-offset-2 ring-offset-background"
              />
            ) : (
              <div className="w-24 h-24 rounded-full bg-linear-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white text-3xl font-bold ring-2 ring-emerald-500 ring-offset-2 ring-offset-background">
                {name.charAt(0).toUpperCase() || 'U'}
              </div>
            )}
            {/* Upload overlay */}
            <div className="absolute inset-0 rounded-full bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              {isUploadingAvatar ? (
                <Loader2 className="w-6 h-6 text-white animate-spin" />
              ) : (
                <Camera className="w-6 h-6 text-white" />
              )}
            </div>
          </button>
          <p className="text-xs text-muted-foreground text-center mt-2">{t('profile.tapToChangePhoto')}</p>
        </div>
      </div>

      {/* Name */}
      <div className="space-y-2">
        <Label htmlFor="name">{t('profile.displayName')}</Label>
        <Input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('profile.yourName')}
          className="h-12"
        />
      </div>

      {/* Email (read-only) */}
      <div className="space-y-2">
        <Label htmlFor="email">{t('profile.emailLabel')}</Label>
        <Input
          id="email"
          value={profile.email}
          disabled
          className="h-12 bg-muted"
        />
        <p className="text-xs text-muted-foreground">{t('profile.emailCannotBeChanged')}</p>
      </div>

      {/* Current Weight */}
      <div className="space-y-2">
        <Label htmlFor="currentWeight">{t('profile.currentWeightLabel')}</Label>
        <div className="flex gap-2">
          <Input
            id="currentWeight"
            type="number"
            step="0.1"
            min="1"
            value={currentWeight}
            onChange={(e) => setCurrentWeight(e.target.value)}
            placeholder={t('profile.weightPlaceholder')}
            required
            className={cn("h-12 flex-1", isCurrentWeightInvalid && "border-red-500")}
          />
          <Select value={weightUnit} onValueChange={unit => {
            if (Number.isFinite(currentWeightNumber)) {
              setCurrentWeight(displayWeight(toKg(currentWeightNumber, weightUnit), unit));
            }
            setWeightUnit(unit);
          }}>
            <SelectTrigger className="h-12 w-20">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="kg">kg</SelectItem>
              <SelectItem value="lbs">lbs</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {isCurrentWeightInvalid && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            {t('profile.currentWeightRequired')}
          </p>
        )}
      </div>

      {/* Height */}
      <div className="space-y-2">
        <Label htmlFor="height">{t('profile.heightCm')}</Label>
        <Input
          id="height"
          type="number"
          value={heightCm}
          onChange={(e) => setHeightCm(e.target.value)}
          placeholder={t('profile.heightPlaceholder')}
          className="h-12"
        />
      </div>

      {/* Biological Sex */}
      <div className="space-y-2">
        <Label htmlFor="biologicalSex">{t('profile.biologicalSex')}</Label>
        <Select value={biologicalSex} onValueChange={setBiologicalSex}>
          <SelectTrigger className="h-12">
            <SelectValue placeholder={t('profile.selectPlaceholder')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="male">{t('profile.male')}</SelectItem>
            <SelectItem value="female">{t('profile.female')}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Birth Date */}
      <div className="space-y-2">
        <Label htmlFor="birthDate">{t('profile.birthDate')}</Label>
        <Input
          id="birthDate"
          type="date"
          value={birthDate}
          onChange={(e) => setBirthDate(e.target.value)}
          className="h-12"
        />
      </div>

      {/* Activity Level */}
      <div className="space-y-2">
        <Label htmlFor="activityLevel">{t('profile.activityLevel')}</Label>
        <Select value={activityLevel} onValueChange={setActivityLevel}>
          <SelectTrigger className="h-12">
            <SelectValue placeholder={t('profile.selectPlaceholder')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="sedentary">{t('profile.activity.sedentaryDesc')}</SelectItem>
            <SelectItem value="light">{t('profile.activity.lightDesc')}</SelectItem>
            <SelectItem value="moderate">{t('profile.activity.moderateDesc')}</SelectItem>
            <SelectItem value="active">{t('profile.activity.activeDesc')}</SelectItem>
            <SelectItem value="very_active">{t('profile.activity.veryActiveDesc')}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Primary Goal */}
      <div className="space-y-2">
        <Label htmlFor="primaryGoal">{t('profile.primaryGoalLabel')}</Label>
        <Select value={primaryGoal} onValueChange={setPrimaryGoal}>
          <SelectTrigger className="h-12">
            <SelectValue placeholder={t('profile.selectPlaceholder')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="fat_loss">{t('profile.goal.fat_loss')}</SelectItem>
            <SelectItem value="muscle_gain">{t('profile.goal.muscle_gain')}</SelectItem>
            <SelectItem value="recomposition">{t('profile.goal.recomposition')}</SelectItem>
            <SelectItem value="maintenance">{t('profile.goal.maintenance')}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Target Weight */}
      <div className="space-y-2">
        <Label htmlFor="targetWeight">{t('profile.targetWeightKg')}</Label>
        <Input
          id="targetWeight"
          type="number"
          step="0.1"
          value={targetWeightKg}
          onChange={(e) => setTargetWeightKg(e.target.value)}
          placeholder={t('profile.weightPlaceholder')}
          className={cn("h-12", goalTargetValidation.invalid && "border-red-500")}
        />
        {goalTargetValidation.message && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            {goalTargetValidation.message}
          </p>
        )}
      </div>

      {/* ═══ CUSTOM CALORIES & MACROS ═══ */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label htmlFor="customCalories" className="text-sm font-semibold">
            {t('profile.dailyCalories')}
          </Label>
          <Badge variant="outline" className="text-[10px] font-normal px-2 py-0">
            {customCalorieTarget ? t('profile.custom') : t('profile.autoCalc')}
          </Badge>
        </div>
        <Input
          id="customCalories"
          type="number"
          value={customCalorieTarget}
          onChange={(e) => setCustomCalorieTarget(e.target.value)}
          placeholder={t('profile.leaveEmptyAutoCalc')}
          className="h-12"
        />
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          {t('profile.aiCalcDescription')}
        </p>
      </div>

      {/* ═══ MACRO TARGETS — Expandable Premium Section ═══ */}
      <div className="rounded-2xl border border-border/60 bg-muted/30 overflow-hidden">
        <button
          type="button"
          onClick={() => setMacrosExpanded(!macrosExpanded)}
          className="w-full flex items-center justify-between p-4 text-left hover:bg-muted/50 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-linear-to-br from-emerald-500/20 to-teal-500/20 flex items-center justify-center">
              <Target className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <span className="text-sm font-semibold">{t('profile.customMacroTargets')}</span>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                {t('profile.macroOverrideDesc')}
              </p>
            </div>
          </div>
          <motion.div
            animate={{ rotate: macrosExpanded ? 180 : 0 }}
            transition={{ duration: 0.2 }}
          >
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          </motion.div>
        </button>

        <AnimatePresence>
          {macrosExpanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              className="overflow-hidden"
            >
              <div className="px-4 pb-4 space-y-3">
                <Separator />
                
                {/* Info banner */}
                <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/10">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {t('profile.macroInfoBanner')}
                  </p>
                </div>

                {/* Protein */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="customProtein" className="text-xs font-medium flex items-center gap-1.5">
                      <div className="w-2 h-2 rounded-full bg-rose-500" />
                      {t('profile.proteinLabel')}
                    </Label>
                    <span className="text-[10px] text-muted-foreground">
                      {primaryGoal === 'fat_loss' ? t('profile.proteinTip.fatLoss') : 
                       primaryGoal === 'muscle_gain' ? t('profile.proteinTip.muscleGain') :
                       primaryGoal === 'recomposition' ? t('profile.proteinTip.recomposition') :
                       t('profile.proteinTip.maintenance')}
                    </span>
                  </div>
                  <div className="relative">
                    <Input
                      id="customProtein"
                      type="number"
                      value={customProteinTarget}
                      onChange={(e) => setCustomProteinTarget(e.target.value)}
                      placeholder={t('profile.autoCalcProteinExample')}
                      className="h-11 pr-16 text-sm"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{t('profile.gPerDay')}</span>
                  </div>
                </div>

                {/* Carbs */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="customCarbs" className="text-xs font-medium flex items-center gap-1.5">
                      <div className="w-2 h-2 rounded-full bg-blue-500" />
                      {t('profile.carbsLabel')}
                    </Label>
                    <span className="text-[10px] text-muted-foreground">
                      {primaryGoal === 'fat_loss' ? t('profile.carbsTip.fatLoss') :
                       primaryGoal === 'muscle_gain' ? t('profile.carbsTip.muscleGain') :
                       t('profile.carbsTip.default')}
                    </span>
                  </div>
                  <div className="relative">
                    <Input
                      id="customCarbs"
                      type="number"
                      value={customCarbsTarget}
                      onChange={(e) => setCustomCarbsTarget(e.target.value)}
                      placeholder={t('profile.autoCalcCarbsExample')}
                      className="h-11 pr-16 text-sm"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{t('profile.gPerDay')}</span>
                  </div>
                </div>

                {/* Fat */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="customFat" className="text-xs font-medium flex items-center gap-1.5">
                      <div className="w-2 h-2 rounded-full bg-amber-500" />
                      {t('profile.fatLabel')}
                    </Label>
                    <span className="text-[10px] text-muted-foreground">
                      {primaryGoal === 'fat_loss' ? t('profile.fatTip.fatLoss') :
                       primaryGoal === 'muscle_gain' ? t('profile.fatTip.muscleGain') :
                       t('profile.fatTip.default')}
                    </span>
                  </div>
                  <div className="relative">
                    <Input
                      id="customFat"
                      type="number"
                      value={customFatTarget}
                      onChange={(e) => setCustomFatTarget(e.target.value)}
                      placeholder={t('profile.autoCalcFatExample')}
                      className="h-11 pr-16 text-sm"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{t('profile.gPerDay')}</span>
                  </div>
                </div>

                {/* Macro ratio preview when calories set */}
                {(customCalorieTarget || customProteinTarget || customCarbsTarget || customFatTarget) && (
                  <div className="p-3 rounded-xl bg-muted/50 space-y-2">
                    <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">{t('profile.estimatedMacroSplit')}</p>
                    <div className="flex gap-1.5 h-2 rounded-full overflow-hidden">
                      {(() => {
                        const cals = Number(customCalorieTarget) || 2000;
                        const p = Number(customProteinTarget) || 150;
                        const c = Number(customCarbsTarget) || 250;
                        const f = Number(customFatTarget) || 65;
                        const pCal = p * 4;
                        const cCal = c * 4;
                        const fCal = f * 9;
                        const total = pCal + cCal + fCal || 1;
                        return (
                          <>
                            <div className="bg-rose-500 rounded-l-full" style={{ width: `${(pCal/total)*100}%` }} />
                            <div className="bg-blue-500" style={{ width: `${(cCal/total)*100}%` }} />
                            <div className="bg-amber-500 rounded-r-full" style={{ width: `${(fCal/total)*100}%` }} />
                          </>
                        );
                      })()}
                    </div>
                    <div className="flex justify-between text-[10px]">
                      <span className="text-rose-500 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" /> P
                      </span>
                      <span className="text-blue-500 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500" /> C
                      </span>
                      <span className="text-amber-500 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> F
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Actions */}
      <div className="flex gap-3 pt-4">
        <Button
          variant="outline"
          onClick={onCancel}
          className="flex-1 h-12"
          disabled={isSaving}
        >
          {t('common.cancel')}
        </Button>
        <Button
          onClick={handleSave}
          className="flex-1 h-12 bg-emerald-500 hover:bg-emerald-600"
          disabled={isSaving || isUploadingAvatar || !name.trim() || isCurrentWeightInvalid || goalTargetValidation.invalid}
        >
          {isSaving ? (
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
          ) : (
            <Save className="w-4 h-4 mr-2" />
          )}
          {t('profile.saveChanges')}
        </Button>
      </div>
    </div>
  );
}
const MemoizedEditProfileForm = React.memo(EditProfileForm);

// ============================================
// Main Profile Page Component
// ============================================

// Training Stats Section
function TrainingStatsSection({
  snapshot,
  consistency,
  t,
}: {
  snapshot: NonNullable<ProfileData["snapshot"]>;
  consistency: number;
  t: (key: string) => string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2 pt-4 px-4">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Dumbbell className="w-4 h-4 text-emerald-500" />
            {t('profile.trainingStats')}
          </CardTitle>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        <div className="grid grid-cols-3 gap-3">
          <div className="text-center p-3 rounded-xl bg-linear-to-br from-emerald-500/10 to-teal-500/10 border border-emerald-500/20">
            <Dumbbell className="w-5 h-5 text-emerald-500 mx-auto mb-1" />
            <p className="text-2xl font-bold">{snapshot.totalWorkouts}</p>
            <p className="text-[10px] text-muted-foreground">{t('profile.workouts')}</p>
          </div>
          <div className="text-center p-3 rounded-xl bg-linear-to-br from-blue-500/10 to-cyan-500/10 border border-blue-500/20">
            <Activity className="w-5 h-5 text-blue-500 mx-auto mb-1" />
            <p className="text-2xl font-bold">{snapshot.daysTracked}</p>
            <p className="text-[10px] text-muted-foreground">{t('profile.daysTracked')}</p>
          </div>
          <div className="text-center p-3 rounded-xl bg-linear-to-br from-amber-500/10 to-orange-500/10 border border-amber-500/20">
            <Flame className="w-5 h-5 text-amber-500 mx-auto mb-1" />
            <p className="text-2xl font-bold">{snapshot.streak}</p>
            <p className="text-[10px] text-muted-foreground">{t('home.streak.days')} {t('home.streak.label')}</p>
          </div>
        </div>
        
        <div className="mt-3 p-3 rounded-xl bg-muted/50">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">{t('profile.consistencyScore')}</span>
            <span className="font-medium">{consistency}%</span>
          </div>
          <div className="h-1.5 bg-muted rounded-full overflow-hidden mt-2">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${consistency}%` }}
              transition={{ duration: 0.5 }}
              className="h-full bg-linear-to-r from-emerald-500 to-teal-500 rounded-full"
            />
          </div>
          <p className="text-[10px] text-muted-foreground mt-2">
            {consistency >= 80 ? t('profile.consistencyExcellent') : 
             consistency >= 60 ? t('profile.consistencyGood') :
             consistency >= 40 ? t('profile.consistencyBuilding') :
             t('profile.consistencyStart')}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
const MemoizedTrainingStatsSection = React.memo(TrainingStatsSection);

export function ProfilePage({ onOpenSettings }: { onOpenSettings?: () => void }) {
  const { user, isAuthenticated } = useSupabaseAuth();
  if (!isAuthenticated || !user?.id) return null;
  return <AccountProfile key={user.id} owner={user.id} onOpenSettings={onOpenSettings} />;
}

function AccountProfile({ owner, onOpenSettings }: { owner: string; onOpenSettings?: () => void }) {
  const { signOut } = useSupabaseAuth();
  const { t } = useLocale();
  const { data: profileData, isLoading, error, refetch, refetchSilent, removePhotoOptimistic } = useProfileData(owner);
  
  const {
    measurements,
    workoutSummary,
    foodLogEntries,
    hydration,
    refreshAll,
    refetchAnalytics, 
    refetchUser, 
    refetchMeasurements, 
    refetchTargets,
    refetchNutrition,
    refetchHydration,
    refetchWorkouts,
  } = useApp();

  const data = profileData;
  const isSecondaryLoading = isLoading;
  // Sheet/Modal states
  const [goalSheetOpen, setGoalSheetOpen] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [uploadSheetOpen, setUploadSheetOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);

  // Listen for "open edit profile" event from setup modal
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOpenEditProfile = () => {
      setEditProfileOpen(true);
    };

    window.addEventListener('progress-companion:open-edit-profile', handleOpenEditProfile);
    return () => {
      window.removeEventListener('progress-companion:open-edit-profile', handleOpenEditProfile);
    };
  }, []);

  // Selected items
  const [selectedPhoto, setSelectedPhoto] = useState<NonNullable<ProfileData["progressPhotos"]>[0] | null>(null);

  // Handlers - must be defined before early returns
  const handlePhotoTap = useCallback((photo: NonNullable<ProfileData["progressPhotos"]>[0]) => {
    setSelectedPhoto(photo);
    setPhotoSheetOpen(true);
  }, []);

  const handleUploadPhoto = useCallback(() => {
    setUploadSheetOpen(true);
  }, []);

  const handleViewAllPhotos = useCallback(() => {
    setGalleryOpen(true);
  }, []);

  const handleUploadComplete = useCallback(() => {
    // Refresh to show new photo
    refetch();
  }, [refetch]);

  const handleDeletePhoto = useCallback(async (photoId: string) => {
    // Optimistic update: remove from local state immediately for instant UI feedback
    removePhotoOptimistic(photoId);
    try {
      const url = `/api/progress-photos?id=${photoId}`;
      const response = await apiFetch(url, {
        method: 'DELETE',
        headers: { 'Cache-Control': 'no-cache' },
      });
      
      if (response.ok) {
        toast.success(t('profile.photoDeleted'));
        refetch();
        return;
      }

      // Parse error response for specific messages
      let errorDetail = t('profile.couldNotDeletePhoto');
      try {
        const errorBody = await response.json();
        if (errorBody.error) {
          errorDetail = errorBody.error;
          if (errorBody.details) errorDetail += `: ${errorBody.details}`;
        }
      } catch { /* ignore parse errors */ }

      if (response.status === 401) {
        errorDetail = t('profile.sessionExpired');
      } else if (response.status === 403) {
        errorDetail = t('profile.noDeletePermission');
      } else if (response.status === 404) {
        // Photo already deleted — treat as success
        toast.success(t('profile.photoDeleted'));
        refetch();
        return;
      } else if (response.status === 429) {
        errorDetail = t('profile.tooManyRequests');
      } else if (response.status >= 500) {
        errorDetail = t('profile.serverError');
      }

      throw new Error(errorDetail);
    } catch (error) {
      if (error instanceof TypeError && error.message.includes('fetch')) {
        toast.error(t('profile.networkError'), {
          description: t('profile.checkConnection'),
        });
      } else if (error instanceof Error) {
        toast.error(t('profile.deleteFailed'), { description: error.message });
      } else {
        toast.error(t('profile.deleteFailed'), {
          description: t('profile.couldNotDeletePhoto'),
        });
      }
      throw error; // Re-throw so PhotoDetailSheet can handle it
    }
  }, [refetch, removePhotoOptimistic]);

  const handleMetricTap = useCallback((metricId: string) => {
  }, []);

  const handleMilestoneTap = useCallback((milestone: NonNullable<ProfileData["milestones"]>[0]) => {
  }, []);

  // Track experiment being started
  const [startingExperimentId, setStartingExperimentId] = useState<string | null>(null);
  const [completingExperimentId, setCompletingExperimentId] = useState<string | null>(null);
  const [savingGoal, setSavingGoal] = useState<string | null>(null);
  const [isGeneratingExperiments, setIsGeneratingExperiments] = useState(false);

  // Generate AI-powered experiments
  const handleGenerateExperiments = useCallback(async (silent = false, count = 2) => {
    setIsGeneratingExperiments(true);
    try {
      const response = await apiFetch('/api/experiments/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count }),
      });

      // Read the response body before checking ok
      let result: any;
      try {
        result = await response.json();
      } catch (parseErr) {
        throw new Error(t('profile.errors.nonJsonResponse'));
      }

      if (!response.ok) {
        const errorDetail = result.error || result.details || `HTTP ${response.status}`;
        throw new Error(errorDetail);
      }

      if (result.experiments && result.experiments.length > 0) {
        if (!silent) {
          toast.success(t('profile.experimentsGenerated'), {
            description: t('profile.basedOnGoalsHabits'),
          });
        }
        await refetchSilent();
      } else {
        if (!silent) {
          toast.info(t('profile.noNewExperiments'), {
            description: t('profile.tryCompleteFirst'),
          });
        }
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      if (!silent) {
        toast.error(t('profile.failedGenerateExperiments'), {
          description: errorMsg,
          duration: 6000,
        });
      }
    } finally {
      setIsGeneratingExperiments(false);
    }
  }, [refetchSilent]);

  // Auto-generate experiments on first visit when none exist
  const hasAutoGeneratedRef = useRef(false);
  useEffect(() => {
    if (hasAutoGeneratedRef.current) return;
    if (!data || isSecondaryLoading || isGeneratingExperiments) return;
    // Only auto-generate when profile data has loaded and experiments are completely empty
    const experiments = data.experiments;
    if (experiments && experiments.length === 0) {
      hasAutoGeneratedRef.current = true;
      handleGenerateExperiments(true, 2);
    }
  }, [data, isSecondaryLoading, isGeneratingExperiments, handleGenerateExperiments]);

  // Complete an experiment and generate new ones
  const handleCompleteExperiment = useCallback(async (experiment: NonNullable<ProfileData["experiments"]>[0]) => {
    // Prevent double-clicks
    if (completingExperimentId) return;
    
    setCompletingExperimentId(experiment.id);
    
    try {
      const response = await apiFetch('/api/experiments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          experimentId: experiment.id,
          status: 'completed',
          completedAt: new Date().toISOString(),
        }),
      });
      
      const result = await response.json();
      
      if (!response.ok) {
        toast.error(result.error || t('profile.failedCompleteExperiment'));
        return;
      }
      
      toast.success(t('profile.experimentCompleted'), {
        description: t('profile.generatingNewExperiments'),
      });

      // Show XP reward if awarded
      if (result.xpAwarded) {
        const xp = result.xpAwarded;
        setTimeout(() => {
          toast.success(`+${xp.amount} ${t('profile.xp')}`, {
            description: xp.isOnTime
              ? t('profile.completedOnTime')
              : t('profile.completedEarly'),
            duration: 5000,
          });
        }, 800);
      }

      // Refetch to get the auto-generated replacement experiment
      // (backend already deletes completed + generates replacement)
      refetchSilent();

      // Notify home page to update experiment reminder card
      try {
        window.dispatchEvent(new CustomEvent('progress-companion:experiment-changed', { detail: { action: 'completed' } }));
      } catch {}
    } catch (error) {
      toast.error(t('profile.failedCompleteExperimentRetry'));
    } finally {
      setCompletingExperimentId(null);
    }
  }, [completingExperimentId, refetchSilent]);

  const handleStartExperiment = useCallback(async (experiment: NonNullable<ProfileData["experiments"]>[0]) => {
    // Prevent double-clicks
    if (startingExperimentId) return;
    
    setStartingExperimentId(experiment.id);
    
    try {
      // Use PATCH to update the existing experiment to active status
      const response = await apiFetch('/api/experiments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          experimentId: experiment.id,
          status: 'active',
          startDate: new Date().toISOString(),
          endDate: new Date(Date.now() + (experiment.duration || 14) * 86400000).toISOString(),
        }),
      });
      
      const result = await response.json();
      
      if (!response.ok) {
        if (result.existingExperiment) {
          toast.error(t('profile.activeExperimentExists'), {
            description: t('profile.experimentAlreadyInProgress'),
          });
        } else {
          toast.error(result.error || t('profile.failedStartExperiment'));
        }
        return;
      }
      
      toast.success(t('profile.experimentStarted'), {
        description: t('profile.experimentStartedDesc'),
      });
      
      // Silent refetch to update experiment list
      refetchSilent();

      // Notify home page to update experiment reminder card
      try {
        window.dispatchEvent(new CustomEvent('progress-companion:experiment-changed', { detail: { action: 'started' } }));
      } catch {}
    } catch (error) {
      toast.error(t('profile.failedStartExperimentRetry'));
    } finally {
      setStartingExperimentId(null);
    }
  }, [startingExperimentId, refetchSilent]);

  // Handle goal change
  const handleGoalChange = useCallback(async (goalType: string) => {
    setSavingGoal(goalType);
    
    try {
      // Map primaryGoal: 'fat_loss' -> 'weight_loss' for API compatibility
      // Schema accepts: ['maintenance', 'weight_loss', 'muscle_gain', 'recomposition']
      let mappedGoal = goalType;
      if (goalType === 'fat_loss') {
        mappedGoal = 'weight_loss';
      }
      
      const response = await apiFetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          primaryGoal: mappedGoal,
        }),
      });
      
      if (response.ok) {
        toast.success(t('profile.goalUpdated'), {
          description: t('profile.goalUpdatedDesc'),
        });
        
        // CRITICAL: Call refreshAll() to update ALL data across ALL pages
        // Goal affects: targets, nutrition, hydration, Body Intelligence score
        await refreshAll();
        await refetch();
        
        // Broadcast goal change to other tabs for cross-tab sync
        if (typeof window !== 'undefined') {
          const channel = new BroadcastChannel('progress-companion-sync');
          channel.postMessage({ 
            type: 'GOAL_CHANGED', 
            payload: { goalType } 
          });
          channel.close();
        }
        
        setGoalSheetOpen(false);
      } else {
        let errorMessage = t('profile.failedUpdateGoal');
        try {
          const errorData = await response.json();
          errorMessage = errorData?.details || errorData?.error || errorMessage;
        } catch {
          // keep fallback message
        }
        toast.error(errorMessage);
      }
    } catch (error) {
      toast.error(t('profile.failedUpdateGoalRetry'));
    } finally {
      setSavingGoal(null);
    }
  }, [refetch, refreshAll, t]);

  // Handle profile save
  const handleSaveProfile = useCallback(async (updates: EditableProfileData) => {
    try {

      // Map activityLevel: 'very_active' -> 'athlete' for API compatibility
      // Schema accepts: ['sedentary', 'light', 'moderate', 'active', 'athlete']
      let mappedActivityLevel = updates.activityLevel;
      if (updates.activityLevel === 'very_active') {
        mappedActivityLevel = 'athlete';
      }
      
      // Map primaryGoal: 'fat_loss' -> 'weight_loss' for API compatibility
      // Schema accepts: ['maintenance', 'weight_loss', 'muscle_gain', 'recomposition']
      let mappedPrimaryGoal = updates.primaryGoal;
      if (updates.primaryGoal === 'fat_loss') {
        mappedPrimaryGoal = 'weight_loss';
      }
      
      // Update both User and UserProfile tables
      const response = await apiFetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // User fields
          name: updates.name,
          // UserProfile fields
          ...profileFields(updates),
          activityLevel: mappedActivityLevel,
          fitnessLevel: updates.fitnessLevel,
          primaryGoal: mappedPrimaryGoal,

          customCalorieTarget: updates.customCalorieTarget,
          customProteinTarget: updates.customProteinTarget,
          customCarbsTarget: updates.customCarbsTarget,
          customFatTarget: updates.customFatTarget,

        }),
      });
      
      if (response.ok) {
        toast.success(t('profile.profileUpdated'), {
          description: t('profile.profileUpdatedDesc'),
        });
        
        setEditProfileOpen(false);
        await Promise.allSettled([refreshAll(), refetch()]);
      } else {
        const errorData = await response.json();
        toast.error(t('profile.profileUpdateFailed'), {
          description: errorData.error || t('profile.pleaseTryAgain'),
        });
      }
    } catch (error) {
      toast.error(t('profile.profileUpdateFailedRetry'));
    }
  }, [refetch, refreshAll, t]);

  // Helper: convert Blob to base64 string (no data: prefix)
  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const dataUrl = reader.result as string;
        // Remove "data:application/pdf;base64," prefix
        const base64 = dataUrl.split(',')[1] || '';
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  if (error && !profileData) {
    return (
      <div data-testid="profile-error" className="flex flex-col items-center justify-center py-20 px-4">
        <p className="text-muted-foreground mb-4">{t('profile.failedToLoadProfile')}: {error || t('common.noData')}</p>
        <Button onClick={refetch}>{t('common.retry')}</Button>
      </div>
    );
  }
  if (!data) {
    return (
      <div data-testid="profile-loading" className="space-y-4 pb-24">
        <div className="animate-pulse">
          <div className="h-48 bg-muted rounded-3xl" />
          <div className="h-16 bg-muted rounded-xl mt-4" />
          <div className="h-32 bg-muted rounded-xl mt-4" />
          <div className="h-48 bg-muted rounded-xl mt-4" />
        </div>
      </div>
    );
  }

  return (
    <main id="main-content" role="main" aria-label="Profile main content" className="space-y-4 gymbro-page-subtle">
      {/* Profile Header */}
      <MemoizedProfileHeader
        profile={data.profile ?? DEFAULT_PROFILE}
        stats={data.stats ?? DEFAULT_STATS}
        onEditProfile={() => setEditProfileOpen(true)}
        onOpenSettings={onOpenSettings}
        t={t as any}
      />

      {/* Evolution Metrics Strip - APPROVED */}
      <MemoizedEvolutionMetricsStrip
        stats={data.stats ?? DEFAULT_STATS}
        bodyComposition={data.bodyComposition ?? null}
        snapshot={data.snapshot ?? DEFAULT_SNAPSHOT}
        onMetricTap={handleMetricTap}
        t={t as any}
      />

      {/* AI Evolution Summary */}
      <MemoizedAIEvolutionSummary stats={data.stats ?? DEFAULT_STATS} bodyComposition={data.bodyComposition ?? null} />

      {/* Goal Architecture */}
      <MemoizedGoalArchitectureCard
        goal={data.goal ?? DEFAULT_GOAL}
        onAdjust={() => setGoalSheetOpen(true)}
        t={t as any}
      />

      {/* Transformation Archive - Photo Gallery */}
      <MemoizedTransformationArchive
        photos={data.progressPhotos ?? []}
        onPhotoTap={handlePhotoTap}
        onUploadPhoto={handleUploadPhoto}
        onViewAll={handleViewAllPhotos}
        isLoading={isSecondaryLoading}
      />

      {/* Micro-Experiments */}
      <MemoizedMicroExperimentsCarousel
        experiments={data.experiments ?? []}
        onStartExperiment={handleStartExperiment}
        onCompleteExperiment={handleCompleteExperiment}
        startingExperimentId={startingExperimentId}
        completingExperimentId={completingExperimentId}
        onGenerateExperiments={handleGenerateExperiments}
        isGenerating={isGeneratingExperiments}
        isLoading={isSecondaryLoading}
      />

      {/* Training Stats */}
      <MemoizedTrainingStatsSection snapshot={data.snapshot ?? DEFAULT_SNAPSHOT} consistency={data.stats?.consistency ?? 0} t={t as any} />

      {/* Milestones */}
      <MemoizedMilestonesSection
        milestones={data.milestones ?? []}
        onMilestoneTap={handleMilestoneTap}
        isLoading={isSecondaryLoading}
      />

      {/* Identity Snapshot */}
      <MemoizedIdentitySnapshot
        snapshot={data.snapshot ?? DEFAULT_SNAPSHOT}
        t={t as any}
      />

      {/* Photo Detail Sheet - AI Insights */}
      <MemoizedPhotoDetailSheet
        open={photoSheetOpen}
        onClose={() => setPhotoSheetOpen(false)}
        photo={selectedPhoto}
        onDelete={handleDeletePhoto}
        heightCm={data?.userProfile?.heightCm}
      />

      {/* Photo Gallery Sheet - View All Photos */}
      <MemoizedPhotoGallerySheet
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        photos={data.progressPhotos ?? []}
        onPhotoTap={handlePhotoTap}
      />

      {/* Progress Photo Upload Sheet */}
      <ProgressPhotoUploadSheet
        open={uploadSheetOpen}
        onClose={() => setUploadSheetOpen(false)}
        onUploadComplete={handleUploadComplete}
        heightCm={data?.userProfile?.heightCm}
      />

      {/* Goal Adjustment Sheet */}
      <Sheet open={goalSheetOpen} onOpenChange={setGoalSheetOpen}>
        <SheetContent side="bottom" className="rounded-t-3xl px-0">
          <div className="h-1 w-12 bg-muted rounded-full mx-auto mt-2 mb-4" />
          <SheetHeader className="px-6 pb-4">
            <SheetTitle className="flex items-center gap-2">
              <Target className="w-5 h-5 text-emerald-500" />
              {t('profile.adjustGoal')}
            </SheetTitle>
            <SheetDescription>
              {t('profile.adjustGoalDesc')}
            </SheetDescription>
          </SheetHeader>
          <div className="px-6 space-y-3">
            {["fat_loss", "muscle_gain", "recomposition", "maintenance"].map((goal) => {
              const isSaving = savingGoal === goal;
              const isCurrentGoal = data?.goal?.primaryGoal === goal;
              
              return (
                <button
                  key={goal}
                  onClick={() => handleGoalChange(goal)}
                  disabled={isSaving || !!savingGoal}
                  className={cn(
                    "w-full p-4 rounded-xl text-left transition-all",
                    isCurrentGoal 
                      ? "bg-emerald-500/10 border-2 border-emerald-500/30" 
                      : "bg-muted/50 hover:bg-muted",
                    isSaving && "opacity-70"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <p className="font-medium">{getGoalLabel(goal, t as any)}</p>
                      {isCurrentGoal && (
                        <Badge className="bg-emerald-500/20 text-emerald-600 text-[10px]">
                          {t('profile.current')}
                        </Badge>
                      )}
                    </div>
                    {isSaving ? (
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-muted-foreground" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="h-[env(safe-area-inset-bottom,0px)]" />
        </SheetContent>
      </Sheet>

      {/* Edit Profile Sheet */}
      <Sheet open={editProfileOpen} onOpenChange={setEditProfileOpen}>
        <SheetContent side="bottom" className="rounded-t-3xl px-0 max-h-[90vh] overflow-y-auto">
          <div className="h-1 w-12 bg-muted rounded-full mx-auto mt-2 mb-4" />
          <SheetHeader className="px-6 pb-4">
            <SheetTitle className="flex items-center gap-2">
              <Edit3 className="w-5 h-5 text-emerald-500" />
              {t('profile.editProfile')}
            </SheetTitle>
            <SheetDescription>
              {t('profile.editProfileDesc')}
            </SheetDescription>
          </SheetHeader>
          <MemoizedEditProfileForm 
            profile={data.profile ?? DEFAULT_PROFILE} 
            userProfile={data.userProfile as EditableProfileData | undefined}
            stats={data.stats}
            settings={data.settings}
            onSave={handleSaveProfile}
            onCancel={() => setEditProfileOpen(false)}
            onAvatarChange={() => {
              refetchUser();
              refetch();
            }}
          />
          <div className="h-[env(safe-area-inset-bottom,0px)]" />
        </SheetContent>
      </Sheet>

    </main>
  );
}
