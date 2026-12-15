"use client";

import * as React from "react";
import { useState, useCallback, useMemo, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Camera,
  Plus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Clock,
  X,
  Sparkles,
  Flame,
  Zap,
  ArrowRight,
  Utensils,
  Coffee,
  Sun,
  Moon,
  Apple,
  Pill,
  Shield,
  Droplets,
  Minus,
  Edit3,
  Trash2,
  Activity,
  AlertCircle,
  History,
  Leaf,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { apiFetch } from '@/lib/mobile-api';
import { useApp } from "@/contexts/app-context";
import { useLocale } from "@/lib/i18n/locale-context";
import { useIsMobile } from "@/hooks/use-mobile";
import type { AnalyzedFood } from "./food-photo-scanner";
import { FoodPhotoScanner } from "./food-photo-scanner";
import { UnifiedFoodScanner } from "./unified-food-scanner";
import { ScannedFoodQuickAdd } from "./scanned-food-quick-add";
import type { ScannedFood } from "@/hooks/use-barcode-scanner";
import { localFoodDay, portionRatio, supplementRange } from "@/lib/food-log-helpers";
import { toast } from "@/hooks/use-toast";
import { lockScrollWithPosition } from "@/lib/scroll-lock";

// Helper: map raw supplement_logs DB rows (snake_case) to MealEntry[]
function mapSupplementLogEntries(entries: any[]): MealEntry[] {
  return (entries || []).map((entry: any) => ({
    id: entry.id,
    food: {
      id: entry.supplement_id || entry.id,
      name: entry.supplement_name || 'Unknown Supplement',
      calories: (entry as any).calories ?? 0,
      protein: (entry as any).protein ?? 0,
      carbs: (entry as any).carbs ?? 0,
      fat: (entry as any).fat ?? 0,
      servingSize: entry.quantity ?? 1,
      servingUnit: entry.unit ?? 'serving',
      isVerified: true,
      tags: ['supplement'],
      confidence: 0.9,
      source: 'supplements' as const,
    },
    quantity: entry.quantity ?? 1,
    loggedAt: new Date(entry.logged_at || entry.created_at),
    nutrition: {
      calories: (entry as any).calories ?? 0,
      protein: (entry as any).protein ?? 0,
      carbs: (entry as any).carbs ?? 0,
      fat: (entry as any).fat ?? 0,
      fiber: 0,
      sugar: 0,
      sodium: 0,
    },
  }));
}

// ============================================
// Types
// ============================================

type MealType = "breakfast" | "lunch" | "dinner" | "snack" | "supplements";

interface Food {
  id: string;
  name: string;
  brand?: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sugar?: number;
  sodium?: number;
  servingSize: number;
  loggedPortion?: number;
  servingUnit: string;
  isVerified: boolean;
  tags: string[];
  confidence: number;
  source?: 'global' | 'local' | 'manual' | 'supplements'; // Where the food data comes from
}

interface MealEntry {
  id: string;
  food: Food;
  quantity: number;
  loggedAt: Date;
  nutrition: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber?: number;
    sugar?: number;
    sodium?: number;
  };
}

interface MealCardData {
  type: MealType;
  entries: MealEntry[];
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  totalFiber: number;
  totalSugar: number;
  totalSodium: number;
}

// ============================================
// Constants
// ============================================

// Type for meal config
type MealConfig = {
  icon: React.ElementType;
  label: string;
  color: string;
  time: string;
};

// Get meal config with translations
const getMealConfig = (t: (key: string) => string): Record<MealType, MealConfig> => ({
  breakfast: { icon: Coffee, label: t('foods.log.breakfast'), color: "from-amber-500/20 to-orange-500/20", time: "6:00 - 10:00 AM" },
  lunch: { icon: Sun, label: t('foods.log.lunch'), color: "from-yellow-500/20 to-amber-500/20", time: "11:00 AM - 2:00 PM" },
  dinner: { icon: Moon, label: t('foods.log.dinner'), color: "from-indigo-500/20 to-purple-500/20", time: "5:00 - 9:00 PM" },
  snack: { icon: Apple, label: t('foods.log.snack'), color: "from-emerald-500/20 to-teal-500/20", time: "Anytime" },
  supplements: { icon: Pill, label: t('foods.supplements'), color: "from-rose-500/20 to-pink-500/20", time: "Daily" },
});

// Static config for components that don't have access to t (icon and color only)
const MEAL_CONFIG_STATIC = {
  breakfast: { icon: Coffee, color: "from-amber-500/20 to-orange-500/20", time: "6:00 - 10:00 AM" },
  lunch: { icon: Sun, color: "from-yellow-500/20 to-amber-500/20", time: "11:00 AM - 2:00 PM" },
  dinner: { icon: Moon, color: "from-indigo-500/20 to-purple-500/20", time: "5:00 - 9:00 PM" },
  snack: { icon: Apple, color: "from-emerald-500/20 to-teal-500/20", time: "Anytime" },
  supplements: { icon: Pill, color: "from-rose-500/20 to-pink-500/20", time: "Daily" },
};

const COLOR_MAP: Record<string, { bg: string; text: string; bgLight: string }> = {
  rose: { bg: 'bg-rose-500', text: 'text-rose-500', bgLight: 'bg-rose-500/10' },
  blue: { bg: 'bg-blue-500', text: 'text-blue-500', bgLight: 'bg-blue-500/10' },
  amber: { bg: 'bg-amber-500', text: 'text-amber-500', bgLight: 'bg-amber-500/10' },
  emerald: { bg: 'bg-emerald-500', text: 'text-emerald-500', bgLight: 'bg-emerald-500/10' },
  sky: { bg: 'bg-sky-500', text: 'text-sky-500', bgLight: 'bg-sky-500/10' },
  cyan: { bg: 'bg-cyan-500', text: 'text-cyan-500', bgLight: 'bg-cyan-500/10' },
  orange: { bg: 'bg-orange-500', text: 'text-orange-500', bgLight: 'bg-orange-500/10' },
};

const DEFAULT_TARGETS = {
  calories: 2200,
  protein: 165,
  carbs: 220,
  fat: 75,
  water: 2500,
};

// ============================================
// Utility Components
// ============================================

// Animated Ring Progress with color change when exceeded
// Memoized to prevent re-renders when parent updates
const RingProgress = React.memo(function RingProgress({
  progress,
  size = 160,
  strokeWidth = 10,
  isExceeded = false,
  children,
}: {
  progress: number;
  size?: number;
  strokeWidth?: number;
  isExceeded?: boolean;
  children?: React.ReactNode;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  // Show actual progress, even if over 100%
  const displayProgress = Math.min(progress, 100);
  const offset = circumference - (displayProgress / 100) * circumference;

  return (
    <div className="relative inline-block">
      <svg width={size} height={size} className="-rotate-90">
        {/* Background ring */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-muted/20"
        />
        {/* Progress ring — only render when there's actual progress to avoid
            strokeLinecap="round" rendering a visible dot at 0% */}
        {progress > 0 && (
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            className={isExceeded ? "text-rose-500" : "text-emerald-500"}
            style={{ strokeDasharray: circumference }}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.5, ease: "easeOut" }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        {children}
      </div>
    </div>
  );
});

// Macro Progress Bar with Full Name - shows red when exceeded
// Memoized to prevent re-renders when parent updates
const MacroProgressBar = React.memo(function MacroProgressBar({
  label,
  current,
  target,
  color,
  icon: Icon,
}: {
  label: string;
  current: number;
  target: number;
  color: string;
  icon: React.ElementType;
}) {
  const percentage = Math.min((current / target) * 100, 100);
  const isExceeded = current > target;
  const isComplete = current >= target && !isExceeded;

  return (
    <div className="flex items-center gap-3">
      <div className={cn(
        "w-8 h-8 rounded-lg flex items-center justify-center",
        isExceeded ? "bg-rose-500/10" : (COLOR_MAP[color]?.bgLight || 'bg-muted')
      )}>
        <Icon className={cn(
          "w-4 h-4",
          isExceeded ? "text-rose-500" : (COLOR_MAP[color]?.text || 'text-muted-foreground')
        )} />
      </div>
      <div className="flex-1">
        <div className="flex items-center justify-between mb-1">
          <span className="text-sm font-medium">{label}</span>
          <span className={cn(
            "text-sm font-bold",
            isExceeded ? "text-rose-500" : isComplete ? (COLOR_MAP[color]?.text || 'text-foreground') : "text-foreground"
          )}>
            {Math.round(current)}g <span className="text-muted-foreground font-normal">/ {target}g</span>
            {isExceeded && <span className="ml-1 text-rose-500">⚠️</span>}
          </span>
        </div>
        <div className="h-2 bg-muted/30 rounded-full overflow-hidden">
          <motion.div
            className={cn("h-full rounded-full", isExceeded ? "bg-rose-500" : (COLOR_MAP[color]?.bg || 'bg-muted'))}
            initial={{ width: 0 }}
            animate={{ width: `${percentage}%` }}
            transition={{ duration: 0.5, ease: "easeOut" }}
          />
        </div>
      </div>
    </div>
  );
});

// Hydration Tracker with Tube-style UI
// Memoized to prevent re-renders when parent updates
const HydrationTracker = React.memo(function HydrationTracker({
  current,
  target,
  onAddWater,
  onRemoveWater,
  onClearWater,
  onUpdateTarget,
  entries,
  isSyncing,
  t,
}: {
  current: number;
  target: number;
  onAddWater: (ml: number) => Promise<void>;
  onRemoveWater: () => Promise<void>;
  onClearWater: () => Promise<void>;
  onUpdateTarget: (ml: number) => void;
  entries: { id: string; value: number; capturedAt: string }[];
  isSyncing?: boolean;
  t: (key: string) => string;
}) {
  const [showActions, setShowActions] = React.useState(false);
  const [showTargetEdit, setShowTargetEdit] = React.useState(false);
  const [targetUpdating, setTargetUpdating] = React.useState(false);
  
  const isExceeded = current > target;
  const isGoalMet = current >= target && !isExceeded;
  const percentage = Math.min((current / target) * 100, 100);

  const handleAddWater = async (ml: number) => {
    try {
      await onAddWater(ml);
    } catch {
      // Error handled by addWater with toast
    }
  };

  const handleUpdateTarget = (ml: number) => {
    setTargetUpdating(true);
    onUpdateTarget(ml);
    setTimeout(() => setTargetUpdating(false), 1500);
  };

  const handleRemoveWater = async () => {
    try {
      await onRemoveWater();
    } catch {
      // Error handled by removeLastWater with toast
    }
    setShowActions(false);
  };

  const handleClearWater = async () => {
    try {
      await onClearWater();
    } catch {
      // Error handled by clearAllWater with toast
    }
    setShowActions(false);
  };

  const waterAmounts = [
    { label: t('foods.glass'), ml: 250 },
    { label: t('foods.bottle'), ml: 500 },
    { label: t('foods.large'), ml: 750 },
  ];

  return (
    <div className={cn(
      "rounded-2xl p-4 border",
      isExceeded 
        ? "bg-linear-to-br from-rose-500/10 to-red-500/10 border-rose-500/20"
        : isGoalMet
          ? "bg-linear-to-br from-emerald-500/10 to-green-500/10 border-emerald-500/20"
          : "bg-linear-to-br from-cyan-500/10 to-blue-500/10 border-cyan-500/20"
    )}>
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Droplets className={cn(
            "w-5 h-5",
            isExceeded ? "text-rose-500" : isGoalMet ? "text-emerald-500" : "text-cyan-500"
          )} />
          <span className="font-medium">{t('foods.hydration')}</span>
          {isGoalMet && <span className="text-emerald-500 text-xs font-medium">✓ {t('foods.goal')}!</span>}
        </div>
        <button
          onClick={() => setShowTargetEdit(!showTargetEdit)}
          aria-label="Edit daily water goal"
          className="text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          {Math.round(current)} / {target} ml
        </button>
      </div>

      {/* Tube Progress Bar - Simple and fast */}
      <div className="relative h-10 bg-muted/30 rounded-xl overflow-hidden mb-3">
        {/* Water fill - instant spring animation */}
        <motion.div
          className={cn(
            "absolute bottom-0 left-0 right-0 rounded-xl",
            isExceeded 
              ? "bg-linear-to-t from-rose-500 to-rose-400"
              : isGoalMet
                ? "bg-linear-to-t from-emerald-500 to-emerald-400"
                : "bg-linear-to-t from-cyan-500 to-cyan-400"
          )}
          initial={false}
          animate={{ height: `${percentage}%` }}
          transition={{ type: "spring", stiffness: 400, damping: 30 }}
        />
        
        {/* Percentage text */}
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-sm font-bold text-white drop-shadow-sm">
            {Math.round(percentage)}%
          </span>
        </div>
      </div>

      {/* Target adjustment */}
      <AnimatePresence>
        {showTargetEdit && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden mb-3"
          >
            <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-muted/30">
              <span className="text-xs text-muted-foreground">{t('foods.dailyGoal')}</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleUpdateTarget(target - 250)}
                  disabled={target <= 500 || targetUpdating}
                  aria-label="Decrease water goal by 250ml"
                  className={cn(
                    "w-8 h-8 rounded-lg flex items-center justify-center transition-colors active:scale-95",
                    target <= 500 || targetUpdating
                      ? "bg-muted/50 text-muted-foreground/50 cursor-not-allowed"
                      : "bg-muted hover:bg-muted/80"
                  )}
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="text-sm font-medium w-16 text-center relative">
                  {target} ml
                  {targetUpdating && (
                    <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-cyan-500 animate-pulse" />
                  )}
                </span>
                <button
                  onClick={() => handleUpdateTarget(target + 250)}
                  disabled={target >= 5000 || targetUpdating}
                  aria-label="Increase water goal by 250ml"
                  className={cn(
                    "w-8 h-8 rounded-lg flex items-center justify-center transition-colors active:scale-95",
                    target >= 5000 || targetUpdating
                      ? "bg-muted/50 text-muted-foreground/50 cursor-not-allowed"
                      : "bg-muted hover:bg-muted/80"
                  )}
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Action buttons - Instant response */}
      <div className="flex items-center gap-2">
        {/* Quick add buttons */}
        {waterAmounts.map((amount) => (
          <button
            key={amount.ml}
            onClick={() => handleAddWater(amount.ml)}
            className={cn(
              "flex-1 py-2.5 px-3 rounded-xl text-sm font-medium active:scale-[0.97] touch-manipulation transition-transform",
              isExceeded
                ? "bg-rose-500/20 text-rose-600 dark:text-rose-400"
                : isGoalMet
                  ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                  : "bg-cyan-500/20 text-cyan-600 dark:text-cyan-400"
            )}
          >
            +{amount.ml}
          </button>
        ))}
        
        {/* Actions toggle */}
        {entries.length > 0 && (
          <button
            onClick={() => setShowActions(!showActions)}
            className={cn(
              "w-10 h-10 rounded-xl flex items-center justify-center",
              showActions ? "bg-muted" : "bg-muted/50"
            )}
          >
            <span className="text-xs font-medium">{entries.length}</span>
          </button>
        )}
      </div>

      {/* Undo/Clear buttons - Instant */}
      <AnimatePresence>
        {showActions && entries.length > 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="overflow-hidden mt-2"
          >
            <div className="flex items-center gap-2 pt-2 border-t border-muted/30">
              <button
                onClick={handleRemoveWater}
                className="flex-1 py-2 px-3 rounded-xl text-sm font-medium bg-amber-500/20 text-amber-600 dark:text-amber-400 active:scale-[0.97] touch-manipulation transition-transform"
              >
                {t('foods.undoLast')}
              </button>
              <button
                onClick={handleClearWater}
                className="flex-1 py-2 px-3 rounded-xl text-sm font-medium bg-rose-500/20 text-rose-600 dark:text-rose-400 active:scale-[0.97] touch-manipulation transition-transform"
              >
                {t('foods.clearAll')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════
// Date Navigation Component - Navigate between days
// ═══════════════════════════════════════════════════════════════

const DateNavigation = React.memo(function DateNavigation({
  selectedDate,
  onDateChange,
  onGoToToday,
  onOpenHistory,
  t,
  locale,
}: {
  selectedDate: string;
  onDateChange: (date: string) => void;
  onGoToToday: () => void;
  onOpenHistory: () => void;
  t: (key: string) => string;
  locale: string;
}) {
  // Get today's date - ALWAYS compute fresh on every render to avoid stale closure issues
  // This ensures the date comparison is always accurate even after navigating away and back
  const today = localFoodDay();
  const isToday = selectedDate === today;

  // Format date for display - computed without useCallback to always use fresh 'today'
  const formatDisplayDate = (dateStr: string) => {
    const date = new Date(dateStr + 'T00:00:00');
    const todayDate = new Date(today + 'T00:00:00');
    const yesterdayDate = new Date(todayDate);
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const tomorrowDate = new Date(todayDate);
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);

    const yesterdayStr = localFoodDay(yesterdayDate);
    const tomorrowStr = localFoodDay(tomorrowDate);

    if (dateStr === today) return t('common.today');
    if (dateStr === yesterdayStr) return t('common.yesterday');
    if (dateStr === tomorrowStr) return t('foods.tomorrow');

    return date.toLocaleDateString(locale === 'fr' ? 'fr-FR' : locale === 'ar' ? 'ar-SA' : 'en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    });
  };

  // Navigate to previous day
  const goToPrevious = useCallback(() => {
    const date = new Date(selectedDate + 'T00:00:00');
    date.setDate(date.getDate() - 1);
    onDateChange(localFoodDay(date));
  }, [selectedDate, onDateChange]);

  // Navigate to next day - can only go up to today
  const goToNext = useCallback(() => {
    const date = new Date(selectedDate + 'T00:00:00');
    date.setDate(date.getDate() + 1);
    onDateChange(localFoodDay(date));
  }, [selectedDate, onDateChange]);

  // Can go next only if selectedDate is before today
  const canGoNext = selectedDate < today;

  return (
    <div className="px-4 pt-4 pb-2">
      <div className="flex items-center justify-between bg-card/50 rounded-2xl p-2 border border-border/50">
        {/* Previous Day */}
        <button
          onClick={goToPrevious}
          type="button"
          className="w-10 h-10 rounded-xl bg-muted/50 flex items-center justify-center hover:bg-muted transition-colors active:scale-95"
          aria-label="Previous day"
        >
          <ChevronLeft className="w-5 h-5 text-foreground" />
        </button>

        {/* Date Display */}
        <button
          onClick={onOpenHistory}
          type="button"
          className="flex-1 flex items-center justify-center py-2 hover:bg-muted/30 rounded-xl transition-colors active:scale-[0.98]"
        >
          <span className="font-semibold text-foreground">
            {formatDisplayDate(selectedDate)}
          </span>
        </button>

        {/* Next Day */}
        <button
          onClick={goToNext}
          type="button"
          disabled={!canGoNext}
          className={cn(
            "w-10 h-10 rounded-xl flex items-center justify-center transition-all",
            !canGoNext
              ? "bg-muted/30 text-muted-foreground/50 cursor-not-allowed"
              : "bg-muted/50 hover:bg-muted active:scale-95 text-foreground"
          )}
          aria-label="Next day"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* History indicator */}
      {!isToday && (
        <div className="mt-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20">
          <p className="text-xs text-amber-600 dark:text-amber-400 text-center">
            {t('foods.viewingHistory')}
          </p>
        </div>
      )}
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════
// History Sheet - Elegant iOS-style weekly food history
// ═══════════════════════════════════════════════════════════════

interface DayHistory {
  date: string;
  dayName: string;
  dayNumber: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium: number;
  hasLogs: boolean;
  isToday: boolean;
  isSelected: boolean;
}

const HistorySheet = React.memo(function HistorySheet({
  open,
  onClose,
  selectedDate,
  onSelectDate,
  weeklyHistory,
  calorieTarget,
  t,
}: {
  open: boolean;
  onClose: () => void;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  weeklyHistory: DayHistory[];
  calorieTarget: number;
  t: (key: string) => string;
}) {
  // Find the selected day for the detail view
  const selectedDay = weeklyHistory.find(d => d.date === selectedDate) || weeklyHistory.find(d => d.isToday) || weeklyHistory[0];
  const selectedProgress = calorieTarget > 0 && selectedDay ? Math.min((selectedDay.calories / calorieTarget) * 100, 100) : 0;
  const selectedCircumference = 2 * Math.PI * 40;
  const selectedOffset = selectedCircumference - (selectedProgress / 100) * selectedCircumference;
  const isExceeded = selectedDay ? selectedDay.calories > calorieTarget : false;

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50"
          />

          {/* Sheet */}
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 300 }}
            className="fixed bottom-0 left-0 right-0 z-50 bg-card rounded-t-3xl shadow-2xl max-h-[85vh] overflow-hidden flex flex-col"
          >
            {/* Handle */}
            <div className="flex justify-center pt-3 pb-1 shrink-0">
              <div className="w-10 h-1 bg-muted rounded-full" />
            </div>

            {/* Header */}
            <div className="px-5 pb-3 shrink-0">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">{t('foods.weeklyHistory')}</h2>
                <button
                  onClick={onClose}
                  className="w-8 h-8 rounded-full bg-muted/50 flex items-center justify-center hover:bg-muted transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Week Strip - Horizontal scrollable day chips */}
            <div className="px-5 pb-3 shrink-0">
              <div className="flex gap-2 overflow-x-auto scrollbar-hide horizontal-scroll-touch pb-1">
                {weeklyHistory.map((day) => {
                  const dayProgress = calorieTarget > 0 ? Math.min((day.calories / calorieTarget) * 100, 100) : 0;
                  const isSelected = day.date === selectedDate;
                  const dayExceeded = day.calories > calorieTarget;

                  return (
                    <button
                      key={day.date}
                      disabled={day.date > localFoodDay()}
                      onClick={() => onSelectDate(day.date)}
                      className={cn(
                        "flex flex-col items-center gap-1 px-3 py-2.5 rounded-2xl min-w-[60px] transition-all shrink-0",
                        isSelected
                          ? "bg-primary/15 border border-primary/30 shadow-sm"
                          : "bg-muted/30 border border-transparent hover:bg-muted/50"
                      )}
                    >
                      <span className={cn(
                        "text-[10px] font-medium uppercase tracking-wider",
                        isSelected ? "text-primary" : "text-muted-foreground"
                      )}>
                        {day.isToday ? t('common.today')?.toString().substring(0, 3) : day.dayName?.substring(0, 3)}
                      </span>
                      <span className={cn(
                        "text-lg font-bold leading-none",
                        isSelected ? "text-primary" : ""
                      )}>
                        {day.dayNumber}
                      </span>
                      {/* Mini progress dot */}
                      <div className="w-5 h-5 flex items-center justify-center">
                        {day.hasLogs ? (
                          <svg className="w-5 h-5 -rotate-90">
                            <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-muted/30" />
                            <circle
                              cx="10" cy="10" r="7" fill="none"
                              stroke="currentColor"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              className={dayExceeded ? "text-rose-500" : "text-emerald-500"}
                              style={{
                                strokeDasharray: 2 * Math.PI * 7,
                                strokeDashoffset: 2 * Math.PI * 7 - (dayProgress / 100) * 2 * Math.PI * 7,
                              }}
                            />
                          </svg>
                        ) : (
                          <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/20" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Day Detail */}
            <div className="flex-1 overflow-y-auto px-5 pb-8">
              {selectedDay ? (
                <div className="space-y-4">
                  {/* Main Stats Card */}
                  <div className={cn(
                    "p-4 rounded-2xl border transition-all",
                    selectedDate === selectedDay.date
                      ? "bg-primary/5 border-primary/20"
                      : "bg-muted/20 border-border/30"
                  )}>
                    <div className="flex items-center gap-5">
                      {/* Calorie Ring */}
                      <div className="relative w-20 h-20 sm:w-[88px] sm:h-[88px] shrink-0">
                        <svg className="w-full h-full -rotate-90" viewBox="0 0 88 88">
                          <circle
                            cx="44" cy="44" r="40"
                            fill="none" stroke="currentColor" strokeWidth="5"
                            className="text-muted/20"
                          />
                          {selectedDay.hasLogs && (
                            <circle
                              cx="44" cy="44" r="40"
                              fill="none" stroke="currentColor" strokeWidth="5"
                              strokeLinecap="round"
                              className={isExceeded ? "text-rose-500" : "text-emerald-500"}
                              style={{
                                strokeDasharray: selectedCircumference,
                                strokeDashoffset: selectedOffset,
                              }}
                            />
                          )}
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                          <span className="text-xl font-bold leading-none">
                            {selectedDay.hasLogs ? Math.round(selectedDay.calories) : "—"}
                          </span>
                          <span className="text-[10px] text-muted-foreground mt-0.5">{t('foods.kcal')}</span>
                        </div>
                      </div>

                      {/* Macro Breakdown */}
                      <div className="flex-1 space-y-2.5">
                        {/* Protein */}
                        <div>
                          <div className="flex items-center justify-between mb-0.5">
                            <span className="text-xs font-medium text-rose-500">{t('foods.protein')}</span>
                            <span className="text-xs font-bold">{Math.round(selectedDay.protein)}g</span>
                          </div>
                          <div className="h-1.5 bg-muted/50 rounded-full overflow-hidden">
                            <motion.div
                              className="h-full bg-rose-500 rounded-full origin-left"
                              initial={false}
                              animate={{ scaleX: Math.min(selectedDay.protein / 150, 1) }}
                              transition={{ duration: 0.4, ease: "easeOut" }}
                            />
                          </div>
                        </div>
                        {/* Carbs */}
                        <div>
                          <div className="flex items-center justify-between mb-0.5">
                            <span className="text-xs font-medium text-sky-500">{t('foods.carbs')}</span>
                            <span className="text-xs font-bold">{Math.round(selectedDay.carbs)}g</span>
                          </div>
                          <div className="h-1.5 bg-muted/50 rounded-full overflow-hidden">
                            <motion.div
                              className="h-full bg-sky-500 rounded-full origin-left"
                              initial={false}
                              animate={{ scaleX: Math.min(selectedDay.carbs / 250, 1) }}
                              transition={{ duration: 0.4, ease: "easeOut" }}
                            />
                          </div>
                        </div>
                        {/* Fat */}
                        <div>
                          <div className="flex items-center justify-between mb-0.5">
                            <span className="text-xs font-medium text-amber-500">{t('foods.fat')}</span>
                            <span className="text-xs font-bold">{Math.round(selectedDay.fat)}g</span>
                          </div>
                          <div className="h-1.5 bg-muted/50 rounded-full overflow-hidden">
                            <motion.div
                              className="h-full bg-amber-500 rounded-full origin-left"
                              initial={false}
                              animate={{ scaleX: Math.min(selectedDay.fat / 65, 1) }}
                              transition={{ duration: 0.4, ease: "easeOut" }}
                            />
                          </div>
                        </div>
                        {/* Fiber */}
                        <div>
                          <div className="flex items-center justify-between mb-0.5">
                            <span className="text-xs font-medium text-emerald-500">{t('foods.fiber')}</span>
                            <span className="text-xs font-bold">{Math.round(selectedDay.fiber)}g</span>
                          </div>
                          <div className="h-1.5 bg-muted/50 rounded-full overflow-hidden">
                            <motion.div
                              className="h-full bg-emerald-500 rounded-full origin-left"
                              initial={false}
                              animate={{ scaleX: Math.min(selectedDay.fiber / 30, 1) }}
                              transition={{ duration: 0.4, ease: "easeOut" }}
                            />
                          </div>
                        </div>
                        {/* Sugar */}
                        <div>
                          <div className="flex items-center justify-between mb-0.5">
                            <span className="text-xs font-medium text-pink-400">{t('foods.sugar')}</span>
                            <span className="text-xs font-bold">{Math.round(selectedDay.sugar)}g</span>
                          </div>
                          <div className="h-1.5 bg-muted/50 rounded-full overflow-hidden">
                            <motion.div
                              className="h-full bg-pink-400 rounded-full origin-left"
                              initial={false}
                              animate={{ scaleX: Math.min(selectedDay.sugar / 50, 1) }}
                              transition={{ duration: 0.4, ease: "easeOut" }}
                            />
                          </div>
                        </div>
                        {/* Sodium */}
                        <div>
                          <div className="flex items-center justify-between mb-0.5">
                            <span className="text-xs font-medium text-slate-400">{t('foods.sodium')}</span>
                            <span className="text-xs font-bold">{Math.round(selectedDay.sodium)}mg</span>
                          </div>
                          <div className="h-1.5 bg-muted/50 rounded-full overflow-hidden">
                            <motion.div
                              className="h-full bg-slate-400 rounded-full origin-left"
                              initial={false}
                              animate={{ scaleX: Math.min(selectedDay.sodium / 2300, 1) }}
                              transition={{ duration: 0.4, ease: "easeOut" }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Calorie Target Summary */}
                    {selectedDay.hasLogs && calorieTarget > 0 && (
                      <div className="mt-3 pt-3 border-t border-border/30 flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">
                          {isExceeded ? t('foods.overTarget') : t('foods.remaining')}
                        </span>
                        <span className={cn(
                          "text-sm font-bold",
                          isExceeded ? "text-rose-500" : "text-emerald-500"
                        )}>
                          {isExceeded ? "+" : ""}{Math.round(Math.abs(selectedDay.calories - calorieTarget))} {t('foods.kcal')}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Day Selection Button */}
                  {selectedDate !== selectedDay.date && (
                    <button
                      onClick={() => {
                        onSelectDate(selectedDay.date);
                        onClose();
                      }}
                      className="w-full py-3 rounded-2xl bg-primary/10 border border-primary/20 text-primary text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
                    >
                      <Calendar className="w-4 h-4" />
                      {t('foods.viewThisDay')}
                    </button>
                  )}
                </div>
              ) : (
                <div className="py-12 text-center">
                  <div className="w-14 h-14 rounded-full bg-muted/30 flex items-center justify-center mx-auto mb-4">
                    <History className="w-7 h-7 text-muted-foreground/30" />
                  </div>
                  <p className="text-muted-foreground font-medium">{t('foods.noHistory')}</p>
                </div>
              )}
            </div>

            {/* Bottom spacer for tab bar + safe area */}
            <div className="shrink-0" style={{ height: 'calc(56px + env(safe-area-inset-bottom, 16px))' }} />
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
});

// ═══════════════════════════════════════════════════════════════
// Inline Weekly History - Shows weekly history directly on the page
// ═══════════════════════════════════════════════════════════════

const InlineWeeklyHistory = React.memo(function InlineWeeklyHistory({
  weeklyHistory,
  calorieTarget,
  selectedDate,
  onSelectDate,
  isLoading,
  t,
}: {
  weeklyHistory: DayHistory[];
  calorieTarget: number;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  isLoading?: boolean;
  t: (key: string) => string;
}) {
  if (isLoading) {
    return (
      <div className="px-4 py-4">
        <div className="flex items-center gap-2 mb-4">
          <History className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm font-medium">{t('foods.weeklyHistory')}</span>
        </div>
        <div className="flex items-center justify-center py-8">
          <div className="w-8 h-8 border-2 border-muted-foreground border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 py-4">
      {/* Header */}
      <div className="flex items-center gap-2 mb-4">
        <History className="w-4 h-4 text-muted-foreground" />
        <span className="text-sm font-medium">{t('foods.weeklyHistory')}</span>
      </div>

      {/* Day Cards Grid */}
      <div className="space-y-3">
        {weeklyHistory.length === 0 ? (
          <div className="py-8 text-center bg-muted/30 rounded-2xl">
            <History className="w-10 h-10 mx-auto text-muted-foreground/30 mb-3" />
            <p className="text-sm text-muted-foreground">{t('foods.noHistory')}</p>
          </div>
        ) : (
          weeklyHistory.map((day, index) => {
            const progress = calorieTarget > 0 ? Math.min((day.calories / calorieTarget) * 100, 100) : 0;
            const isExceeded = day.calories > calorieTarget;
            const circumference = 2 * Math.PI * 28;
            const strokeDashoffset = circumference - (progress / 100) * circumference;

            return (
              <button
                key={day.date}
                onClick={() => onSelectDate(day.date)}
                className={cn(
                  "w-full p-4 rounded-2xl border transition-all active:scale-[0.98]",
                  day.isSelected
                    ? "bg-primary/10 border-primary/30 shadow-lg shadow-primary/10"
                    : "bg-muted/30 border-border/50 hover:bg-muted/50"
                )}
              >
                <div className="flex items-center gap-4">
                  {/* Progress Ring */}
                  <div className="relative w-14 h-14 shrink-0">
                    <svg className="w-14 h-14 -rotate-90">
                      <circle
                        cx="28"
                        cy="28"
                        r="24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="4"
                        className="text-muted/30"
                      />
                      {day.hasLogs && (
                        <circle
                          cx="28"
                          cy="28"
                          r="24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="4"
                          strokeLinecap="round"
                          className={isExceeded ? "text-rose-500" : "text-emerald-500"}
                          style={{
                            strokeDasharray: circumference,
                            strokeDashoffset,
                          }}
                        />
                      )}
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="text-[10px] font-bold">
                        {day.hasLogs ? `${Math.round(progress)}%` : "—"}
                      </span>
                    </div>
                  </div>

                  {/* Day Info */}
                  <div className="flex-1 text-left">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">
                        {day.isToday ? t('common.today') : day.dayName}
                      </span>
                      {day.isToday && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary/20 text-primary font-medium">
                          {t('foods.now')}
                        </span>
                      )}
                      {day.isSelected && !day.isToday && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary/20 text-primary font-medium">
                          {t('foods.selected')}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground">{day.dayNumber}</span>

                    {/* Macro Pills */}
                    {day.hasLogs && (
                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-500/10 text-rose-500 font-medium">
                          {Math.round(day.protein)}g P
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/10 text-blue-500 font-medium">
                          {Math.round(day.carbs)}g C
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/10 text-amber-500 font-medium">
                          {Math.round(day.fat)}g F
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 font-medium">
                          {Math.round(day.fiber)}g Fi
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-pink-400/10 text-pink-400 font-medium">
                          {Math.round(day.sugar)}g S
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-400/10 text-slate-400 font-medium">
                          {Math.round(day.sodium)}mg Na
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Calories */}
                  <div className="text-right">
                    <div className={cn(
                      "text-lg font-bold",
                      !day.hasLogs && "text-muted-foreground/50",
                      isExceeded && "text-rose-500"
                    )}>
                      {day.hasLogs ? Math.round(day.calories) : "—"}
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      {day.hasLogs ? t('foods.kcal') : t('foods.noLogs')}
                    </div>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
});

// Smart Header with Centered Calorie Ring
// Memoized to prevent re-renders when parent updates
const SmartHeader = React.memo(function SmartHeader({
  calories,
  protein,
  carbs,
  fat,
  fiber,
  sugar,
  sodium,
  t,
}: {
  calories: { current: number; target: number };
  protein: { current: number; target: number };
  carbs: { current: number; target: number };
  fat: { current: number; target: number };
  fiber: { current: number; target: number };
  sugar: { current: number; target: number };
  sodium: { current: number; target: number };
  t: (key: string) => string;
}) {
  const isMobile = useIsMobile();
  const targetCalories = calories.target || 2000; // Fallback to avoid NaN
  const currentCalories = calories.current || 0;
  
  const remaining = targetCalories - currentCalories;
  const progress = (currentCalories / targetCalories) * 100;
  const isExceeded = currentCalories > targetCalories;
  const ringSize = isMobile ? 148 : 160;

  const getInsight = React.useCallback(() => {
    if (isExceeded) {
      return t('foods.insight.overTarget').replace('{amount}', String(Math.round(Math.abs(remaining))));
    }
    if (protein.current >= (protein.target || 165) * 0.8) {
      return t('foods.insight.proteinOnTrack');
    }
    if (protein.current < (protein.target || 165) * 0.5) {
      return t('foods.insight.addProtein');
    }
    return t('foods.insight.keepLogging');
  }, [isExceeded, remaining, protein.current, protein.target, t]);

  return (
    <div className="px-4 pt-6 pb-4">
      {/* Centered Calorie Ring */}
      <div className="flex flex-col items-center mb-6">
        <RingProgress progress={progress} size={ringSize} strokeWidth={12} isExceeded={isExceeded}>
          <div className="text-center">
            <motion.div
              className={cn("text-3xl sm:text-4xl font-bold", isExceeded && "text-rose-500")}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
            >
              {isExceeded ? "+" : ""}{Math.round(Math.abs(remaining))}
            </motion.div>
            <div className="text-xs sm:text-sm text-muted-foreground">
              {isExceeded ? t('foods.overTarget') : t('foods.caloriesLeft')}
            </div>
          </div>
        </RingProgress>
        
        {/* Consumed / Target */}
        <div className="mt-3 text-center">
          <span className={cn("text-2xl font-bold", isExceeded && "text-rose-500")}>
            {Math.round(currentCalories)}
          </span>
          <span className="text-muted-foreground"> / {targetCalories} {t('foods.kcal')}</span>
        </div>
      </div>

      {/* Macros with Full Names */}
      <div className="space-y-3 mb-4">
        <MacroProgressBar
          label={t('foods.protein')}
          current={protein.current}
          target={protein.target}
          color="rose"
          icon={Flame}
        />
        <MacroProgressBar
          label={t('foods.carbohydrates')}
          current={carbs.current}
          target={carbs.target}
          color="blue"
          icon={Zap}
        />
        <MacroProgressBar
          label={t('foods.fat')}
          current={fat.current}
          target={fat.target}
          color="amber"
          icon={Flame}
        />
        <MacroProgressBar
          label={t('foods.fiber') || 'Fiber'}
          current={fiber.current}
          target={fiber.target}
          color="emerald"
          icon={Leaf}
        />
        <MacroProgressBar
          label={t('foods.sugar') || 'Sugar'}
          current={sugar.current}
          target={sugar.target}
          color="orange"
          icon={Activity}
        />
        <MacroProgressBar
          label={t('foods.sodium') || 'Sodium'}
          current={sodium.current}
          target={sodium.target}
          color="sky"
          icon={Shield}
        />
      </div>

      {/* AI Insight */}
      <motion.div
        className={cn(
          "px-4 py-3 rounded-2xl border",
          isExceeded 
            ? "bg-linear-to-r from-rose-500/10 to-red-500/10 border-rose-500/20"
            : "bg-linear-to-r from-emerald-500/10 to-teal-500/10 border-emerald-500/20"
        )}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5 }}
      >
        <div className="flex items-center gap-2">
          <Sparkles className={cn("w-4 h-4", isExceeded ? "text-rose-500" : "text-emerald-500")} />
          <span className="text-sm text-foreground/80">{getInsight()}</span>
        </div>
      </motion.div>
    </div>
  );
});

// Meal Card Component
// Memoized to prevent re-renders in meal lists
const MealCard = React.memo(function MealCard({
  meal,
  isExpanded,
  onToggle,
  onAddFood,
  onEditEntry,
  onDeleteEntry,
  mealLabel,
  canAddFood = true,
  t,
}: {
  meal: MealCardData;
  isExpanded: boolean;
  onToggle: () => void;
  onAddFood: () => void;
  onEditEntry: (entry: MealEntry) => void;
  onDeleteEntry: (entryId: string) => void;
  mealLabel: string;
  canAddFood?: boolean;
  t: (key: string) => string;
}) {
  const config = MEAL_CONFIG_STATIC[meal.type];
  const Icon = config.icon;
  const entryCount = meal.entries.length;

  return (
    <div className="bg-card rounded-3xl border border-border overflow-hidden">
      {/* Header */}
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-4 py-4 flex items-center gap-4 touch-manipulation"
      >
        {/* Icon */}
        <div className={cn(
          "w-12 h-12 rounded-2xl flex items-center justify-center bg-linear-to-br",
          config.color
        )}>
          <Icon className="w-6 h-6 text-foreground/70" />
        </div>

        {/* Info */}
        <div className="flex-1 text-left">
          <div className="flex items-center gap-2">
            <span className="font-semibold">{mealLabel}</span>
            {entryCount > 0 && (
              <Badge variant="secondary" className="text-xs">
                {entryCount} {entryCount === 1 ? t('foods.item') : t('foods.items')}
              </Badge>
            )}
          </div>
          <span className="text-xs text-muted-foreground">{config.time}</span>
        </div>

        {/* Calories */}
        <div className="text-right">
          <div className="text-lg font-bold">{Math.round(meal.totalCalories)}</div>
          <div className="text-xs text-muted-foreground">{t('foods.kcal')}</div>
        </div>

        {/* Expand Icon */}
        <motion.div
          animate={{ rotate: isExpanded ? 180 : 0 }}
          transition={{ duration: 0.2 }}
        >
          <ChevronDown className="w-5 h-5 text-muted-foreground" />
        </motion.div>
      </button>

      {/* Expanded Content */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4">
              {/* Macro Mini Bars */}
              {entryCount > 0 && (
                <div className="mb-4 p-3 rounded-2xl bg-muted/30">
                  <div className="grid grid-cols-3 gap-x-3 gap-y-2">
                    <div className="flex-1">
                      <div className="h-1.5 bg-muted/50 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-rose-500 rounded-full origin-left transition-transform duration-250 ease-out"
                          style={{ transform: `scaleX(${Math.min(meal.totalProtein / 50, 1)})` }}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground mt-1 block">{Math.round(meal.totalProtein)}g P</span>
                    </div>
                    <div className="flex-1">
                      <div className="h-1.5 bg-muted/50 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-500 rounded-full origin-left transition-transform duration-250 ease-out"
                          style={{ transform: `scaleX(${Math.min(meal.totalCarbs / 60, 1)})` }}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground mt-1 block">{Math.round(meal.totalCarbs)}g C</span>
                    </div>
                    <div className="flex-1">
                      <div className="h-1.5 bg-muted/50 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-amber-500 rounded-full origin-left transition-transform duration-250 ease-out"
                          style={{ transform: `scaleX(${Math.min(meal.totalFat / 25, 1)})` }}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground mt-1 block">{Math.round(meal.totalFat)}g F</span>
                    </div>
                    <div className="flex-1">
                      <div className="h-1.5 bg-muted/50 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full origin-left transition-transform duration-250 ease-out"
                          style={{ transform: `scaleX(${Math.min(meal.totalFiber / 10, 1)})` }}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground mt-1 block">{Math.round(meal.totalFiber)}g Fi</span>
                    </div>
                    <div className="flex-1">
                      <div className="h-1.5 bg-muted/50 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-pink-400 rounded-full origin-left transition-transform duration-250 ease-out"
                          style={{ transform: `scaleX(${Math.min(meal.totalSugar / 15, 1)})` }}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground mt-1 block">{Math.round(meal.totalSugar)}g S</span>
                    </div>
                    <div className="flex-1">
                      <div className="h-1.5 bg-muted/50 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-slate-400 rounded-full origin-left transition-transform duration-250 ease-out"
                          style={{ transform: `scaleX(${Math.min(meal.totalSodium / 800, 1)})` }}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground mt-1 block">{Math.round(meal.totalSodium)}mg</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Food Entries */}
              <div className="space-y-2">
                {meal.entries.map((entry) => (
                  <FoodEntryItem
                    key={entry.id}
                    entry={entry}
                    onEditEntry={onEditEntry}
                    onDeleteEntry={onDeleteEntry}
                    t={t}
                  />
                ))}

                {/* Empty State */}
                {entryCount === 0 && (
                  <div className="py-8 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-muted/30 flex items-center justify-center mx-auto mb-3">
                      <Icon className="w-6 h-6 text-muted-foreground" />
                    </div>
                    <p className="text-sm text-muted-foreground">{t('foods.noFoodsLogged')}</p>
                    <p className="text-xs text-muted-foreground mt-1">{t('foods.tapToAdd')}</p>
                  </div>
                )}
              </div>

              {/* Add Button - disabled when viewing past dates */}
              {canAddFood ? (
                <button
                  onClick={onAddFood}
                  className="w-full mt-4 py-3 rounded-2xl border-2 border-dashed border-muted-foreground/20 flex items-center justify-center gap-2 text-muted-foreground hover:border-emerald-500/50 hover:text-emerald-500 transition-colors touch-manipulation"
                >
                  <Plus className="w-5 h-5" />
                  <span className="text-sm font-medium">{t('foods.addFood')}</span>
                </button>
              ) : (
                <div className="w-full mt-4 py-3 rounded-2xl border-2 border-dashed border-muted-foreground/10 flex items-center justify-center gap-2 text-muted-foreground/40">
                  <Calendar className="w-4 h-4" />
                  <span className="text-xs font-medium">{t('foods.viewingHistory') || 'Viewing history'}</span>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

// Food Entry Item with edit/delete buttons
// Memoized to prevent re-renders in food lists
const FoodEntryItem = React.memo(function FoodEntryItem({
  entry,
  onEditEntry,
  onDeleteEntry,
  t,
}: {
  entry: MealEntry;
  onEditEntry: (entry: MealEntry) => void;
  onDeleteEntry: (entryId: string) => void;
  t: (key: string) => string;
}) {
  return (
    <div className="relative bg-muted/30 p-3 rounded-2xl flex items-center gap-3 overflow-hidden">
      {/* Food Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-medium truncate min-w-0">{entry.food.name}</span>
          {entry.food.isVerified && (
            <Shield className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          )}
        </div>
        <div className="flex items-center gap-1.5 mt-2 overflow-x-auto scrollbar-none">
          <span className="text-xs text-muted-foreground shrink-0">{entry.quantity}{entry.food.servingUnit}</span>
          <span className="text-xs font-medium text-rose-500 shrink-0">{Math.round(entry.nutrition.protein)}g P</span>
          <span className="text-xs text-blue-500 shrink-0">{Math.round(entry.nutrition.carbs)}g C</span>
          <span className="text-xs text-amber-500 shrink-0">{Math.round(entry.nutrition.fat)}g F</span>
          {(entry.nutrition.fiber ?? 0) > 0 && <span className="text-xs text-emerald-500 shrink-0">{Math.round(entry.nutrition.fiber!)}g Fi</span>}
          {(entry.nutrition.sugar ?? 0) > 0 && <span className="text-xs text-pink-400 shrink-0">{Math.round(entry.nutrition.sugar!)}g S</span>}
          {(entry.nutrition.sodium ?? 0) > 0 && <span className="text-xs text-slate-400 shrink-0">{Math.round(entry.nutrition.sodium!)}mg Na</span>}
        </div>
      </div>

      {/* Calories */}
      <div className="text-right shrink-0">
        <div className="font-bold">{Math.round(entry.nutrition.calories)}</div>
        <div className="text-xs text-muted-foreground">{t('foods.kcal')}</div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={() => onEditEntry(entry)}
          aria-label="Edit food entry"
          className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center hover:bg-muted/80 transition-colors touch-manipulation"
        >
          <Edit3 className="w-4 h-4 text-muted-foreground" />
        </button>
        <button
          onClick={() => onDeleteEntry(entry.id)}
          aria-label="Delete food entry"
          className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center hover:bg-rose-500/20 hover:text-rose-500 transition-colors touch-manipulation"
        >
          <Trash2 className="w-4 h-4 text-muted-foreground" />
        </button>
      </div>
    </div>
  );
});

// Search Food Sheet
function SearchFoodSheet({
  open,
  onClose,
  onSelectFood,
  mealType,
  onOpenScanner,
  t,
  locale,
}: {
  open: boolean;
  onClose: () => void;
  onSelectFood: (food: Food) => void;
  mealType: MealType;
  onOpenScanner: () => void;
  t: (key: string) => string;
  locale: string;
}) {
  const [query, setQuery] = useState("");
  const [foods, setFoods] = useState<Food[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // Resolve food name in user's locale (name_fr for French, name_ar for Arabic, fallback to name)
  const getLocalizedName = useCallback((food: any): string => {
    if (locale === 'fr' && food.name_fr) return food.name_fr;
    if (locale === 'ar' && food.name_ar) return food.name_ar;
    return food.name;
  }, [locale]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const resultsViewportRef = useRef<HTMLDivElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const autoLoadTriggeredRef = useRef(false);
  const supportsAutoPaging = typeof window !== 'undefined' && 'IntersectionObserver' in window;

  // Reset list state when query or source changes
  useEffect(() => {
    if (!open) return;
    setPage(1);
    setIsLoadingMore(false);
    setIsLoading(false);
    setFoods([]);
    setHasMore(false);
    setFetchError(null);
    autoLoadTriggeredRef.current = false;
  }, [open, query, mealType, locale]);

  // Fetch foods from API when sheet opens, query changes, or page changes
  useEffect(() => {
    if (!open) return;
    
    let active = true;
    const fetchFoods = async () => {
      const loadingMore = page > 1;
      if (loadingMore) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }
      setFetchError(null);
      try {
        const params = new URLSearchParams();
        if (query) params.set('q', query);
        params.set('limit', '50');
        params.set('page', String(page));
        
        let url = '';
        if (mealType === 'supplements') {
          url = `/api/supplements?${params.toString()}`;
        } else {
          params.set('excludeSupplements', 'true');
          params.set('locale', locale);
          url = `/api/foods?${params.toString()}`;
        }
        
        const response = await apiFetch(url);
        if (!active) return;
        if (response.ok) {
          const data = await response.json();
          if (!active) return;
          const items = mealType === 'supplements' ? (data.supplements || []) : (data.foods || []);
          const canLoadMore = Boolean(data?.pagination?.hasMore);
          setHasMore(canLoadMore);
          setFoods(prev => loadingMore ? [...prev, ...items] : items);
        } else {

          if (response.status === 401) {
            setFetchError('Sign in required. Please refresh the page.');
          } else {
            setFetchError(`Failed to load (${response.status})`);
          }
          if (!loadingMore) {
            setFoods([]);
          }
          setHasMore(false);
        }
      } catch (err) {
        if (!active) return;
        setFetchError('Network error. Check your connection.');
        if (!loadingMore) {
          setFoods([]);
        }
        setHasMore(false);
      } finally {
        if (!active) return;
        if (loadingMore) {
          setIsLoadingMore(false);
        } else {
          setIsLoading(false);
        }
        autoLoadTriggeredRef.current = false;
      }
    };

    // Debounce search
    const timer = setTimeout(fetchFoods, page === 1 && query ? 300 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [open, query, mealType, page, locale]);

  // Infinite scroll: load next page when sentinel becomes visible in results viewport
  useEffect(() => {
    if (!supportsAutoPaging || !open || !hasMore || isLoading || isLoadingMore) return;

    const sentinel = loadMoreSentinelRef.current;
    const viewport = resultsViewportRef.current;
    if (!sentinel || !viewport) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry?.isIntersecting && !autoLoadTriggeredRef.current) {
          autoLoadTriggeredRef.current = true;
          setPage((prev) => prev + 1);
        }
      },
      {
        root: viewport,
        rootMargin: '120px 0px 120px 0px',
        threshold: 0.01,
      }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [supportsAutoPaging, open, hasMore, isLoading, isLoadingMore, foods.length]);

  const results = foods;

  const handleSelect = (food: Food) => {
    onSelectFood(food);
    onClose();
  };

  const handleLoadMore = () => {
    if (!isLoadingMore && hasMore) {
      setPage((prev) => prev + 1);
    }
  };

  const config = MEAL_CONFIG_STATIC[mealType];

  // ── Scroll lock: prevent background page scrolling when search sheet is open ──
  useEffect(() => {
    if (!open) return;
    
    // Use reference-counted scroll lock with position preservation
    const unlock = lockScrollWithPosition();
    return () => unlock();
  }, [open]);

  // Simple approach: always use 100dvh (dynamic viewport height).
  // 100dvh automatically shrinks when the keyboard opens on Capacitor Android,
  // and expands back when it closes. No visualViewport hacks needed.
  // Using a state key tied to `open` forces React to remount the panel
  // on each open, preventing stale dimensions.

  const sheetContent = (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm"
          />

          {/* Full-height search panel — rendered via portal to ensure it covers the tab bar.
              The tab bar is z-40 and lives outside the main content area.
              Without a portal, stacking contexts can prevent proper z-index layering. */}
          <motion.div
            data-search-sheet-panel
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
            className="fixed inset-x-0 bottom-0 z-[100] bg-background rounded-t-3xl flex flex-col shadow-2xl"
            style={{ top: 'env(safe-area-inset-top, 0px)', height: 'calc(100dvh - env(safe-area-inset-top, 0px))' }}
          >
            {/* Handle */}
            <div className="flex justify-center pt-3 pb-1 shrink-0">
              <div className="w-10 h-1 bg-muted rounded-full" />
            </div>

            {/* Header - with explicit bg to prevent overlay showing through */}
            <div className="px-4 pb-4 shrink-0 bg-background">
              <div className="flex items-center gap-3 mb-4">
                <div className={cn(
                  "w-10 h-10 rounded-xl flex items-center justify-center bg-linear-to-br",
                  config.color
                )}>
                  <config.icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className="text-lg font-bold">{t('foods.addTo').replace('{meal}', (config as any).label)}</h2>
                  <p className="text-xs text-muted-foreground">{config.time}</p>
                </div>
                <button
                  onClick={onClose}
                  type="button"
                  className="w-8 h-8 rounded-full bg-muted/50 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search Input */}
              <div className="flex items-center gap-3 bg-muted/50 rounded-2xl px-4 py-3">
                <Search className="w-5 h-5 text-muted-foreground shrink-0" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={mealType === "supplements" ? t('foods.searchSupplements') : t('foods.searchFoods')}
                  enterKeyHint="search"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="flex-1 bg-transparent outline-none text-base placeholder:text-muted-foreground min-w-0"
                />
                {query && (
                  <button onClick={() => setQuery("")} type="button" aria-label="Clear search" title="Clear search" className="touch-manipulation shrink-0">
                    <X className="w-5 h-5 text-muted-foreground" />
                  </button>
                )}
              </div>
              
              {/* Scan Food with Camera Button */}
              <div className="mt-3">
                <button
                  onClick={() => onOpenScanner()}
                  type="button"
                  className="w-full py-3 px-4 rounded-xl bg-linear-to-r from-emerald-500/10 to-teal-500/10 border border-emerald-500/20 flex items-center justify-center gap-2 text-emerald-600 dark:text-emerald-400 hover:from-emerald-500/20 hover:to-teal-500/20 transition-colors touch-manipulation"
                >
                  <Camera className="w-5 h-5" />
                  <span className="font-medium">{t('foods.scanFood')}</span>
                </button>
              </div>
            </div>

            {/* Results - Scrollable section */}
            <div ref={resultsViewportRef} className="flex-1 px-4 min-h-0 overflow-y-auto overscroll-contain pb-[calc(56px+env(safe-area-inset-bottom,16px))]">
              {isLoading ? (
                <div className="py-12 text-center">
                  <div className="w-8 h-8 border-2 border-muted-foreground border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                  <p className="text-muted-foreground">{t('foods.searching')}</p>
                </div>
              ) : results.length > 0 ? (
                <div className="space-y-2 pb-6">
                  {results.map((food) => (
                    <button
                      key={food.id}
                      onClick={() => handleSelect(food)}
                      className="w-full p-4 rounded-2xl bg-muted/30 flex items-center gap-4 touch-manipulation"
                    >
                      <div className="flex-1 text-left">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{getLocalizedName(food)}</span>
                          {food.isVerified && (
                            <Shield className="w-3.5 h-3.5 text-emerald-500" />
                          )}
                        </div>
                        {food.brand && (
                          <span className="text-xs text-muted-foreground">{food.brand}</span>
                        )}
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          <span className="text-xs text-muted-foreground">{(food.calories ?? 0)} kcal</span>
                          {(food.protein ?? 0) > 0 && (
                            <>
                              <span className="text-xs text-muted-foreground">•</span>
                              <span className="text-xs text-rose-500">{(food.protein ?? 0)}g P</span>
                            </>
                          )}
                          {(food.carbs ?? 0) > 0 && (
                            <>
                              <span className="text-xs text-muted-foreground">•</span>
                              <span className="text-xs text-blue-500">{(food.carbs ?? 0)}g C</span>
                            </>
                          )}
                          {(food.fat ?? 0) > 0 && (
                            <>
                              <span className="text-xs text-muted-foreground">•</span>
                              <span className="text-xs text-amber-500">{(food.fat ?? 0)}g F</span>
                            </>
                          )}
                          {(food.fiber ?? 0) > 0 && (
                            <>
                              <span className="text-xs text-muted-foreground">•</span>
                              <span className="text-xs text-emerald-500">{(food.fiber ?? 0)}g Fi</span>
                            </>
                          )}
                          {(food.sugar ?? 0) > 0 && (
                            <>
                              <span className="text-xs text-muted-foreground">•</span>
                              <span className="text-xs text-pink-400">{(food.sugar ?? 0)}g S</span>
                            </>
                          )}
                          {(food.sodium ?? 0) > 0 && (
                            <>
                              <span className="text-xs text-muted-foreground">•</span>
                              <span className="text-xs text-slate-400">{(food.sodium ?? 0)}mg Na</span>
                            </>
                          )}
                        </div>
                      </div>
                      <ArrowRight className="w-5 h-5 text-muted-foreground" />
                    </button>
                  ))}
                  {hasMore && supportsAutoPaging && (
                    <div ref={loadMoreSentinelRef} className="h-2 w-full" aria-hidden="true" />
                  )}
                  {hasMore && !supportsAutoPaging && (
                    <div className="pt-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full"
                        disabled={isLoadingMore}
                        onClick={handleLoadMore}
                      >
                        {isLoadingMore ? t('foods.loadingMore') : t('foods.loadMore')}
                      </Button>
                    </div>
                  )}
                  {isLoadingMore && (
                    <div className="py-3 text-center text-sm text-muted-foreground">
                      {t('foods.loadingMore')}
                    </div>
                  )}
                </div>
              ) : fetchError ? (
                <div className="py-12 text-center">
                  <AlertCircle className="w-12 h-12 mx-auto text-red-400 mb-4" />
                  <p className="text-red-500 font-medium">{fetchError}</p>
                  <button
                    onClick={() => { setFetchError(null); setQuery(q => q + ''); }}
                    className="mt-3 text-sm text-primary underline"
                  >
                    {t('common.retry')}
                  </button>
                </div>
              ) : (
                <div className="py-12 text-center">
                  <Search className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">{t('foods.noItemsFound')}</p>
                  <p className="text-xs text-muted-foreground mt-2">{t('foods.tryDifferentSearch')}</p>
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );

  // Render via portal to document.body to bypass any parent stacking context
  // that would prevent the search sheet from covering the tab bar (z-40).
  if (typeof window === 'undefined' || !open) return null;
  return createPortal(sheetContent, document.body);
}

// Quick Add Dialog - NO MEAL SELECTOR, meal is pre-determined
function QuickAddDialog({
  open,
  onClose,
  food,
  mealType,
  onConfirm,
  t,
  locale,
}: {
  open: boolean;
  onClose: () => void;
  food: Food | null;
  mealType: MealType;
  onConfirm: (food: Food, quantity: number, meal: MealType) => Promise<void>;
  t: (key: string) => string;
  locale: string;
}) {
  const [quantity, setQuantity] = useState(food?.servingSize ?? 100);
  const [isAdding, setIsAdding] = useState(false);

  // Reset quantity when food changes
  React.useEffect(() => {
    if (food) {
      setQuantity(food.servingSize);
    }
  }, [food]);

  if (!food) return null;

  // Resolve food name in user's locale
  const localizedName = (locale === 'fr' && (food as any).name_fr) ? (food as any).name_fr
    : (locale === 'ar' && (food as any).name_ar) ? (food as any).name_ar
    : food.name;

  const isSupplement = mealType === 'supplements';
  const ratio = portionRatio(quantity, food.loggedPortion ?? (isSupplement ? food.servingSize || 1 : 100));

  const nutrition = {
    calories: Math.round((food.calories ?? 0) * ratio),
    protein: Math.round((food.protein ?? 0) * ratio),
    carbs: Math.round((food.carbs ?? 0) * ratio),
    fat: Math.round((food.fat ?? 0) * ratio),
    fiber: Math.round((food.fiber ?? 0) * ratio),
    sugar: Math.round((food.sugar ?? 0) * ratio),
    sodium: Math.round((food.sodium ?? 0) * ratio),
  };

  const config = MEAL_CONFIG_STATIC[mealType];

  const handleConfirm = async () => {
    if (isAdding || !ratio) return;
    setIsAdding(true);
    try {
      await onConfirm(food, quantity, mealType);
    } catch {
      toast({ title: 'Could not save food. Please try again.', variant: 'destructive' });
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="rounded-3xl max-w-[90vw]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {localizedName}
            {food.isVerified && <Shield className="w-4 h-4 text-emerald-500" />}
          </DialogTitle>
          <DialogDescription>
            {food.brand || t('foods.generic')} • {food.calories} {t('foods.kcal')} {food.loggedPortion ? '/ ' + food.loggedPortion + food.servingUnit : isSupplement ? t('foods.perServing') : '/ 100g'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Meal Type Display - NOT editable */}
          <div className="p-3 rounded-xl bg-muted/50 flex items-center gap-3">
            <div className={cn(
              "w-10 h-10 rounded-xl flex items-center justify-center bg-linear-to-br",
              config.color
            )}>
              <config.icon className="w-5 h-5" />
            </div>
            <div>
              <p className="font-medium">{t('foods.addingTo').replace('{meal}', (config as any).label)}</p>
              <p className="text-xs text-muted-foreground">{config.time}</p>
            </div>
          </div>

          {/* Quantity - Free Input */}
          <div>
            <span className="text-sm font-medium mb-2 block">{t('foods.amount')}</span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setQuantity(Math.max(1, quantity - (isSupplement ? 1 : 10)))}
                aria-label={`Decrease quantity by ${isSupplement ? 1 : 10}`}
                className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center touch-manipulation"
              >
                <Minus className="w-5 h-5" />
              </button>
              <input
                type="number"
                value={quantity || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  // Handle empty input or just "0"
                  if (val === '' || val === '0') {
                    setQuantity(0);
                    return;
                  }
                  // Parse and strip leading zeros by converting to number
                  const num = Number(val);
                  setQuantity(isNaN(num) ? 0 : Math.max(0, num));
                }}
                onFocus={(e) => {
                  // Select all text on focus so user can easily replace
                  e.target.select();
                }}
                aria-label={isSupplement ? "Number of servings" : "Quantity in grams"}
                className="w-24 h-10 text-center text-lg font-bold bg-muted rounded-xl border-none outline-none"
                min="0"
                step="any"
              />
              <button
                onClick={() => setQuantity(quantity + (isSupplement ? 1 : 10))}
                aria-label="Increase quantity by 10"
                className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center touch-manipulation"
              >
                <Plus className="w-5 h-5" />
              </button>
              <span className="text-muted-foreground">{food.servingUnit}</span>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              {t('foods.typicalServing')} {food.servingSize}{food.servingUnit}
            </p>
          </div>

          {/* Nutrition Preview */}
          <div className="p-4 rounded-2xl bg-muted/50">
            <span className="text-xs text-muted-foreground block mb-3">{t('foods.nutritionPreview')}</span>
            <div className="grid grid-cols-4 gap-2 text-center mb-2">
              <div>
                <div className="text-xl font-bold">{nutrition.calories}</div>
                <div className="text-xs text-muted-foreground">{t('foods.kcal')}</div>
              </div>
              <div>
                <div className="text-xl font-bold text-rose-500">{nutrition.protein}g</div>
                <div className="text-xs text-muted-foreground">{t('foods.protein')}</div>
              </div>
              <div>
                <div className="text-xl font-bold text-blue-500">{nutrition.carbs}g</div>
                <div className="text-xs text-muted-foreground">{t('foods.carbs')}</div>
              </div>
              <div>
                <div className="text-xl font-bold text-amber-500">{nutrition.fat}g</div>
                <div className="text-xs text-muted-foreground">{t('foods.fat')}</div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-sm font-bold text-emerald-500">{nutrition.fiber}g</div>
                <div className="text-xs text-muted-foreground">{t('foods.fiber')}</div>
              </div>
              <div>
                <div className="text-sm font-bold text-pink-400">{nutrition.sugar}g</div>
                <div className="text-xs text-muted-foreground">{t('foods.sugar')}</div>
              </div>
              <div>
                <div className="text-sm font-bold text-slate-400">{nutrition.sodium}mg</div>
                <div className="text-xs text-muted-foreground">{t('foods.sodium')}</div>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={isAdding}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={isAdding || !ratio}
            className="bg-emerald-500 hover:bg-emerald-600"
          >
            {isAdding ? (
              <span className="flex items-center gap-2">
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                {t('foods.adding')}
              </span>
            ) : (
              <>
                <Plus className="w-4 h-4 mr-2" />
                {t('foods.addQuantity').replace('{quantity}', String(quantity)).replace('{unit}', food.servingUnit)}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Note: Foods are now fetched from the real /api/foods endpoint
// No mock data - all data comes from the database

// ============================================
// Main Foods Page Component
// ============================================

export function FoodsPage() {
  // Translation
  const { t, locale } = useLocale();
  
  // Get meal config with translations - must be before callbacks that use it
  const mealConfig = useMemo(() => getMealConfig(t as any), [t]);

  // State
  // Auto-select the current meal period based on time of day
  const getDefaultMeal = useCallback((): MealType => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 11) return "breakfast";
    if (hour >= 11 && hour < 15) return "lunch";
    if (hour >= 17 && hour < 21) return "dinner";
    return "snack";
  }, []);

  const [expandedMeal, setExpandedMeal] = useState<MealType | null>(getDefaultMeal());
  const [searchSheetOpen, setSearchSheetOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [selectedFood, setSelectedFood] = useState<Food | null>(null);
  const [selectedMealType, setSelectedMealType] = useState<MealType>(getDefaultMeal());
  const [photoScannerOpen, setPhotoScannerOpen] = useState(false);
  const [unifiedScannerOpen, setUnifiedScannerOpen] = useState(false);
  const [scannedFood, setScannedFood] = useState<ScannedFood | null>(null);
  const [scannedFoodQuickAddOpen, setScannedFoodQuickAddOpen] = useState(false);
  const [historySheetOpen, setHistorySheetOpen] = useState(false);
  const [weeklyHistory, setWeeklyHistory] = useState<DayHistory[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Global Context - All data is synced across all pages
  const {
    nutrition,
    foodLogEntries,
    hydration,
    hydrationSyncing,
    workoutSummary,
    addFoodEntry,
    updateFoodEntry,
    deleteFoodEntry,
    addWater,
    removeLastWater,
    clearAllWater,
    updateWaterTarget,
    refreshAll,
    selectedFoodDate,
    setSelectedFoodDate,
    goToToday,
  } = useApp();

  const toLocalDateStr = localFoodDay;
  const isViewingToday = selectedFoodDate === localFoodDay();

  // Supplement logs state - fetched from separate supplements table
  const [supplementLogs, setSupplementLogs] = useState<MealEntry[]>([]);
  const [supplementsLoading, setSupplementsLoading] = useState(false);
  
  const supplementRequest = useRef(0);
  const currentDay = useRef(selectedFoodDate);
  const fetchSupplementLogs = useCallback(async () => {
    if (currentDay.current !== selectedFoodDate) return;
    const request = ++supplementRequest.current;
    setSupplementsLoading(true);
    try {
      const response = await apiFetch(supplementRange(selectedFoodDate));
      if (!response.ok) throw new Error('Supplement request failed');
      const data = await response.json();
      if (request === supplementRequest.current) {
        setSupplementLogs(mapSupplementLogEntries(data.entries).filter(e => localFoodDay(e.loggedAt) === selectedFoodDate));
      }
    } catch {
      if (request === supplementRequest.current) toast({ title: 'Could not load supplements', variant: 'destructive' });
    } finally {
      if (request === supplementRequest.current) setSupplementsLoading(false);
    }
  }, [selectedFoodDate]);

  // Dispatch custom event so page.tsx can hide the bottom nav during scanning
  useEffect(() => {
    const isScanning = unifiedScannerOpen || photoScannerOpen;
    window.dispatchEvent(new CustomEvent('food-scanner-state-changed', { detail: { active: isScanning } }));
  }, [unifiedScannerOpen, photoScannerOpen]);

  // Fetch supplement logs when date changes
  useEffect(() => {
    currentDay.current = selectedFoodDate;
    setSupplementLogs([]);
    void fetchSupplementLogs();
    return () => { supplementRequest.current++; };
  }, [fetchSupplementLogs, selectedFoodDate]);

  // Compute today's macros from foodLogEntries + supplementLogs for instant optimistic display.
  // This runs synchronously on every render — no effects, no timing issues.
  const todayMacrosFromEntries = useMemo(() => {
    let calories = 0, protein = 0, carbs = 0, fat = 0;
    for (const e of foodLogEntries) {
      calories += e.calories || 0;
      protein += e.protein || 0;
      carbs += e.carbs || 0;
      fat += e.fat || 0;
    }
    // Include supplement macros
    for (const s of supplementLogs) {
      calories += s.nutrition?.calories || 0;
      protein += s.nutrition?.protein || 0;
      carbs += s.nutrition?.carbs || 0;
      fat += s.nutrition?.fat || 0;
    }
    return { calories, protein, carbs, fat, hasLogs: foodLogEntries.length > 0 || supplementLogs.length > 0 };
  }, [foodLogEntries, supplementLogs]);

  // Synchronously merge API-fetched weekly data with live foodLogEntries for today
  // AND update isSelected flags based on current selectedFoodDate.
  // This guarantees today's macros are always instant (0ms delay), while other
  // days use the API-fetched data. No effects, no debouncing, no race conditions.
  const displayWeeklyHistory = useMemo(() => {
    if (weeklyHistory.length === 0) return weeklyHistory;
    const todayStr = toLocalDateStr(new Date());
    const todayIdx = weeklyHistory.findIndex(d => d.isToday);

    // Patch isSelected on every day + patch today's macros if viewing today
    let needsPatch = false;
    const patched = weeklyHistory.map((day, idx) => {
      let updated = { ...day, isSelected: day.date === selectedFoodDate };

      // Merge live macros for today
      if (idx === todayIdx && selectedFoodDate === todayStr) {
        if (day.calories !== todayMacrosFromEntries.calories ||
            day.protein !== todayMacrosFromEntries.protein ||
            day.carbs !== todayMacrosFromEntries.carbs ||
            day.fat !== todayMacrosFromEntries.fat ||
            day.hasLogs !== todayMacrosFromEntries.hasLogs) {
          updated = {
            ...updated,
            calories: todayMacrosFromEntries.calories,
            protein: todayMacrosFromEntries.protein,
            carbs: todayMacrosFromEntries.carbs,
            fat: todayMacrosFromEntries.fat,
            hasLogs: todayMacrosFromEntries.hasLogs,
          };
          needsPatch = true;
        }
      }

      if (updated.isSelected !== day.isSelected) needsPatch = true;
      return updated;
    });

    return needsPatch ? patched : weeklyHistory;
  }, [weeklyHistory, todayMacrosFromEntries, selectedFoodDate, toLocalDateStr]);

  // Fetch weekly history for history sheet and inline history
  // Uses a single date-range API call instead of 7 sequential calls.
  // All dates are computed in LOCAL timezone to match selectedFoodDate.
  // Refetches on dataVersion change (realtime events) for past days' accuracy.
  const historyRequest = useRef(0);
  const fetchWeeklyHistory = useCallback(async () => {
    const request = ++historyRequest.current;
    setHistoryLoading(true);
    try {
      const today = new Date();
      const todayStr = toLocalDateStr(today);

      // Compute 7 local dates for the current week (Monday → Sunday)
      const localDates: string[] = [];
      const currentDayOfWeek = today.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
      const mondayOffset = currentDayOfWeek === 0 ? -6 : 1 - currentDayOfWeek; // Days to Monday
      const monday = new Date(today);
      monday.setDate(today.getDate() + mondayOffset);
      for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        localDates.push(toLocalDateStr(d));
      }

      // Use WIDE UTC range (±1 day padding) to cover timezone edge cases.
      // Entries near midnight local time may have UTC timestamps on the adjacent day.
      const padStart = new Date(today);
      padStart.setDate(today.getDate() - 8); // 6 days ago - 2 days buffer
      const padEnd = new Date(today);
      padEnd.setDate(today.getDate() + 2); // +2 days buffer
      const apiStartDate = padStart.toISOString().split('T')[0];
      const apiEndDate = padEnd.toISOString().split('T')[0];

      // Fetch food logs and supplement logs in parallel
      const [foodRes, suppRes] = await Promise.all([
        apiFetch(`/api/food-logs?startDate=${apiStartDate}&endDate=${apiEndDate}`),
        apiFetch(`/api/supplement-log?startDate=${apiStartDate}&endDate=${apiEndDate}`),
      ]);

      if (!foodRes.ok) throw new Error(`HTTP ${foodRes.status}`);
      const data = await foodRes.json();
      const allEntries = data.data || data.entries || [];

      // Parse supplement logs (non-blocking — if it fails, we still show food data)
      let suppEntries: any[] = [];
      if (suppRes.ok) {
        try {
          const suppData = await suppRes.json();
          suppEntries = suppData.entries || [];
        } catch { /* ignore parse error */ }
      }

      // Group entries by LOCAL date (not UTC!) to match selectedFoodDate
      const dailyTotals: Record<string, { calories: number; protein: number; carbs: number; fat: number; fiber: number; sugar: number; sodium: number; count: number }> = {};
      for (const entry of allEntries) {
        let entryDate: string;
        if (entry.logged_at) {
          // Convert ISO timestamp to LOCAL date string
          entryDate = toLocalDateStr(new Date(entry.logged_at));
        } else if (entry.date) {
          // Fallback: if already a date string, use as-is
          entryDate = String(entry.date).substring(0, 10);
        } else {
          continue;
        }
        if (!dailyTotals[entryDate]) {
          dailyTotals[entryDate] = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0, count: 0 };
        }
        const dayTotals = dailyTotals[entryDate];
        dayTotals.calories += (entry as any).calories || 0;
        dayTotals.protein += (entry as any).protein || 0;
        dayTotals.carbs += (entry as any).carbs || 0;
        dayTotals.fat += (entry as any).fat || 0;
        dayTotals.fiber += (entry as any).fiber || 0;
        dayTotals.sugar += (entry as any).sugar || 0;
        dayTotals.sodium += (entry as any).sodium || 0;
        dayTotals.count += 1;
      }

      // Merge supplement macros into the same daily totals
      for (const supp of suppEntries) {
        let entryDate: string;
        if (supp.logged_at) {
          entryDate = toLocalDateStr(new Date(supp.logged_at));
        } else if (supp.date) {
          entryDate = String(supp.date).substring(0, 10);
        } else {
          continue;
        }
        if (!dailyTotals[entryDate]) {
          dailyTotals[entryDate] = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0, count: 0 };
        }
        const dayTotals = dailyTotals[entryDate];
        dayTotals.calories += supp.calories || 0;
        dayTotals.protein += supp.protein || 0;
        dayTotals.carbs += supp.carbs || 0;
        dayTotals.fat += supp.fat || 0;
        dayTotals.count += 1;
      }

      // Build DayHistory array using LOCAL dates
      // Use Intl.DateTimeFormat for locale-aware day and month names
      const bcp47 = locale === 'fr' ? 'fr-FR' : locale === 'ar' ? 'ar-SA' : 'en-US';
      const dayFormatter = new Intl.DateTimeFormat(bcp47, { weekday: 'long' });
      const monthDayFormatter = new Intl.DateTimeFormat(bcp47, { month: 'short', day: 'numeric' });
      const days: DayHistory[] = [];

      for (let i = 0; i < 7; i++) {
        const dateStr = localDates[i];
        // Parse local date at noon to avoid DST midnight edge cases
        const dateObj = new Date(dateStr + 'T12:00:00');
        const totals = dailyTotals[dateStr];

        days.push({
          date: dateStr,
          dayName: dayFormatter.format(dateObj),
          dayNumber: monthDayFormatter.format(dateObj),
          calories: totals?.calories || 0,
          protein: totals?.protein || 0,
          carbs: totals?.carbs || 0,
          fat: totals?.fat || 0,
          fiber: totals?.fiber || 0,
          sugar: totals?.sugar || 0,
          sodium: totals?.sodium || 0,
          hasLogs: (totals?.count || 0) > 0,
          isToday: dateStr === todayStr,
          isSelected: false, // Computed dynamically at render time
        });
      }

      if (request === historyRequest.current) setWeeklyHistory(days);
    } catch (err) {
    } finally {
      if (request === historyRequest.current) setHistoryLoading(false);
    }
  }, [toLocalDateStr, locale]);

  // Fetch weekly history on mount
  useEffect(() => {
    fetchWeeklyHistory();
  }, [fetchWeeklyHistory]);

  // Refetch weekly history when the history sheet opens to ensure fresh data
  useEffect(() => {
    if (historySheetOpen) {
      fetchWeeklyHistory();
    }
  }, [historySheetOpen, fetchWeeklyHistory]);
  
  // Track editing state
  const [editingEntry, setEditingEntry] = useState<MealEntry | null>(null);
  
  // Calculate workout-based protein recommendation
  const workoutProteinRecommendation = useMemo(() => {
    if (!workoutSummary || workoutSummary.workoutCount === 0) return null;
    // Recommend additional protein based on calories burned
    const additionalProtein = Math.round(20 + (workoutSummary.totalCalories * 0.03));
    return {
      additionalProtein,
      reason: workoutSummary.totalCalories > 300 
        ? t('foods.postWorkoutRecovery') 
        : t('foods.supportTraining')
    };
  }, [workoutSummary, t]);

  // Transform entries into meal structure
  const meals: MealCardData[] = useMemo(() => {
    const mealMap = new Map<MealType, MealEntry[]>();

    // Initialize all meals
    (["breakfast", "lunch", "dinner", "snack", "supplements"] as MealType[]).forEach(type => {
      mealMap.set(type, []);
    });

    // Group entries by meal (excluding supplements - they come from supplement_logs table)
    foodLogEntries.forEach(entry => {
      // Skip supplements - they're handled separately
      if (entry.source === 'supplements') return;
      
      // Use mealType field for grouping, fallback to snack if not set
      const mealType = (entry.mealType as MealType) || "snack";
      const entriesForMeal = mealMap.get(mealType) || [];

      // Extract food name from rationale if food relation is null
      let foodName = entry.food?.name;
      if (!foodName && entry.rationale?.startsWith('Food: ')) {
        foodName = entry.rationale.replace('Food: ', '');
      }
      // Fix: Use stored foodName if relation is broken, prevent "Unknown Food"
      foodName = foodName || entry.foodName || t('foods.unknownFood');

      const food: Food = {
        id: entry.foodId || "unknown",
        name: foodName,
        calories: (entry as any).calories,
        protein: (entry as any).protein,
        carbs: (entry as any).carbs,
        fat: (entry as any).fat,
        fiber: (entry as any).fiber,
        sugar: (entry as any).sugar,
        sodium: (entry as any).sodium,
        servingSize: 100,
        servingUnit: entry.unit,
        isVerified: true,
        tags: [],
        confidence: 0.9,
      };

      entriesForMeal.push({
        id: entry.id,
        food,
        quantity: entry.quantity,
        loggedAt: new Date(entry.loggedAt),
        nutrition: {
          calories: (entry as any).calories,
          protein: (entry as any).protein,
          carbs: (entry as any).carbs,
          fat: (entry as any).fat,
          fiber: (entry as any).fiber,
          sugar: (entry as any).sugar,
          sodium: (entry as any).sodium,
        },
      });

      mealMap.set(mealType, entriesForMeal);
    });

    // Add supplement logs from the separate supplements table
    mealMap.set('supplements', supplementLogs);

    // Convert to array with totals
    return (["breakfast", "lunch", "dinner", "snack", "supplements"] as MealType[]).map(type => {
      const entriesForMeal = mealMap.get(type) || [];
      return {
        type,
        entries: entriesForMeal,
        totalCalories: entriesForMeal.reduce((sum, e) => sum + e.nutrition.calories, 0),
        totalProtein: entriesForMeal.reduce((sum, e) => sum + e.nutrition.protein, 0),
        totalCarbs: entriesForMeal.reduce((sum, e) => sum + e.nutrition.carbs, 0),
        totalFat: entriesForMeal.reduce((sum, e) => sum + e.nutrition.fat, 0),
        totalFiber: entriesForMeal.reduce((sum, e) => sum + (e.nutrition.fiber || 0), 0),
        totalSugar: entriesForMeal.reduce((sum, e) => sum + (e.nutrition.sugar || 0), 0),
        totalSodium: entriesForMeal.reduce((sum, e) => sum + (e.nutrition.sodium || 0), 0),
      };
    });
  }, [foodLogEntries, supplementLogs, t]);

  // Handlers
  const handleFoodSelect = useCallback((food: Food) => {
    if (!isViewingToday) return; // Food can only be added for today
    setSelectedFood(food);
    setQuickAddOpen(true);
  }, [isViewingToday]);

  const handleConfirmAdd = useCallback(async (food: Food, quantity: number, meal: MealType) => {
    if (!isViewingToday && !editingEntry) return;
    // Calculate nutrition values
    const isSupplement = meal === 'supplements';
    const ratio = portionRatio(quantity, food.loggedPortion ?? (isSupplement ? food.servingSize || 1 : 100));

    const newCalories = (food.calories * ratio);
    const newProtein = (food.protein * ratio);
    const newCarbs = (food.carbs * ratio);
    const newFat = (food.fat * ratio);
    const newFiber = (food.fiber || 0) * ratio;
    const newSugar = (food.sugar || 0) * ratio;
    const newSodium = (food.sodium || 0) * ratio;

    // Determine the source - if food.source is 'global', pass that to avoid FK constraint issues
    // Otherwise use 'manual' for user-created foods
    const foodSource = food.source || 'manual';

    // Handle supplements separately - use the supplements table
    if (meal === 'supplements') {
      // Build the new entry shape for optimistic update
      const newSuppEntry: MealEntry = {
        id: editingEntry?.id || `temp-supp-${Date.now()}`,
        food: {
          id: food.id,
          name: food.name,
          calories: food.calories,
          protein: food.protein,
          carbs: food.carbs,
          fat: food.fat,
          servingSize: food.servingSize || 1,
          servingUnit: food.servingUnit || 'serving',
          isVerified: true,
          tags: ['supplement'],
          confidence: 0.9,
          source: 'supplements' as const,
        },
        quantity,
        loggedAt: new Date(),
        nutrition: {
          calories: newCalories,
          protein: newProtein,
          carbs: newCarbs,
          fat: newFat,
        },
      };

      // Optimistic update: immediately update local supplementLogs
      if (editingEntry) {
        setSupplementLogs(prev => prev.map(e => e.id === editingEntry.id ? newSuppEntry : e));
      } else {
        setSupplementLogs(prev => [newSuppEntry, ...prev]);
      }

      try {
        if (editingEntry) {
          // Update existing supplement log
          const response = await apiFetch('/api/supplement-log', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: editingEntry.id,
              supplementName: food.name,
              quantity,
              unit: food.servingUnit,
              calories: newCalories,
              protein: newProtein,
              carbs: newCarbs,
              fat: newFat,
            }),
          });
          if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.error || 'Failed to update supplement');
          }
        } else {
          // Add new supplement log
          const response = await apiFetch('/api/supplement-log', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              supplementId: food.source === 'supplements' ? food.id : null,
              supplementName: food.name,
              quantity,
              unit: food.servingUnit || 'serving',
              calories: newCalories,
              protein: newProtein,
              carbs: newCarbs,
              fat: newFat,
            }),
          });
          if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.error || 'Failed to add supplement');
          }
        }
        
        // Refresh supplement logs using shared fetch
        await fetchSupplementLogs();
        // Refresh nutrition totals so the header ring includes supplements
        refreshAll();
        
        setEditingEntry(null);
        toast({ title: editingEntry ? t('foods.supplementUpdated') : t('foods.supplementLogged'), description: `${food.name} — ${Math.round(newCalories)} ${t('foods.kcal')}` });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unknown error';
        // Revert optimistic update on failure
        if (!editingEntry) {
          setSupplementLogs(prev => prev.filter(e => e.id !== newSuppEntry.id));
        } else {
          await fetchSupplementLogs();
        }
        toast({ title: 'Error', description: msg, variant: 'destructive' });
        return;
      }
    } else {
      // Regular food handling
      // FIX: Only pass foodId if the food is from the user's local foods table
      // Global foods have IDs that don't exist in the foods table, causing FK constraint violations
      const actualFoodId = food.source === 'local' ? food.id : null;
      
      // Check if we're editing an existing entry
      if (editingEntry) {
        await updateFoodEntry(editingEntry.id, {
          foodName: food.name,
          quantity,
          unit: food.servingUnit,
          calories: newCalories,
          protein: newProtein,
          carbs: newCarbs,
          fat: newFat,
          fiber: newFiber,
          sugar: newSugar,
          sodium: newSodium,
          mealType: meal,
        });
        setEditingEntry(null);
      } else {
        // Add new entry - nutrition is updated automatically by the context
        await addFoodEntry({
          foodId: actualFoodId,
          foodName: food.name,
          quantity,
          unit: food.servingUnit,
          calories: newCalories,
          protein: newProtein,
          carbs: newCarbs,
          fat: newFat,
          fiber: newFiber,
          sugar: newSugar,
          sodium: newSodium,
          source: foodSource,
          mealType: meal,
        });
      }
    }
    
    setQuickAddOpen(false);
    setEditingEntry(null);
    setSelectedFood(null);
    // Reopen search sheet for quick multi-add workflow
    if (!editingEntry) setSearchSheetOpen(true);
  }, [addFoodEntry, updateFoodEntry, editingEntry, fetchSupplementLogs, refreshAll, t, isViewingToday]);

  const handleDeleteEntry = useCallback(async (entryId: string, mealType?: MealType) => {
    // If it's a supplement, delete from supplement-log API
    if (mealType === 'supplements' || supplementLogs.find(e => e.id === entryId)?.food?.source === 'supplements') {
      // Optimistic update: remove from local state immediately
      setSupplementLogs(prev => prev.filter(e => e.id !== entryId));
      try {
        const response = await apiFetch(`/api/supplement-log?id=${entryId}`, {
          method: 'DELETE',
        });
        if (!response.ok) {

          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.error || 'Failed to delete supplement');
        }
        // Refresh nutrition totals so the header ring includes supplements
        refreshAll();
        toast({ title: t('foods.supplementRemoved') });
      } catch (err) {
        await fetchSupplementLogs();
        const msg = err instanceof Error ? err.message : 'Unknown error';
        toast({ title: 'Error', description: msg, variant: 'destructive' });
      }
    } else {
      // Delete regular food entry
      try {
        await deleteFoodEntry(entryId);
      } catch {
        toast({ title: 'Could not delete food. Please try again.', variant: 'destructive' });
      }
    }
  }, [deleteFoodEntry, fetchSupplementLogs, refreshAll, supplementLogs, t]);

  const handleEditEntry = useCallback((entry: MealEntry, mealType: MealType) => {
    setEditingEntry(entry);

    setSelectedFood({ ...entry.food, servingSize: entry.quantity, loggedPortion: entry.quantity });

    setSelectedMealType(mealType);
    setQuickAddOpen(true);
  }, []);

  const handleAddToMeal = useCallback((mealType: MealType) => {
    if (!isViewingToday) return; // Food can only be added for today
    setSelectedMealType(mealType);
    setSearchSheetOpen(true);
  }, [isViewingToday]);

  const saveScannedSupplement = useCallback(async (item: {
    name: string; calories: number; protein: number; carbs: number; fat: number;
  }, quantity: number, unit: string) => {
    const response = await apiFetch('/api/supplement-log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        supplementName: item.name, quantity, unit, calories: item.calories,
        protein: item.protein, carbs: item.carbs, fat: item.fat,
      }),
    });
    if (!response.ok) throw new Error('Supplement save failed');
    await fetchSupplementLogs();
    refreshAll();
  }, [fetchSupplementLogs, refreshAll]);

  // Handle food photo scan result - Add directly to meal section (NOT to global_foods database)
  const handleFoodPhotoScan = useCallback(async (analyzedFood: AnalyzedFood, mealType: MealType) => {
    if (!isViewingToday) return; // Food can only be added for today
    // Defense-in-depth: block low-confidence detections and unidentified foods
    const isUnidentified = /unknown|unidentified|could not identify|not recognizable|cannot determine/i.test(analyzedFood.name)
    if (analyzedFood.confidence < 0.5 || isUnidentified) {
      toast({
        title: t('foods.cannotAddUnidentified'),
        description: t('foods.cannotAddUnidentifiedDesc'),
        variant: "destructive",
      });
      return;
    }

    try {
      if (mealType === 'supplements') {
        await saveScannedSupplement(analyzedFood, analyzedFood.servingSize, analyzedFood.servingUnit);
      } else {
        await addFoodEntry({
          foodId: undefined,
          foodName: analyzedFood.name,
          quantity: analyzedFood.servingSize,
          unit: analyzedFood.servingUnit,
          calories: analyzedFood.calories,
          protein: analyzedFood.protein,
          carbs: analyzedFood.carbs,
          fat: analyzedFood.fat,
          fiber: analyzedFood.fiber || 0,
          sugar: analyzedFood.sugar || 0,
          sodium: analyzedFood.sodium || 0,
          source: 'photo',
          mealType,
        });
      }
    } catch {
      toast({ title: 'Could not save food. Please try again.', variant: 'destructive' });
      return;
    }
    // Close scanner
    setPhotoScannerOpen(false);
    
    toast({
      title: `Added to ${mealConfig[mealType].label}`,
      description: `${analyzedFood.name} - ${analyzedFood.calories} kcal`,
    });
  }, [addFoodEntry, mealConfig, t, isViewingToday, saveScannedSupplement]);

  // Handle barcode scan result - Open quick add dialog
  const handleBarcodeScan = useCallback((food: ScannedFood) => {
    setScannedFood(food);
    setScannedFoodQuickAddOpen(true);
  }, []);

  // Handle barcode scan confirmation - Add to meal
  const handleBarcodeScanConfirm = useCallback(async (food: ScannedFood, quantity: number, mealType: MealType) => {
    if (!isViewingToday) return; // Food can only be added for today
    if (mealType === 'supplements') {
      await saveScannedSupplement(food, quantity, 'g');
    } else {
      // Barcode IDs do not reference the user-owned foods table.
      await addFoodEntry({
        foodName: food.name, quantity, unit: 'g', mealType,
        calories: food.calories, protein: food.protein, carbs: food.carbs, fat: food.fat,
        fiber: food.fiber ?? 0, sugar: food.sugar ?? 0, sodium: food.sodium ?? 0,
        source: 'barcode',
      });
    }

    toast({
      title: `Added to ${mealConfig[mealType].label}`,
      description: `${food.name} (${quantity}g) - ${food.calories} kcal`,
    });
  }, [addFoodEntry, mealConfig, isViewingToday, saveScannedSupplement]);

  const handleAddWater = useCallback(async (ml: number) => {
    await addWater(ml);
  }, [addWater]);

  return (
    <div className="min-h-screen gymbro-page-subtle">
      <DateNavigation selectedDate={selectedFoodDate} onDateChange={setSelectedFoodDate}
        onGoToToday={goToToday} onOpenHistory={() => setHistorySheetOpen(true)}
        t={t as any} locale={locale} />
      {!isViewingToday && (
        <button type="button" className="block mx-auto py-2 text-sm text-primary" onClick={goToToday}>
          {t('common.today')}
        </button>
      )}
      {/* Smart Header */}
      <SmartHeader
        calories={nutrition.calories}
        protein={nutrition.protein}
        carbs={nutrition.carbs}
        fat={nutrition.fat}
        fiber={nutrition.fiber}
        sugar={nutrition.sugar}
        sodium={nutrition.sodium}
        t={t as any}
      />

      {/* Divider */}
      <div className="h-2 bg-muted/30" />

      {isViewingToday && <>
      {/* Hydration Tracker */}
      <div className="px-4 py-4">
        <HydrationTracker
          current={hydration.current}
          target={hydration.target}
          onAddWater={handleAddWater}
          onRemoveWater={removeLastWater}
          onClearWater={clearAllWater}
          onUpdateTarget={updateWaterTarget}
          entries={hydration.entries}
          isSyncing={hydrationSyncing}
          t={t as any}
        />
      </div>

      {/* Workout Recovery Recommendation */}
      {workoutProteinRecommendation && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="px-4 pb-4"
        >
          <div className="rounded-2xl p-4 bg-linear-to-br from-amber-500/10 to-orange-500/10 border border-amber-500/20">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center shrink-0">
                <Activity className="w-5 h-5 text-amber-500" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium text-amber-600 dark:text-amber-400">
                  {workoutProteinRecommendation.reason}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {t('foods.recoveryAdvice').replace('{amount}', String(workoutProteinRecommendation.additionalProtein))}
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* Divider */}
      <div className="h-2 bg-muted/30" />

      </>}
      {/* Meal Timeline */}
      <div className="px-4 py-4 space-y-3">
        {meals.map((meal) => (
          <MealCard
            key={meal.type}
            meal={meal}
            isExpanded={expandedMeal === meal.type}
            onToggle={() => setExpandedMeal(expandedMeal === meal.type ? null : meal.type)}
            onAddFood={() => handleAddToMeal(meal.type)}
            onEditEntry={(entry) => handleEditEntry(entry, meal.type)}
            onDeleteEntry={(entryId) => handleDeleteEntry(entryId, meal.type)}
            mealLabel={mealConfig[meal.type].label}
            canAddFood={isViewingToday}
            t={t as any}
          />
        ))}
      </div>

      {/* History Button - At Bottom */}
      <div className="px-4 py-6">
        <motion.button
          onClick={() => setHistorySheetOpen(true)}
          whileTap={{ scale: 0.98 }}
          className="w-full p-4 rounded-2xl bg-gradient-to-r from-primary/10 to-primary/5 border border-primary/20 flex items-center justify-center gap-3 hover:from-primary/15 hover:to-primary/10 transition-all"
        >
          <History className="w-5 h-5 text-primary" />
          <span className="text-sm font-semibold text-primary">{t('foods.weeklyHistory')}</span>
          <ChevronRight className="w-4 h-4 text-primary/60" />
        </motion.button>
      </div>

      {/* Bottom spacer to clear fixed tab bar */}
      <div className="h-28" />

      {/* Search Food Sheet */}
      <SearchFoodSheet
        open={searchSheetOpen}
        onClose={() => setSearchSheetOpen(false)}
        onSelectFood={handleFoodSelect}
        mealType={selectedMealType}
        onOpenScanner={() => {
          setSearchSheetOpen(false);
          setUnifiedScannerOpen(true);
        }}
        t={t as any}
        locale={locale}
      />

      {/* Quick Add Dialog - KEY ensures it remounts when mealType changes */}
      <QuickAddDialog
        key={`${selectedFood?.id}-${selectedMealType}-${editingEntry?.id || 'new'}`}
        open={quickAddOpen}
        onClose={() => {
          setQuickAddOpen(false);
          setSelectedFood(null);
          setEditingEntry(null);
        }}
        food={selectedFood}
        mealType={selectedMealType}
        onConfirm={handleConfirmAdd}
        t={t as any}
        locale={locale}
      />

      {/* Unified Food Scanner (Barcode + Photo) */}
      <UnifiedFoodScanner
        open={unifiedScannerOpen}
        onClose={() => setUnifiedScannerOpen(false)}
        onBarcodeScan={handleBarcodeScan}
        onPhotoScan={handleFoodPhotoScan as any}
      />

      {/* Scanned Food Quick Add Dialog */}
      <ScannedFoodQuickAdd
        open={scannedFoodQuickAddOpen}
        onClose={() => {
          setScannedFoodQuickAddOpen(false);
          setScannedFood(null);
        }}
        food={scannedFood}
        mealType={selectedMealType}
        onConfirm={handleBarcodeScanConfirm}
      />

      {/* Food Photo Scanner (Legacy - keeping for backward compatibility) */}
      <FoodPhotoScanner
        open={photoScannerOpen}
        onClose={() => setPhotoScannerOpen(false)}
        onSelectMeal={handleFoodPhotoScan}
      />

      {/* History Sheet - iOS-style weekly history */}
      <HistorySheet
        open={historySheetOpen}
        onClose={() => setHistorySheetOpen(false)}
        selectedDate={selectedFoodDate}
        onSelectDate={(date) => {
          setSelectedFoodDate(date);
          setHistorySheetOpen(false);
        }}
        weeklyHistory={displayWeeklyHistory}
        calorieTarget={nutrition.calories.target}
        t={t as any}
      />
    </div>
  );
}

export default FoodsPage;
