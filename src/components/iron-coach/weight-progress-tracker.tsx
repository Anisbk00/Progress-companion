"use client";

/**
 * Weight Progress Tracker — Premium Strength Logger
 * 
 * A doctor-level, professional weight tracking system:
 * - Weekly exercise logging with sets, reps, weight, RPE, effort
 * - Auto PR detection (weight, volume, reps, estimated 1RM)
 * - Exercise history grouped by week
 * - Mini sparkline progress charts per exercise
 * - Muscle group filtering
 * - Personal records showcase
 */

import React, { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  X, Trophy, TrendingUp, ChevronLeft, ChevronRight,
  Dumbbell, Loader2, Trash2, AlertTriangle,
  Zap, Target, Award, Flame, CalendarDays, ChevronDown, Edit3, Check, Plus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/mobile-api";
import { useLocale } from "@/lib/i18n/locale-context";
import { toast } from "sonner";
import { format, subWeeks, addWeeks, startOfWeek, endOfWeek, getISOWeek, getISOWeekYear } from "date-fns";

// ═══════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════

import type { NextSession } from '@/lib/iron-coach/training-summary';

const reasons = {
  repeat: ['Repeat to establish a baseline.', 'Répète cette séance pour confirmer ton niveau.', 'كرّر التمرين لتحديد مستواك.'],
  effort: ['Log effort to guide the next adjustment.', 'Note ton effort pour ajuster la prochaine séance.', 'سجّل مستوى الجهد لتعديل الحصة القادمة.'],
  recover: ['High effort last time. Reduce volume.', 'Effort très élevé. Réduis le volume.', 'كان الجهد مرتفعًا. خفّض حجم التمرين.'],
  hold: ['Keep this load after a hard session.', 'Garde cette charge après une séance difficile.', 'حافظ على الوزن بعد حصة صعبة.'],
  reps: ['Two manageable sessions. Try one more rep per set.', 'Deux séances maîtrisées. Essaie une répétition de plus par série.', 'بعد حصتين مريحتين، جرّب تكرارًا إضافيًا لكل مجموعة.'],
  load: ['Two manageable sessions at 12 reps. Round down if needed.', 'Deux séances maîtrisées à 12 répétitions. Arrondis la charge vers le bas si nécessaire.', 'بعد حصتين من 12 تكرارًا، اختر وزنًا أقل عند الحاجة.'],
};

interface WeightLog {
  nextSession?: NextSession;
  id: string;
  exercise_name: string;
  muscle_group: string;
  weight_kg: number;
  max_weight_kg: number | null;
  min_weight_kg: number | null;
  reps: number;
  sets: number;
  estimated_1rm: number | null;
  rpe: number | null;
  effort_level: string | null;
  rest_seconds: number;
  logged_at: string;
  notes: string | null;
  is_pr: boolean;
  pr_type: string | null;
  week_number: number;
  year: number;
}

interface ProgressStats {
  totalLogs: number;
  totalVolume: number;
  avgRPE: number;
  totalSets: number;
  uniqueExercises: number;
  personalRecords: number;
}

interface WeightProgressTrackerProps {
  active?: boolean;
  theme: string;
}

// ═══════════════════════════════════════════════════════════════
// Constants
// ═══════════════════════════════════════════════════════════════

const MUSCLE_GROUPS = [
  { value: "chest", labelKey: "progress.muscle.chest" as const, emoji: "🫁" },
  { value: "back", labelKey: "progress.muscle.back" as const, emoji: "🔙" },
  { value: "shoulders", labelKey: "progress.muscle.shoulders" as const, emoji: "🤷" },
  { value: "biceps", labelKey: "progress.muscle.biceps" as const, emoji: "💪" },
  { value: "triceps", labelKey: "progress.muscle.triceps" as const, emoji: "🦾" },
  { value: "legs", labelKey: "progress.muscle.legs" as const, emoji: "🦵" },
  { value: "glutes", labelKey: "progress.muscle.glutes" as const, emoji: "🍑" },
  { value: "core", labelKey: "progress.muscle.core" as const, emoji: "🎯" },
  { value: "calves", labelKey: "progress.muscle.calves" as const, emoji: "🦶" },
  { value: "forearms", labelKey: "progress.muscle.forearms" as const, emoji: "🤜" },
  { value: "full_body", labelKey: "progress.muscle.fullBody" as const, emoji: "⚡" },
  { value: "other", labelKey: "progress.muscle.other" as const, emoji: "🔧" },
];

const EFFORT_LEVELS = [
  { value: "easy", labelKey: "progress.effort.easy" as const, color: "text-emerald-400", colorLight: "text-emerald-700" },
  { value: "moderate", labelKey: "progress.effort.moderate" as const, color: "text-blue-400", colorLight: "text-blue-700" },
  { value: "hard", labelKey: "progress.effort.hard" as const, color: "text-orange-400", colorLight: "text-orange-700" },
  { value: "max", labelKey: "progress.effort.max" as const, color: "text-red-400", colorLight: "text-red-700" },
  { value: "failure", labelKey: "progress.effort.failure" as const, color: "text-red-500", colorLight: "text-red-700" },
];

// Standard RPE scale: RPE 10 = 0 reps in reserve, each RPE below = +1 rep in reserve
const RPE_DESCRIPTIONS: Record<number, string> = {
  1: "Minimal effort — 9+ reps in reserve",
  2: "Very light — 8 reps in reserve",
  3: "Light — 7 reps in reserve",
  4: "Easy-moderate — 6 reps in reserve",
  5: "Moderate — 5 reps in reserve",
  6: "Moderate-hard — 4 reps in reserve",
  7: "Hard — 3 reps in reserve",
  8: "Very hard — 2 reps in reserve",
  9: "Extremely hard — 1 rep in reserve",
  10: "Max effort — 0 reps in reserve (failure)",
};

function getRPEDescription(rpe: number): string {
  return RPE_DESCRIPTIONS[rpe] || '';
}

function getRPEColor(rpe: number): string {
  if (rpe <= 3) return 'text-emerald-400';
  if (rpe <= 5) return 'text-yellow-400';
  if (rpe <= 7) return 'text-orange-400';
  return 'text-red-400';
}

const DEFAULT_LOG = {
  exerciseName: "",
  muscleGroup: "other",
  weightKg: "",
  maxWeightKg: "",
  minWeightKg: "",
  reps: "1",
  sets: "1",
  rpe: "",
  effortLevel: null as string | null,
  restSeconds: "90",
  notes: "",
};

// RPE effort level labels for conflict descriptions
const RPE_EFFORT_LABELS: Record<string, string> = {
  easy: 'very easy',
  moderate: 'moderate',
  hard: 'hard',
  max: 'very hard',
  failure: 'near failure',
};

// ═══════════════════════════════════════════════════════════════
// Theme-aware styles
// ═══════════════════════════════════════════════════════════════

function getAccent(theme: string) {
  const isDark = theme === "gymbro" || theme === "dark" || theme === "gymgirl";
  switch (theme) {
    case "gymbro": return { accent: "text-red-400", accentBg: "bg-red-500/10 border-red-500/20", accentBtn: "bg-red-500 hover:bg-red-600", accentGlow: "shadow-red-500/20" };
    case "gymgirl": return { accent: "text-[#E84393]", accentBg: "bg-[#E84393]/10 border-[#E84393]/20", accentBtn: "bg-gradient-to-r from-[#E84393] to-[#6B7BF7] hover:opacity-90", accentGlow: "shadow-[#E84393]/20" };
    case "light": return { accent: "text-violet-700", accentBg: "bg-violet-500/10 border-violet-500/20", accentBtn: "bg-violet-500 hover:bg-violet-600", accentGlow: "shadow-violet-500/20" };
    default: return { accent: isDark ? "text-violet-400" : "text-violet-700", accentBg: "bg-violet-500/10 border-violet-500/20", accentBtn: "bg-violet-500 hover:bg-violet-600", accentGlow: "shadow-violet-500/20" };
  }
}

// ═══════════════════════════════════════════════════════════════
// Sparkline (pure CSS mini chart)
// ═══════════════════════════════════════════════════════════════

function MiniSparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const width = 60;
  const height = 20;
  const points = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width;
    const y = height - ((v - min) / range) * height;
    return `${x},${y}`;
  }).join(" ");

  return (
    <svg width={width} height={height} className="shrink-0">
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ═══════════════════════════════════════════════════════════════
// RPE Scale Visual
// ═══════════════════════════════════════════════════════════════

function RPEScale({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const rpe = parseInt(value) || 0;
  return (
    <div className="flex gap-1 mt-1">
      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onChange(String(n))}
          className={cn(
            "flex-1 h-6 rounded-sm text-[11px] font-bold transition-all",
            n <= rpe
              ? n <= 3 ? "bg-emerald-500 text-white"
                : n <= 5 ? "bg-yellow-500 text-white"
                : n <= 7 ? "bg-orange-500 text-white"
                : "bg-red-500 text-white"
              : "bg-muted/30 text-muted-foreground/40"
          )}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// PR Badge
// ═══════════════════════════════════════════════════════════════

function PRBadge({ prType, t }: { prType: string | null; t: (key: any) => string }) {
  if (!prType) return null;
  const labels: Record<string, string> = {
    weight: t('progress.pr.weight'),
    volume: t('progress.pr.volume'),
    reps: t('progress.pr.reps'),
    est_1rm: t('progress.pr.est1rm'),
    sets: t('progress.pr.sets'),
  };
  return (
    <motion.span
      initial={{ scale: 0 }}
      animate={{ scale: 1 }}
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-400 text-[11px] font-bold"
    >
      <Trophy className="w-2.5 h-2.5" />
      {labels[prType] || "PR"}
    </motion.span>
  );
}

// ═══════════════════════════════════════════════════════════════
// Main Component
// ═══════════════════════════════════════════════════════════════

export function WeightProgressTracker({ theme, active = true }: WeightProgressTrackerProps) {
  const styles = useMemo(() => getAccent(theme), [theme]);
  const { t, locale } = useLocale();
  const [logs, setLogs] = useState<WeightLog[]>([]);
  const [prs, setPrs] = useState<WeightLog[]>([]);
  const [stats, setStats] = useState<ProgressStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(DEFAULT_LOG);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [currentWeekStart, setCurrentWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [activeMuscleFilter, setActiveMuscleFilter] = useState<string | null>(null);
  const [showMusclePicker, setShowMusclePicker] = useState(false);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const scrollRef = useRef<HTMLDivElement>(null);

  const currentWeek = getISOWeek(currentWeekStart);
  const currentYear = getISOWeekYear(currentWeekStart);

  const [loadFailed, setLoadFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const fetchLogs = () => setRevision(value => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setIsLoading(true);
    setLoadFailed(false);
    setLogs([]);
    setStats(null);
    setPrs([]);
    const params = new URLSearchParams({
      from: currentWeekStart.toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      until: addWeeks(currentWeekStart, 1).toISOString(),
    });
    if (activeMuscleFilter) params.set("muscleGroup", activeMuscleFilter);
    void apiFetch('/api/iron-coach/progress?' + params, { signal })
      .then(async res => {
        if (!res.ok) throw new Error('Progress unavailable');
        const data = await res.json();
        if (signal.aborted) return;
        if (!Array.isArray(data.logs)) throw new Error('Invalid progress');
        setLogs(data.logs);
        setStats(data.stats);
        setPrs(data.prs || []);
      })
      .catch(() => { if (!signal.aborted) setLoadFailed(true); })
      .finally(() => { if (!signal.aborted) setIsLoading(false); });
    return () => controller.abort();
  }, [currentWeekStart, activeMuscleFilter, revision]);

  // Navigation
  const goPrevWeek = () => setCurrentWeekStart((d) => subWeeks(d, 1));
  const goNextWeek = () => setCurrentWeekStart((d) => addWeeks(d, 1));
  const goToday = () => setCurrentWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 }));

  // Save log
  const handleSave = async () => {
    const errors: Record<string, string> = {};
    const name = form.exerciseName.trim();

    if (!name) {
      errors.exerciseName = t('progress.toast.nameRequired');
      toast.error(t('progress.toast.nameRequired'));
    } else if (name.length > 100) {
      errors.exerciseName = t('progress.toast.nameTooLong');
      toast.error(t('progress.toast.nameTooLong'));
    }

    const weight = Number(form.weightKg.replace(",", "."));
    if (isNaN(weight) || weight <= 0) {
      errors.weightKg = t('progress.toast.weightPositive');
      toast.error(t('progress.toast.weightPositive'));
    } else if (weight > 2000) {
      errors.weightKg = t('progress.toast.weightTooHigh');
      toast.error(t('progress.toast.weightTooHigh'));
    }

    const reps = Number(form.reps);
    if (!Number.isInteger(reps) || reps < 1) {
      errors.reps = t('progress.toast.repsMin');
      toast.error(t('progress.toast.repsMin'));
    } else if (reps > 100) {
      errors.reps = t('progress.toast.repsTooHigh');
      toast.error(t('progress.toast.repsTooHigh'));
    }

    const sets = Number(form.sets);
    if (!Number.isInteger(sets) || sets < 1) {
      errors.sets = t('progress.toast.setsMin');
      toast.error(t('progress.toast.setsMin'));
    } else if (sets > 50) {
      errors.sets = t('progress.toast.setsTooHigh');
      toast.error(t('progress.toast.setsTooHigh'));
    }

    // Max/min weight logical checks
    if (form.maxWeightKg !== "" && form.maxWeightKg !== undefined) {
      const maxW = Number(form.maxWeightKg.replace(",", "."));
      if (!isNaN(maxW) && !isNaN(weight) && weight > 0 && maxW < weight) {
        errors.maxWeightKg = t('progress.toast.maxWeightConflict');
        toast.error(t('progress.toast.maxWeightConflict'), { description: t('progress.toast.maxWeightConflictDesc') });
      }
    }
    if (form.minWeightKg !== "" && form.minWeightKg !== undefined) {
      const minW = Number(form.minWeightKg.replace(",", "."));
      if (!isNaN(minW) && !isNaN(weight) && weight > 0 && minW > weight) {
        errors.minWeightKg = t('progress.toast.minWeightConflict');
        toast.error(t('progress.toast.minWeightConflict'), { description: t('progress.toast.minWeightConflictDesc') });
      }
      if (form.maxWeightKg !== "" && form.maxWeightKg !== undefined) {
        const maxW = Number(form.maxWeightKg.replace(",", "."));
        if (!isNaN(maxW) && !isNaN(minW) && minW > maxW) {
          errors.minWeightKg = t('progress.toast.minMaxConflict');
          toast.error(t('progress.toast.minMaxConflict'));
        }
      }
    }

    // RPE vs effort level consistency (standard RPE scale)
    const rpe = form.rpe ? parseInt(form.rpe) : null;
    const effort = form.effortLevel;
    if (rpe && effort) {
      // RPE 1-3 (very easy/light) conflicts with hard/max/failure effort
      if (rpe <= 3 && (effort === "hard" || effort === "max" || effort === "failure")) {
        errors.rpe = t('progress.toast.rpeEffortConflict');
        toast.error(t('progress.toast.rpeEffortConflict'), { description: t('progress.toast.rpeEffortConflictDesc').replace('{rpe}', String(rpe)).replace('{level}', RPE_EFFORT_LABELS['easy']).replace('{effort}', effort) });
      }
      // RPE 4-5 (easy-moderate) conflicts with max/failure effort
      if (rpe >= 4 && rpe <= 5 && (effort === "max" || effort === "failure")) {
        errors.rpe = t('progress.toast.rpeEffortConflict');
        toast.error(t('progress.toast.rpeEffortConflict'), { description: t('progress.toast.rpeEffortConflictDesc').replace('{rpe}', String(rpe)).replace('{level}', RPE_EFFORT_LABELS['moderate']).replace('{effort}', effort) });
      }
      // RPE 8-10 (very hard to failure) conflicts with easy effort
      if (rpe >= 8 && effort === "easy") {
        errors.rpe = t('progress.toast.rpeEffortConflict');
        toast.error(t('progress.toast.rpeEffortConflict'), { description: t('progress.toast.rpeEffortConflictDesc').replace('{rpe}', String(rpe)).replace('{level}', RPE_EFFORT_LABELS['hard']).replace('{effort}', effort) });
      }
      // RPE 9-10 (near failure) conflicts with easy or moderate effort
      if (rpe >= 9 && (effort === "easy" || effort === "moderate")) {
        errors.rpe = t('progress.toast.rpeEffortConflict');
        toast.error(t('progress.toast.rpeEffortConflict'), { description: t('progress.toast.rpeEffortConflictDesc').replace('{rpe}', String(rpe)).replace('{level}', RPE_EFFORT_LABELS['failure']).replace('{effort}', effort) });
      }
    }

    setValidationErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsSaving(true);
    setValidationErrors({});
    try {
      const body: any = {
        exerciseName: name,
        muscleGroup: form.muscleGroup,
        weightKg: weight,
        reps: reps,
        sets: sets,
        effortLevel: form.effortLevel,
        restSeconds: parseInt(form.restSeconds) || 90,
        notes: form.notes.trim() || undefined,
      };
      if (form.maxWeightKg) body.maxWeightKg = Number(form.maxWeightKg.replace(",", "."));
      if (form.minWeightKg) body.minWeightKg = Number(form.minWeightKg.replace(",", "."));
      if (form.rpe) body.rpe = parseInt(form.rpe);

      const res = await apiFetch("/api/iron-coach/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();

      if (!res.ok) {
        if (data.hint) {
          toast.error(data.error, { duration: 6000, description: data.hint });
        } else {
          toast.error(data.error || t('progress.toast.failedToSave'));
        }
        return;
      }

      if (data.isNewPR) {
        toast.success(t('progress.toast.newPR'), {
          description: t('progress.toast.prOnExercise').replace('{type}', (data.prType || '').replace(/_/g, ' ')).replace('{exercise}', name),
          duration: 4000,
        });
      } else {
        toast.success(t('progress.toast.progressLogged'));
      }

      setShowForm(false);
      setForm(DEFAULT_LOG);
      goToday();
      setActiveMuscleFilter(null);
      fetchLogs();
    } catch (err) {
      toast.error(t('progress.toast.failedSave'));
    } finally {
      setIsSaving(false);
    }
  };

  // Delete log
  const handleDelete = async (id: string) => {
    try {
      const res = await apiFetch(`/api/iron-coach/progress?id=${id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success(t('progress.toast.deleted'));
        setDeleteConfirm(null);
        fetchLogs();
      } else {
        const data = await res.json().catch(() => null);
        toast.error(data?.error || t('progress.toast.failedToDelete'));
      }
    } catch (err) {
      toast.error(t('progress.toast.failedDelete'));
    }
  };

  // Group logs by exercise for this week
  const groupedByExercise = useMemo(() => {
    const groups: Record<string, WeightLog[]> = Object.create(null);
    logs.forEach((l) => {
      const key = l.exercise_name.trim().replace(/\s+/g, ' ').toLowerCase();
      if (!groups[key]) groups[key] = [];
      groups[key].push(l);
    });
    return groups;
  }, [logs]);

  // Get exercise history for sparklines (all time, per exercise)
  const exerciseHistory = useMemo(() => {
    const hist: Record<string, number[]> = Object.create(null);
    logs.forEach((l) => {
      const key = l.exercise_name.trim().replace(/\s+/g, ' ').toLowerCase();
      if (!hist[key]) hist[key] = [];
      const w = l.max_weight_kg || l.weight_kg;
      hist[key].push(parseFloat(w.toFixed(1)));
    });
    // Reverse for chronological order
    Object.keys(hist).forEach((k) => hist[k].reverse());
    return hist;
  }, [logs]);

  const isCurrentWeek = currentWeek === getISOWeek(new Date()) && currentYear === getISOWeekYear(new Date());
  const weekLabel = `${format(currentWeekStart, "MMM d")} – ${format(endOfWeek(currentWeekStart, { weekStartsOn: 1 }), "MMM d")}`;

  // ═══════════════════════════════════════════════════════════════
  // Render
  // ═══════════════════════════════════════════════════════════════

  const isDark = theme === "gymbro" || theme === "dark" || theme === "gymgirl";

  // Open form handler — wired to FAB button
  const handleOpenForm = useCallback(() => {
    setShowForm(true);
    setEditingId(null);
    setForm(DEFAULT_LOG);
    setValidationErrors({});
  }, []);

  // FAB accent styles
  const fabAccent = useMemo(() => {
    switch (theme) {
      case 'gymbro': return { bg: 'bg-red-500', shadow: 'shadow-lg shadow-red-500/40' };
      case 'gymgirl': return { bg: 'bg-pink-500', shadow: 'shadow-lg shadow-pink-500/40' };
      case 'light': return { bg: 'bg-violet-500', shadow: 'shadow-lg shadow-violet-500/40' };
      default: return { bg: 'bg-violet-500', shadow: 'shadow-lg shadow-violet-500/40' };
    }
  }, [theme]);

  return (
    <>
      {/* ─── Floating Add Button (portaled to body to escape any parent stacking contexts) ─── */}
      {!showForm && active && typeof document !== 'undefined' && createPortal(
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); handleOpenForm(); }}
          style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
          className={cn(
            'fixed bottom-24 right-4 z-[999999] w-14 h-14 rounded-full border-none cursor-pointer',
            'flex items-center justify-center',
            'active:scale-90 transition-transform duration-150',
            'pointer-events-auto',
            fabAccent.bg,
            fabAccent.shadow,
          )}
          aria-label={t('progress.logExercise')}
        >
          <Plus className="w-6 h-6 text-white" strokeWidth={2.5} />
        </button>,
        document.body
      )}

      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="p-4 pb-8 space-y-4">

        {/* ─── Week Navigator ─── */}
        <div className="flex items-center gap-2">
          <button onClick={goPrevWeek} className="p-2 rounded-lg bg-muted/30 active:scale-95 transition-all">
            <ChevronLeft className="w-4 h-4 text-muted-foreground" />
          </button>
          <div className="flex-1 text-center">
            <p className={cn("text-sm font-semibold", isDark ? "text-white" : "text-zinc-900")}>
              {t('progress.week')} {currentWeek}
            </p>
            <p className="text-[11px] text-muted-foreground">{weekLabel}</p>
          </div>
          <button onClick={goNextWeek} disabled={isCurrentWeek} className={cn("p-2 rounded-lg active:scale-95 transition-all", isCurrentWeek ? "bg-muted/10 opacity-30 pointer-events-none" : "bg-muted/30")}>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
          {!isCurrentWeek && (
            <button onClick={goToday} className="px-2.5 py-1.5 text-[10px] font-medium rounded-lg bg-muted/30 text-muted-foreground active:scale-95 transition-all">
              {t('common.today')}
            </button>
          )}
        </div>

        {/* ─── Quick Stats Bar ─── */}
        {stats && stats.totalLogs > 0 && (
          <div className="grid grid-cols-4 gap-2">
            {[
              { icon: Zap, label: t('progress.stats.volume'), value: `${(stats.totalVolume / 1000).toFixed(1)}t`, subtitle: t('progress.stats.volumeDesc'), color: "text-amber-400" },
              { icon: Target, label: t('progress.stats.sets'), value: String(stats.totalSets), color: "text-blue-400" },
              { icon: Flame, label: t('progress.stats.reps'), value: String(logs.reduce((s, l) => s + (l.sets * l.reps), 0)), color: "text-orange-400" },
              { icon: Award, label: t('progress.stats.prs'), value: String(stats.personalRecords), color: "text-red-400" },
            ].map((s) => (
              <div key={s.label} className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-muted/20">
                <s.icon className={cn("w-3.5 h-3.5 shrink-0", s.color)} />
                <div>
                  <p className={cn("text-sm font-bold leading-tight", isDark ? "text-white" : "text-zinc-900")}>{s.value}</p>
                  <p className="text-[11px] text-muted-foreground">{s.label}{s.subtitle ? ` · ${s.subtitle}` : ''}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ─── Muscle Group Filter ─── */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide" style={{ touchAction: 'pan-x' }}>
          <button
            onClick={() => setActiveMuscleFilter(null)}
            className={cn(
              "px-3 py-1.5 rounded-full text-[11px] font-medium whitespace-nowrap transition-all",
              !activeMuscleFilter
                ? `${styles.accentBtn} text-white shadow-md ${styles.accentGlow}`
                : "bg-muted/30 text-muted-foreground"
            )}
          >
            All
          </button>
          {MUSCLE_GROUPS.map((mg) => (
            <button
              key={mg.value}
              onClick={() => setActiveMuscleFilter(activeMuscleFilter === mg.value ? null : mg.value)}
              className={cn(
                "px-3 py-1.5 rounded-full text-[11px] font-medium whitespace-nowrap transition-all",
                activeMuscleFilter === mg.value
                  ? `${styles.accentBtn} text-white shadow-md ${styles.accentGlow}`
                  : "bg-muted/30 text-muted-foreground"
              )}
            >
              {mg.emoji} {t(mg.labelKey)}
            </button>
          ))}
        </div>

        {/* ─── PR Showcase (if any) ─── */}
        {prs.length > 0 && !activeMuscleFilter && (
          <motion.div
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            className={cn("p-3 rounded-xl border", isDark ? "bg-gradient-to-r from-violet-500/10 to-purple-500/10 border-violet-500/20" : "bg-gradient-to-r from-violet-500/15 to-purple-500/15 border-violet-500/30")}
          >
            <div className="flex items-center gap-2 mb-2">
              <Trophy className={cn("w-4 h-4", isDark ? "text-amber-400" : "text-amber-600")} />
              <span className={cn("text-xs font-bold", isDark ? "text-amber-400" : "text-amber-700")}>{t('progress.recentPRs')}</span>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide" style={{ touchAction: 'pan-x' }}>
              {prs.slice(0, 5).map((pr) => (
                <div key={pr.id} className={cn("shrink-0 px-3 py-2 rounded-lg", isDark ? "bg-black/20" : "bg-white/40")}>
                  <p className={cn("text-[10px] font-semibold truncate max-w-[120px]", isDark ? "text-amber-300" : "text-amber-800")}>{pr.exercise_name}</p>
                  <p className={cn("text-sm font-bold", isDark ? "text-amber-400" : "text-amber-700")}>{pr.max_weight_kg || pr.weight_kg}kg</p>
                  <p className={cn("text-[11px]", isDark ? "text-amber-300/60" : "text-amber-600/70")}>{format(new Date(pr.logged_at), "MMM d")}</p>
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {/* ─── Loading ─── */}
        {isLoading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        )}

        {/* ─── Empty State ─── */}
        {loadFailed && (
          <div role="alert" className="p-6 text-center">
            <p>{locale === 'fr' ? 'Impossible de charger la progression.' : locale === 'ar' ? 'تعذر تحميل التقدم' : 'Could not load progress.'}</p>
            <button className="mt-2 p-3 underline" onClick={fetchLogs}>{t('planner.error.tryAgain')}</button>
          </div>
        )}
        {!isLoading && !loadFailed && logs.length === 0 && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center py-10"
          >
            <div className="w-16 h-16 rounded-2xl bg-muted/30 flex items-center justify-center mx-auto mb-4">
              <Dumbbell className="w-8 h-8 text-muted-foreground/30" />
            </div>
            <p className={cn("text-sm font-medium", isDark ? "text-zinc-300" : "text-zinc-700")}>
              {t('progress.noLogs')}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {t('progress.tapToLog')}
            </p>
          </motion.div>
        )}

        {/* ─── Exercise Groups ─── */}
        {!isLoading && Object.keys(groupedByExercise).length > 0 && (
          <div className="space-y-3">
            {Object.entries(groupedByExercise).map(([key, exerciseLogs]) => {
              const first = exerciseLogs[0];
              const next = isCurrentWeek && first.nextSession;
              const language = locale === 'fr' ? 1 : locale === 'ar' ? 2 : 0;
              const mg = MUSCLE_GROUPS.find((m) => m.value === first.muscle_group);
              const histValues = exerciseHistory[key] || [];
              const maxWeight = Math.max(...exerciseLogs.map((l) => l.max_weight_kg || l.weight_kg));
              const best1RM = Math.max(...exerciseLogs.map((l) => l.estimated_1rm || 0));

              return (
                <motion.div
                  key={key}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-xl overflow-hidden border border-border/50 bg-muted/10"
                >
                  {/* Exercise Header */}
                  <div className="px-3 py-2.5 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-muted/30 flex items-center justify-center text-sm shrink-0">
                      {mg?.emoji || "🔧"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className={cn("text-sm font-semibold truncate", isDark ? "text-white" : "text-zinc-900")}>
                          {first.exercise_name}
                        </p>
                        {first.is_pr && <PRBadge prType={first.pr_type} t={t} />}
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        {mg ? t(mg.labelKey) : t('progress.muscle.other')} · {exerciseLogs.length} {exerciseLogs.length === 1 ? t('progress.entry') : t('progress.entries')}
                      </p>
                    </div>
                    {/* Mini sparkline */}
                    {histValues.length >= 2 && (
                      <MiniSparkline values={histValues} color={theme === "gymbro" ? "#f87171" : theme === "gymgirl" ? "#db2777" : "#6d28d9"} />
                    )}
                  </div>

                  {next && (
                    <div className="mx-3 mb-3 rounded-xl bg-primary/10 px-3 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-sm font-semibold">
                        <span>{['Next session', 'Prochaine séance', 'الحصة القادمة'][language]}</span>
                        <bdi dir="ltr" className="tabular-nums">{next.kg} kg · {next.sets} × {next.reps}</bdi>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-foreground/80">{reasons[next.reason][language]}</p>
                    </div>
                  )}

                  {/* Best Stats Row */}
                  <div className="flex border-t border-border/30">
                    <div className="flex-1 px-3 py-2 text-center border-r border-border/30">
                      <p className="text-[11px] text-muted-foreground">{t('progress.maxWeight')}</p>
                      <p className={cn("text-sm font-bold", styles.accent)}>{maxWeight}kg</p>
                    </div>
                    <div className="flex-1 px-3 py-2 text-center border-r border-border/30">
                      <p className="text-[11px] text-muted-foreground">{t('progress.est1rm')}</p>
                      <p className={cn("text-sm font-bold", styles.accent)}>{best1RM > 0 ? best1RM : "–"}</p>
                    </div>
                    <div className="flex-1 px-3 py-2 text-center">
                      <p className="text-[11px] text-muted-foreground">{t('progress.totalSets')}</p>
                      <p className={cn("text-sm font-bold", styles.accent)}>{exerciseLogs.reduce((s, l) => s + l.sets, 0)}</p>
                    </div>
                  </div>

                  {/* Individual Entries */}
                  <div className="divide-y divide-border/20">
                    {exerciseLogs.map((log) => (
                      <div key={log.id} className="px-3 py-2.5 flex items-center gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-medium">{log.weight_kg}kg</span>
                            <span className="text-[10px] text-muted-foreground">× {log.reps} reps × {log.sets} sets</span>
                            {log.rpe && (
                              <span className={cn(
                                "text-[11px] px-1 py-0.5 rounded font-medium",
                                log.rpe <= 3 ? isDark ? "bg-emerald-500/10 text-emerald-400" : "bg-emerald-500/15 text-emerald-700"
                                  : log.rpe <= 5 ? isDark ? "bg-yellow-500/10 text-yellow-400" : "bg-yellow-500/15 text-yellow-700"
                                  : log.rpe <= 7 ? isDark ? "bg-orange-500/10 text-orange-400" : "bg-orange-500/15 text-orange-700"
                                  : isDark ? "bg-red-500/10 text-red-400" : "bg-red-500/15 text-red-700"
                              )}>
                                RPE {log.rpe}
                              </span>
                            )}
                            {log.effort_level && (
                              <span className={cn("text-[11px]", isDark ? EFFORT_LEVELS.find(e => e.value === log.effort_level)?.color : EFFORT_LEVELS.find(e => e.value === log.effort_level)?.colorLight)}>
                                {t((EFFORT_LEVELS.find(e => e.value === log.effort_level)?.labelKey) || 'progress.effort.hard')}
                              </span>
                            )}
                          </div>
                          {log.notes && (
                            <p className="text-[10px] text-muted-foreground mt-0.5 truncate">{log.notes}</p>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground shrink-0">
                          {format(new Date(log.logged_at), "E")}
                        </p>
                        <button
                          onClick={() => setDeleteConfirm(log.id)}
                          className="p-1 rounded active:scale-90 transition-all"
                        >
                          <Trash2 className="w-3 h-3 text-muted-foreground/30 hover:text-red-400" />
                        </button>
                      </div>
                    ))}
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        </div>
      </div>

      {/* ─── Floating Add Button is mounted via useEffect above ─── */}

      {/* ─── Delete Confirmation ─── */}
      {active && typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {deleteConfirm && (
            <motion.div
              key="delete-confirm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[250] bg-black/60 backdrop-blur-sm flex items-end justify-center"
              onClick={() => setDeleteConfirm(null)}
            >
              <motion.div
                initial={{ y: 100 }}
                animate={{ y: 0 }}
                exit={{ y: 100 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md mx-4 mb-8 p-4 rounded-2xl bg-card border border-border shadow-2xl"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-full bg-red-500/10 flex items-center justify-center">
                    <AlertTriangle className="w-5 h-5 text-red-400" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{t('progress.delete.title')}</p>
                    <p className="text-xs text-muted-foreground">{t('progress.delete.desc')}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setDeleteConfirm(null)} className="flex-1 py-2.5 rounded-xl bg-muted/30 text-sm font-medium active:scale-95 transition-all">
                    {t('common.cancel')}
                  </button>
                  <button onClick={() => handleDelete(deleteConfirm)} className="flex-1 py-2.5 rounded-xl bg-red-500 text-white text-sm font-medium active:scale-95 transition-all">
                    {t('common.delete')}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ─── Log Entry Form ─── */}
      {active && typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showForm && (
            <motion.div
              key="weight-log-form"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[250] bg-black/60 backdrop-blur-sm flex items-end justify-center"
              onClick={() => setShowForm(false)}
            >
              <motion.div
                initial={{ y: 400 }}
                animate={{ y: 0 }}
                exit={{ y: 400 }}
                transition={{ type: "spring", damping: 30, stiffness: 300 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md mx-0 rounded-t-3xl bg-card border-t border-border shadow-2xl max-h-[90vh] flex flex-col"
              >
                {/* Handle */}
                <div className="flex justify-center pt-3 pb-2">
                  <div className="w-10 h-1 rounded-full bg-muted-foreground/20" />
                </div>

                {/* Header */}
                <div className="px-5 pb-3 flex items-center justify-between border-b border-border/50">
                  <h3 className={cn("text-base font-bold", isDark ? "text-white" : "text-zinc-900")}>
                    {editingId ? t('progress.editEntry') : t('progress.logExercise')}
                  </h3>
                  <button onClick={() => setShowForm(false)} className="p-2 rounded-lg bg-muted/30 active:scale-95 transition-all">
                    <X className="w-4 h-4 text-muted-foreground" />
                  </button>
                </div>

                {/* Form */}
                <div className="flex-1 overflow-y-auto p-5 space-y-4">

                  {/* Exercise Name */}
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">{t('progress.form.exercise')}</label>
                    <input
                      type="text"
                      value={form.exerciseName}
                      onChange={(e) => { setForm((f) => ({ ...f, exerciseName: e.target.value })); setValidationErrors((v) => { const n = { ...v }; delete n.exerciseName; return n; }); }}
                      placeholder={t('progress.placeholder.exercise')}
                      className={cn(
                        "w-full px-4 py-3 rounded-xl text-sm font-medium outline-none transition-all",
                        isDark
                          ? validationErrors.exerciseName
                            ? "bg-red-500/5 border border-red-500/40 text-white placeholder:text-zinc-500 focus:border-red-500/60 focus:ring-1 focus:ring-red-500/20"
                            : "bg-white/5 border border-white/10 text-white placeholder:text-zinc-500 focus:border-red-500/40 focus:ring-1 focus:ring-red-500/20"
                          : validationErrors.exerciseName
                            ? "bg-red-50 border border-red-300 text-zinc-900 placeholder:text-zinc-400 focus:border-red-400/60 focus:ring-1 focus:ring-red-400/20"
                            : "bg-zinc-100 border border-zinc-200 text-zinc-900 placeholder:text-zinc-400 focus:border-violet-400/40 focus:ring-1 focus:ring-violet-400/20"
                      )}
                      autoFocus
                    />
                    {validationErrors.exerciseName && (
                      <p className="text-[10px] text-red-400 mt-1 font-medium">{validationErrors.exerciseName}</p>
                    )}
                  </div>

                  {/* Muscle Group */}
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">{t('progress.form.muscleGroup')}</label>
                    <div className="flex gap-1.5 flex-wrap">
                      {MUSCLE_GROUPS.map((mg) => (
                        <button
                          key={mg.value}
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, muscleGroup: mg.value }))}
                          className={cn(
                            "px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-all",
                            form.muscleGroup === mg.value
                              ? `${styles.accentBtn} text-white`
                              : "bg-muted/30 text-muted-foreground"
                          )}
                        >
                          {mg.emoji} {t(mg.labelKey)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Weight + Sets + Reps */}
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">{t('progress.form.weightKg')}</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        value={form.weightKg}
                        onChange={(e) => { setForm((f) => ({ ...f, weightKg: e.target.value })); setValidationErrors((v) => { const n = { ...v }; delete n.weightKg; return n; }); }}
                        placeholder="60"
                        className={cn(
                          "w-full px-3 py-3 rounded-xl text-sm font-bold text-center outline-none transition-all",
                          isDark
                            ? validationErrors.weightKg
                              ? "bg-red-500/5 border border-red-500/40 text-white placeholder:text-zinc-600 focus:border-red-500/60"
                              : "bg-white/5 border border-white/10 text-white placeholder:text-zinc-600 focus:border-red-500/40"
                            : validationErrors.weightKg
                              ? "bg-red-50 border border-red-300 text-zinc-900 placeholder:text-zinc-300 focus:border-red-400/60"
                              : "bg-zinc-100 border border-zinc-200 text-zinc-900 placeholder:text-zinc-300 focus:border-violet-400/40"
                        )}
                      />
                      {validationErrors.weightKg && (
                        <p className="text-[11px] text-red-400 mt-1 font-medium text-center">{validationErrors.weightKg}</p>
                      )}
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">{t('progress.form.sets')}</label>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={form.sets}
                        onChange={(e) => { setForm((f) => ({ ...f, sets: e.target.value })); setValidationErrors((v) => { const n = { ...v }; delete n.sets; return n; }); }}
                        placeholder="3"
                        className={cn(
                          "w-full px-3 py-3 rounded-xl text-sm font-bold text-center outline-none transition-all",
                          isDark
                            ? validationErrors.sets
                              ? "bg-red-500/5 border border-red-500/40 text-white placeholder:text-zinc-600 focus:border-red-500/60"
                              : "bg-white/5 border border-white/10 text-white placeholder:text-zinc-600 focus:border-red-500/40"
                            : validationErrors.sets
                              ? "bg-red-50 border border-red-300 text-zinc-900 placeholder:text-zinc-300 focus:border-red-400/60"
                              : "bg-zinc-100 border border-zinc-200 text-zinc-900 placeholder:text-zinc-300 focus:border-violet-400/40"
                        )}
                      />
                      {validationErrors.sets && (
                        <p className="text-[11px] text-red-400 mt-1 font-medium text-center">{validationErrors.sets}</p>
                      )}
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">{t('progress.form.reps')}</label>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={form.reps}
                        onChange={(e) => { setForm((f) => ({ ...f, reps: e.target.value })); setValidationErrors((v) => { const n = { ...v }; delete n.reps; return n; }); }}
                        placeholder="10"
                        className={cn(
                          "w-full px-3 py-3 rounded-xl text-sm font-bold text-center outline-none transition-all",
                          isDark
                            ? validationErrors.reps
                              ? "bg-red-500/5 border border-red-500/40 text-white placeholder:text-zinc-600 focus:border-red-500/60"
                              : "bg-white/5 border border-white/10 text-white placeholder:text-zinc-600 focus:border-red-500/40"
                            : validationErrors.reps
                              ? "bg-red-50 border border-red-300 text-zinc-900 placeholder:text-zinc-300 focus:border-red-400/60"
                              : "bg-zinc-100 border border-zinc-200 text-zinc-900 placeholder:text-zinc-300 focus:border-violet-400/40"
                        )}
                      />
                      {validationErrors.reps && (
                        <p className="text-[11px] text-red-400 mt-1 font-medium text-center">{validationErrors.reps}</p>
                      )}
                    </div>
                  </div>

                  {/* Max / Min Weight (optional) */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">{t('progress.form.maxWeightKg')}</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        value={form.maxWeightKg}
                        onChange={(e) => setForm((f) => ({ ...f, maxWeightKg: e.target.value }))}
                        placeholder="Heaviest set"
                        className={cn(
                          "w-full px-3 py-2.5 rounded-xl text-xs outline-none transition-all",
                          isDark
                            ? "bg-white/5 border border-white/10 text-white placeholder:text-zinc-600 focus:border-red-500/40"
                            : "bg-zinc-100 border border-zinc-200 text-zinc-900 placeholder:text-zinc-300 focus:border-violet-400/40"
                        )}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">{t('progress.form.minWeightKg')}</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        value={form.minWeightKg}
                        onChange={(e) => setForm((f) => ({ ...f, minWeightKg: e.target.value }))}
                        placeholder="Warm-up"
                        className={cn(
                          "w-full px-3 py-2.5 rounded-xl text-xs outline-none transition-all",
                          isDark
                            ? "bg-white/5 border border-white/10 text-white placeholder:text-zinc-600 focus:border-red-500/40"
                            : "bg-zinc-100 border border-zinc-200 text-zinc-900 placeholder:text-zinc-300 focus:border-violet-400/40"
                        )}
                      />
                    </div>
                  </div>

                  {/* RPE Scale */}
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">
                      {t('progress.form.rpe')} (RPE)
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-bold text-muted-foreground/30">1</span>
                      <div className="flex-1">
                        <RPEScale value={form.rpe} onChange={(v) => setForm((f) => ({ ...f, rpe: v }))} />
                      </div>
                      <span className="text-lg font-bold text-muted-foreground/30">10</span>
                    </div>
                    {form.rpe && (
                      <p className={cn("text-[10px] mt-1", getRPEColor(parseInt(form.rpe)))}>
                        {getRPEDescription(parseInt(form.rpe))}
                      </p>
                    )}
                  </div>

                  {/* Effort Level */}
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">{t('progress.form.effort')}</label>
                    <div className="flex gap-1.5">
                      {EFFORT_LEVELS.map((el) => (
                        <button
                          key={el.value}
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, effortLevel: el.value }))}
                          className={cn(
                            "flex-1 py-2 rounded-lg text-[10px] font-semibold transition-all",
                            form.effortLevel === el.value
                              ? isDark ? "bg-white/10 border border-white/20" : `${styles.accentBg} border`
                              : "bg-muted/20 text-muted-foreground/60"
                          )}
                        >
                          {t(el.labelKey)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Rest Time */}
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">{t('progress.form.restSec')}</label>
                    <div className="flex gap-1.5">
                      {["60", "90", "120", "180", "300"].map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, restSeconds: s }))}
                          className={cn(
                            "flex-1 py-2 rounded-lg text-[10px] font-semibold transition-all",
                            form.restSeconds === s
                              ? `${styles.accentBtn} text-white`
                              : "bg-muted/30 text-muted-foreground"
                          )}
                        >
                          {s === "60" ? "1m" : s === "90" ? "1.5m" : s === "120" ? "2m" : s === "180" ? "3m" : "5m"}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Notes */}
                  <div>
                    <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 block">{t('progress.form.notes')}</label>
                    <textarea
                      value={form.notes}
                      onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                      placeholder="Felt strong, grip was slipping..."
                      rows={2}
                      maxLength={500}
                      className={cn(
                        "w-full px-4 py-3 rounded-xl text-sm outline-none resize-none transition-all",
                        isDark
                          ? "bg-white/5 border border-white/10 text-white placeholder:text-zinc-600 focus:border-red-500/40"
                          : "bg-zinc-100 border border-zinc-200 text-zinc-900 placeholder:text-zinc-400 focus:border-violet-400/40"
                      )}
                    />
                  </div>
                </div>

                {/* Save Button */}
                <div className="p-5 pt-3 border-t border-border/50">
                  <button
                    onClick={handleSave}
                    disabled={isSaving}
                    className={cn(
                      "w-full py-3.5 rounded-xl text-white text-sm font-bold transition-all active:scale-[0.98] flex items-center justify-center gap-2",
                      styles.accentBtn,
                      isSaving && "opacity-60 pointer-events-none"
                    )}
                  >
                    {isSaving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    {isSaving ? t('common.loading') : t('progress.logExercise')}
                  </button>
                </div>

                {/* Safe area */}
                <div className="h-[env(safe-area-inset-bottom,0px)]" />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}
