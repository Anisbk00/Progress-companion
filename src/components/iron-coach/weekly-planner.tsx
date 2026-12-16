'use client';

/**
 * Precision Weekly Planner - Theme-Aware UI
 * 
 * A streamlined interface for viewing AI-generated weekly plans
 * with theme support (dark, light, gymbro, gymgirl).
 */

import { PlanSetup } from './plan-setup';
import { parseOptions, suggestPlan, type PlanOptions } from '@/lib/iron-coach/plan-options';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Dumbbell, Utensils, Moon, Pill, 
  Flame, Loader2, Target, Droplets, Brain,
  AlertCircle, Coffee, Sun, Sunset, Info, ChevronDown, ChevronUp,
  Zap, Activity, RefreshCw, Clock,
  ChevronLeft, ChevronRight
} from 'lucide-react';
import { subWeeks, addWeeks, startOfWeek, endOfWeek, getISOWeek, getISOWeekYear, format } from 'date-fns';
import { cn } from '@/lib/utils';
import { useLocale } from '@/lib/i18n/locale-context';
import { LOCALE_BCP47 } from '@/lib/i18n/translations';
import { apiFetch } from '@/lib/mobile-api';
import { useCurrentTheme } from '@/hooks/use-current-theme';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

interface Exercise {
  name: string;
  type: string;
  sets: number;
  reps: string;
  weight_kg?: number;
  notes?: string;
}

interface FoodItem {
  name: string;
  quantity?: number;
  unit?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

interface Meal {
  meal_type: string;
  time?: string;
  description?: string;
  foods: FoodItem[];
  total_calories: number;
  total_protein: number;
  total_carbs?: number;
  total_fat?: number;
}

interface Workout {
  cardio_minutes?: number;
  focus: string;
  duration_minutes: number;
  estimated_calories_burned: number;
  intensity: string;
  exercises: Exercise[];
  warm_up?: string;
  cool_down?: string;
  coach_notes?: string;
}

interface Nutrition {
  target_calories: number;
  target_protein: number;
  target_carbs: number;
  target_fat: number;
  meals: Meal[];
  hydration_ml: number;
}

interface DailyPlan {
  date: string;
  day_name: string;
  is_workout_day: boolean;
  workout: Workout | null;
  nutrition: Nutrition;
  sleep: { target_bedtime: string; target_wake_time: string; target_duration_hours: number };
  supplements: Array<{ name: string; dose: string; timing: string }>;
  coach_message: string;
  confidence: number;
}

interface WeeklyPlan {
  preferences?: PlanOptions;
  week_start: string;
  week_end: string;
  plan_confidence: number;
  generation_reasoning: string;
  weekly_overview: {
    total_workout_days: number;
    total_rest_days: number;
    weekly_calorie_target: number;
    weekly_protein_target: number;
    focus_areas: string[];
    weekly_strategy: string;
  };
  daily_plan: DailyPlan[];
  recommendations?: Array<{ category: string; priority: string; recommendation: string; reasoning: string }>;
  weekly_nutrition_summary?: {
    avg_daily_calories: number;
    avg_daily_protein: number;
    avg_daily_carbs?: number;
    avg_daily_fat?: number;
    training_day_calories: number;
    rest_day_calories: number;
  };
  weekly_workout_summary?: {
    training_split: string;
    volume_level: string;
    intensity_progression: string;
  };
}

interface WeeklyPlannerProps {
  theme?: string;
  onClose?: () => void;
}

// useCurrentTheme is now imported from @/hooks/use-current-theme (singleton observer)

// ═══════════════════════════════════════════════════════════════
// THEME-AWARE STYLES
// ═══════════════════════════════════════════════════════════════

function getThemeStyles(theme: string) {
  switch (theme) {
    case 'gymbro':
      return {
        container: 'bg-[#050607]',
        header: 'border-red-900/50',
        card: 'bg-[#0A0C0E] border-red-900/30',
        cardAlt: 'bg-[#080A0C]',
        text: 'text-white',
        textMuted: 'text-zinc-400',
        textSub: 'text-red-300/70',
        accent: 'text-red-400',
        accentBg: 'bg-red-500/10 border-red-500/20',
        accentText: 'text-red-100',
        border: 'border-red-900/30',
        borderMuted: 'border-red-900/20',
        button: 'bg-red-500',
        buttonRing: 'ring-red-500/50',
        tabBg: 'bg-[#0A0C0E]',
        proteinColor: 'text-red-400',
        carbsColor: 'text-amber-400',
        fatColor: 'text-blue-400',
        calColor: 'text-red-400',
        proteinBar: 'bg-red-500',
        carbsBar: 'bg-amber-500',
        fatBar: 'bg-blue-500',
        barBg: 'bg-red-900/30',
        icon: 'text-red-400',
        selected: 'bg-red-500 text-white',
        today: 'bg-[#121517] text-red-400 ring-1 ring-red-500/50',
        unselected: 'bg-[#121517]/50 text-zinc-400 hover:bg-[#121517]',
      };
    case 'gymgirl':
      return {
        container: 'bg-[#12102B]',
        header: 'border-[#E84393]/25',
        card: 'bg-[#1A1740] border-[#E84393]/20',
        cardAlt: 'bg-[#1F1B4B]/80',
        text: 'text-[#E4E0F5]',
        textMuted: 'text-[#8B85B5]',
        textSub: 'text-[#E84393]',
        accent: 'text-[#E84393]',
        accentBg: 'bg-[#252050] border-[#E84393]/25',
        accentText: 'text-[#E4E0F5]',
        border: 'border-[#E84393]/25',
        borderMuted: 'border-[#E84393]/15',
        button: 'bg-gradient-to-r from-[#E84393] to-[#6B7BF7]',
        buttonRing: 'ring-[#E84393]/50',
        tabBg: 'bg-[#1F1B4B]/80',
        proteinColor: 'text-[#E84393]',
        carbsColor: 'text-amber-400',
        fatColor: 'text-[#4F6BF7]',
        calColor: 'text-[#F472B6]',
        proteinBar: 'bg-[#E84393]',
        carbsBar: 'bg-amber-400',
        fatBar: 'bg-[#4F6BF7]',
        barBg: 'bg-[#252050]',
        icon: 'text-[#E84393]',
        selected: 'bg-gradient-to-r from-[#E84393] to-[#6B7BF7] text-white',
        today: 'bg-[#1F1B4B] text-[#E84393] ring-1 ring-[#E84393]/50',
        unselected: 'bg-[#1F1B4B]/50 text-[#8B85B5] hover:bg-[#1F1B4B]',
      };
    case 'light':
      return {
        container: 'bg-white',
        header: 'border-zinc-200',
        card: 'bg-zinc-50 border-zinc-200',
        cardAlt: 'bg-zinc-100/50',
        text: 'text-zinc-900',
        textMuted: 'text-zinc-500',
        textSub: 'text-zinc-600',
        accent: 'text-violet-500',
        accentBg: 'bg-violet-50 border-violet-200',
        accentText: 'text-violet-900',
        border: 'border-zinc-200',
        borderMuted: 'border-zinc-100',
        button: 'bg-violet-500',
        buttonRing: 'ring-violet-400/50',
        tabBg: 'bg-zinc-100',
        proteinColor: 'text-red-500',
        carbsColor: 'text-amber-500',
        fatColor: 'text-blue-500',
        calColor: 'text-violet-500',
        proteinBar: 'bg-red-500',
        carbsBar: 'bg-amber-500',
        fatBar: 'bg-blue-500',
        barBg: 'bg-zinc-200',
        icon: 'text-violet-500',
        selected: 'bg-violet-500 text-white',
        today: 'bg-zinc-100 text-violet-500 ring-1 ring-violet-400/50',
        unselected: 'bg-zinc-100/50 text-zinc-500 hover:bg-zinc-100',
      };
    default: // dark
      return {
        container: 'bg-zinc-900',
        header: 'border-zinc-800',
        card: 'bg-zinc-800/50 border-zinc-700',
        cardAlt: 'bg-zinc-800/30',
        text: 'text-white',
        textMuted: 'text-zinc-400',
        textSub: 'text-zinc-500',
        accent: 'text-violet-400',
        accentBg: 'bg-violet-500/10 border-violet-500/20',
        accentText: 'text-violet-100',
        border: 'border-zinc-700',
        borderMuted: 'border-zinc-800',
        button: 'bg-violet-500',
        buttonRing: 'ring-violet-500/50',
        tabBg: 'bg-zinc-800',
        proteinColor: 'text-red-400',
        carbsColor: 'text-yellow-400',
        fatColor: 'text-blue-400',
        calColor: 'text-violet-400',
        proteinBar: 'bg-red-500',
        carbsBar: 'bg-yellow-500',
        fatBar: 'bg-blue-500',
        barBg: 'bg-zinc-700',
        icon: 'text-violet-500',
        selected: 'bg-violet-500 text-white',
        today: 'bg-zinc-800 text-violet-400 ring-1 ring-violet-500/50',
        unselected: 'bg-zinc-800/50 text-zinc-400 hover:bg-zinc-800',
      };
  }
}

// ═══════════════════════════════════════════════════════════════
// HELPER COMPONENTS
// ═══════════════════════════════════════════════════════════════

function MealIcon({ type }: { type: string }) {
  const lower = type.toLowerCase();
  if (lower.includes('breakfast')) return <Coffee className="w-4 h-4" />;
  if (lower.includes('lunch')) return <Sun className="w-4 h-4" />;
  if (lower.includes('dinner')) return <Sunset className="w-4 h-4" />;
  return <Utensils className="w-4 h-4" />;
}

function MacroBar({ protein, carbs, fat, calories, styles, t }: { 
  protein: number; 
  carbs: number; 
  fat: number; 
  calories: number;
  styles: ReturnType<typeof getThemeStyles>;
  t: (key: import('@/lib/i18n/translations').TranslationKey) => string;
}) {
  const total = protein * 4 + carbs * 4 + fat * 9;
  const proteinPct = total > 0 ? (protein * 4 / total) * 100 : 33;
  const carbsPct = total > 0 ? (carbs * 4 / total) * 100 : 33;
  const fatPct = total > 0 ? (fat * 9 / total) * 100 : 34;

  return (
    <div className="space-y-2">
      <div className={cn("flex h-2 rounded-full overflow-hidden", styles.barBg)}>
        <div className={styles.proteinBar} style={{ width: `${proteinPct}%` }} />
        <div className={styles.carbsBar} style={{ width: `${carbsPct}%` }} />
        <div className={styles.fatBar} style={{ width: `${fatPct}%` }} />
      </div>
      <div className="grid grid-cols-4 gap-2 text-center">
        <div>
          <div className={cn("text-lg font-bold", styles.proteinColor)}>{protein}g</div>
          <div className={cn("text-xs", styles.textMuted)}>{t('planner.macro.protein')}</div>
        </div>
        <div>
          <div className={cn("text-lg font-bold", styles.carbsColor)}>{carbs}g</div>
          <div className={cn("text-xs", styles.textMuted)}>{t('planner.macro.carbs')}</div>
        </div>
        <div>
          <div className={cn("text-lg font-bold", styles.fatColor)}>{fat}g</div>
          <div className={cn("text-xs", styles.textMuted)}>{t('planner.macro.fat')}</div>
        </div>
        <div>
          <div className={cn("text-lg font-bold", styles.calColor)}>{calories}</div>
          <div className={cn("text-xs", styles.textMuted)}>{t('planner.macro.cal')}</div>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// WHY THIS PLAN SECTION
// ═══════════════════════════════════════════════════════════════

function WhyThisPlanSection({ plan, styles, t }: { plan: WeeklyPlan; styles: ReturnType<typeof getThemeStyles>; t: (key: import('@/lib/i18n/translations').TranslationKey) => string }) {
  const [isExpanded, setIsExpanded] = useState(false);
  
  const overview = plan?.weekly_overview || { total_workout_days: 4, total_rest_days: 3, weekly_calorie_target: 0, weekly_protein_target: 0, focus_areas: [], weekly_strategy: '' };
  const recommendations = plan?.recommendations || [];
  const workoutSummary = plan.weekly_workout_summary;
  const nutritionSummary = plan.weekly_nutrition_summary;

  return (
    <div className={cn("border-b", styles.border)}>
      {/* Header - Always visible */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className={cn("w-full px-4 py-3 flex items-center justify-between transition-colors", styles.cardAlt, "hover:opacity-80")}
      >
        <div className="flex items-center gap-2">
          <Info className={cn("w-4 h-4", styles.icon)} />
          <span className={cn("text-sm font-medium", styles.text)}>{t('planner.whyThisPlan')}</span>
        </div>
        {isExpanded ? (
          <ChevronUp className={cn("w-4 h-4", styles.textMuted)} />
        ) : (
          <ChevronDown className={cn("w-4 h-4", styles.textMuted)} />
        )}
      </button>
      
      {/* Expandable Content */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 space-y-3">
              {/* Main Reasoning */}
              {plan.generation_reasoning && (
                <div className={cn("p-3 rounded-lg border", styles.accentBg)}>
                  <p className={cn("text-sm", styles.accentText)}>{plan.generation_reasoning}</p>
                </div>
              )}
              
              {/* Key Decisions Grid */}
              <div className="grid grid-cols-2 gap-2">
                <div className={cn("p-3 rounded-lg", styles.card)}>
                  <div className="flex items-center gap-2 mb-1">
                    <Dumbbell className={cn("w-3.5 h-3.5", styles.proteinColor)} />
                    <span className={cn("text-xs", styles.textMuted)}>{t('planner.why.training')}</span>
                  </div>
                  <p className={cn("text-sm font-medium", styles.text)}>{t('planner.why.daysPerWeek').replace('{days}', String(overview.total_workout_days))}</p>
                  <p className={cn("text-xs mt-0.5", styles.textSub)}>{workoutSummary?.training_split || t('planner.why.balancedSplit')}</p>
                </div>
                
                <div className={cn("p-3 rounded-lg", styles.card)}>
                  <div className="flex items-center gap-2 mb-1">
                    <Utensils className={cn("w-3.5 h-3.5", styles.carbsColor)} />
                    <span className={cn("text-xs", styles.textMuted)}>{t('planner.why.nutrition')}</span>
                  </div>
                  <p className={cn("text-sm font-medium", styles.text)}>{t('planner.why.calPerDay').replace('{cal}', String(nutritionSummary?.avg_daily_calories || Math.round(overview.weekly_calorie_target / 7)))}</p>
                  <p className={cn("text-xs mt-0.5", styles.textSub)}>{nutritionSummary?.avg_daily_protein || Math.round(overview.weekly_protein_target / 7)}g {t('planner.why.protein')}</p>
                </div>
                
                <div className={cn("p-3 rounded-lg", styles.card)}>
                  <div className="flex items-center gap-2 mb-1">
                    <Activity className="w-3.5 h-3.5 text-green-400" />
                    <span className={cn("text-xs", styles.textMuted)}>{t('planner.why.intensity')}</span>
                  </div>
                  <p className={cn("text-sm font-medium capitalize", styles.text)}>{workoutSummary?.volume_level || t('planner.why.moderate')}</p>
                  <p className={cn("text-xs mt-0.5", styles.textSub)}>{workoutSummary?.intensity_progression || t('planner.why.steadyProgress')}</p>
                </div>
                
                <div className={cn("p-3 rounded-lg", styles.card)}>
                  <div className="flex items-center gap-2 mb-1">
                    <Moon className="w-3.5 h-3.5 text-indigo-400" />
                    <span className={cn("text-xs", styles.textMuted)}>{t('planner.why.recovery')}</span>
                  </div>
                  <p className={cn("text-sm font-medium", styles.text)}>{t('planner.why.restDays').replace('{days}', String(overview.total_rest_days))}</p>
                  <p className={cn("text-xs mt-0.5", styles.textSub)}>{t('planner.why.essentialForGrowth')}</p>
                </div>
              </div>
              
              {/* Key Recommendations */}
              {recommendations.length > 0 && (
                <div className="space-y-2">
                  <h4 className={cn("text-xs font-semibold uppercase tracking-wider", styles.textMuted)}>{t('planner.why.keyFocusAreas')}</h4>
                  {recommendations.slice(0, 3).map((rec, i) => (
                    <div key={i} className={cn("flex items-start gap-2 p-2 rounded-lg", styles.cardAlt)}>
                      <div className={cn(
                        "w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5",
                        rec.priority === 'high' ? 'bg-red-500/20 text-red-400' :
                        rec.priority === 'medium' ? 'bg-yellow-500/20 text-yellow-400' :
                        'bg-blue-500/20 text-blue-400'
                      )}>
                        <Zap className="w-3 h-3" />
                      </div>
                      <div>
                        <p className={cn("text-sm", styles.text)}>{rec.recommendation}</p>
                        <p className={cn("text-xs mt-0.5", styles.textSub)}>{rec.reasoning}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              
              {/* Focus Areas Tags */}
              {overview.focus_areas && overview.focus_areas.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {overview.focus_areas.map((area, i) => (
                    <Badge key={i} variant="outline" className={cn("text-xs", styles.card)}>
                      {area.replace(/_/g, ' ')}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════

export function WeeklyPlanner({ theme: propTheme }: WeeklyPlannerProps) {
  const detectedTheme = useCurrentTheme();
  const theme = propTheme || detectedTheme;
  const styles = useMemo(() => getThemeStyles(theme), [theme]);
  const { t, locale, formatDateShort } = useLocale();
  
  const [editing, setEditing] = useState(false);
  const [suggested, setSuggested] = useState<PlanOptions>(()=>suggestPlan());
  const [plan, setPlan] = useState<WeeklyPlan | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const [generationSource, setGenerationSource] = useState<'ai' | 'fallback' | 'cached' | 'auto' | null>(null);
  const [aiErrors, setAiErrors] = useState<Array<{ attempt: string; stage: string; error: string }> | null>(null);
  const [regenerationsRemaining, setRegenerationsRemaining] = useState(2); // Renamed semantically: total generations remaining this week (max 2)

  // Week navigation state — same pattern as WeightProgressTracker
  const [currentWeekStart, setCurrentWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const currentWeek = getISOWeek(currentWeekStart);
  const currentYear = getISOWeekYear(currentWeekStart);
  const isCurrentWeek = currentWeek === getISOWeek(new Date()) && currentYear === getISOWeekYear(new Date());
  const weekLabel = t('planner.weekRange').replace('{start}', formatDateShort(currentWeekStart)).replace('{end}', formatDateShort(endOfWeek(currentWeekStart, { weekStartsOn: 1 })));

  const goPrevWeek = useCallback(() => setCurrentWeekStart(d => subWeeks(d, 1)), []);
  const goNextWeek = useCallback(() => setCurrentWeekStart(d => addWeeks(d, 1)), []);
  const goToday = useCallback(() => setCurrentWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 })), []);

  const pending = useRef<AbortController | null>(null);
  const loadPlan = useCallback(async (forceRegenerate = false, preferences?: PlanOptions) => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    const week = format(currentWeekStart, 'yyyy-MM-dd');
    const history = week !== format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd');
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const url = '/api/iron-coach/weekly-planner?week_start=' + week +
      (history || preferences ? '' : '&setup=1&timeZone=' + encodeURIComponent(zone));
    setError(null);
    setErrorMessage(null);
    setToastMessage(null);
    setIsRegenerating(!!preferences);
    setIsLoading(!preferences);
    if (!preferences) {
      setEditing(false);
      setPlan(null);
      setSelectedDayIndex(0);
    }

    const apply = (data: any) => {
      const days = data?.plan?.daily_plan;
      if (!data?.success || !Array.isArray(days) || !days.length) throw new Error('Invalid plan');
      if (signal.aborted) return;
      setEditing(false);
      setPlan(data.plan);
      setGenerationSource(data.generation_source || 'cached');
      setAiErrors(data.ai_errors || null);
      setRegenerationsRemaining(history ? 0 : data.regenerations_remaining ?? 1);
      const today = format(new Date(), 'yyyy-MM-dd');
      setSelectedDayIndex(Math.max(0, days.findIndex(day => day.date === today)));
      if (data.generation_source === 'template') setToastMessage(t('planner.toast.aiBusyTemplate'));
    };
    try {
      const response = await apiFetch(url, history || !preferences ? { method: 'GET', signal } : {
        method: 'POST', signal, body: JSON.stringify({ force_regenerate: forceRegenerate, timeZone: zone, preferences }),
      });
      if (signal.aborted) return;
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        if (signal.aborted) return;
        if (data?.error === 'regeneration_limit' || data?.error === 'generation_limit') {
          setRegenerationsRemaining(0);
          setErrorMessage(t('planner.error.weeklyLimitReached'));
          setError('regeneration_limit');
          return;
        }
        throw new Error('Planner unavailable');
      }
      const type = response.headers.get('content-type') || '';
      if (type.includes('application/json')) {
        const data = await response.json();
        if (signal.aborted) return;
        if (!history && !preferences && data.success) {
          setSuggested(parseOptions(data.suggested) || suggestPlan());
          if (!data.plan) {
            setRegenerationsRemaining(data.regenerations_remaining ?? 2);
            setEditing(true);
            return;
          }
        }
        if (history && data.success && !data.plan) {
          setError('no_history');
          return;
        }
        apply(data);
        return;
      }
      if (!response.body) throw new Error('Missing stream');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        while (!signal.aborted) {
          const { value, done } = await reader.read();
          if (signal.aborted) return;
          buffer += decoder.decode(value, { stream: !done });
          const lines = buffer.split('\n');
          buffer = done ? '' : lines.pop() || '';
          for (const line of lines) {
            if (!line.trim()) continue;
            const msg = JSON.parse(line);
            if (msg.type === 'error') throw new Error('Generation failed');
            if (msg.type === 'done') {
              apply(msg);
              return;
            }
          }
          if (done) throw new Error('Incomplete stream');
        }
      } finally {
        void reader.cancel().catch(() => {});
      }
    } catch {
      if (signal.aborted) return;
      if (forceRegenerate) {
        setErrorMessage(t('planner.toast.somethingWrong'));
        return;
      }
      if (!history && preferences) {
        try {
          const cached = await apiFetch(url, { method: 'GET', signal });
          if (cached.ok) {
            apply(await cached.json());
            return;
          }
        } catch { /* Show retry below. */ }
      }
      if (!signal.aborted) {
        if (preferences) setErrorMessage(t('planner.toast.somethingWrong'));
        else setError('ai_unavailable');
      }
    } finally {
      if (!signal.aborted) {
        setIsLoading(false);
        setIsRegenerating(false);
      }
    }
  }, [currentWeekStart, locale]);

  const handleRegenerate = () => {
    if (isCurrentWeek && !isRegenerating && regenerationsRemaining > 0) setEditing(true);
  };

  useEffect(() => {
    setIsLoading(true);
    const timer = setTimeout(() => { void loadPlan(); }, 0);
    return () => { clearTimeout(timer); pending.current?.abort(); };
  }, [loadPlan]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const currentDay = plan?.daily_plan[selectedDayIndex];

  if (editing && isCurrentWeek && !isLoading) {
    return <PlanSetup locale={locale} week={weekLabel} suggested={suggested}
      initial={parseOptions(plan?.preferences) || suggested}
      busy={isRegenerating} remaining={regenerationsRemaining} error={errorMessage}
      previous={goPrevWeek} cancel={plan ? () => { setEditing(false); setErrorMessage(null); } : undefined}
      submit={preferences => { if (!isRegenerating) void loadPlan(!!plan, preferences); }} />;
  }

  // Loading state — show planner shell with skeleton content instead of full-screen spinner
  if (isLoading) {
    return (
      <div className={cn("flex flex-col h-full min-h-0", styles.container)}>
        {/* Week Navigator skeleton */}
        <div className={cn("shrink-0 px-4 py-3 border-b", styles.header)}>
          <div className="flex items-center gap-2 mb-2">
            <div className="w-7 h-7 rounded-lg" style={{ backgroundColor: 'rgba(128,128,128,0.15)' }} />
            <div className="flex-1 text-center">
              <div className={cn("text-sm font-semibold", styles.text)}>
                {t('planner.week')} {currentWeek} <span className={cn("font-normal", styles.textMuted)}>({currentYear})</span>
              </div>
              <div className={cn("text-[11px]", styles.textMuted)}>{weekLabel}</div>
            </div>
            <div className={cn("w-7 h-7 rounded-lg opacity-30", isCurrentWeek && "opacity-30")} style={{ backgroundColor: 'rgba(128,128,128,0.15)' }} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <Flame className={cn("w-3.5 h-3.5 shrink-0 animate-pulse", styles.icon)} />
              <div className={cn("h-3 w-16 rounded animate-pulse", styles.cardAlt)} />
            </div>
            <div className={cn("h-6 w-24 rounded-lg animate-pulse", styles.cardAlt)} />
          </div>
        </div>

        {/* Day Selector skeleton pills */}
        <div className={cn("shrink-0 px-3 py-1.5 border-b", styles.border)}>
          <div className="flex gap-1">
            {Array.from({ length: 7 }).map((_, i) => (
              <div
                key={i}
                className={cn(
                  "flex flex-col items-center px-2.5 py-1 rounded-lg shrink-0 min-w-[38px] animate-pulse",
                  styles.cardAlt
                )}
              >
                <div className="h-2 w-4 rounded mb-1" style={{ backgroundColor: 'rgba(128,128,128,0.2)' }} />
                <div className="h-4 w-4 rounded" style={{ backgroundColor: 'rgba(128,128,128,0.2)' }} />
              </div>
            ))}
          </div>
        </div>

        {/* Tab skeleton */}
        <div className={cn("shrink-0 w-full grid grid-cols-3 border-b", styles.tabBg, styles.border)}>
          {[t('planner.tabs.workout'), t('planner.tabs.nutrition'), t('planner.tabs.recovery')].map((tab) => (
            <div key={tab} className={cn("flex items-center justify-center gap-1 py-2 text-sm", styles.textMuted)}>
              {tab}
            </div>
          ))}
        </div>

        {/* Content skeleton */}
        <div className="flex-1 p-4 space-y-3 overflow-hidden">
          <div className={cn("h-20 rounded-lg animate-pulse", styles.cardAlt)} />
          <div className={cn("h-16 rounded-lg animate-pulse", styles.cardAlt)} />
          <div className={cn("h-12 rounded-lg animate-pulse", styles.cardAlt)} />
          <div className={cn("h-12 rounded-lg animate-pulse", styles.cardAlt)} />
        </div>

        {/* Loading indicator at bottom */}
        <div className="shrink-0 flex items-center justify-center gap-2 py-2">
          <Loader2 className={cn("w-4 h-4 animate-spin", styles.icon)} />
          <span className={cn("text-xs", styles.textMuted)}>{t('planner.buildingPlan')}</span>
        </div>
      </div>
    );
  }

  if (!isCurrentWeek && !plan && error) {
    return (
      <div className={cn("flex flex-col items-center justify-center h-full gap-3 p-6", styles.container)}>
        <p className={styles.text}>{weekLabel}</p>
        <p role="status" className={styles.textMuted}>{error === 'no_history'
          ? (locale === 'fr' ? 'Aucun programme enregistré cette semaine.' : locale === 'ar' ? 'لا توجد خطة محفوظة لهذا الأسبوع' : 'No plan saved for this week.')
          : t('planner.error.somethingWrong')}</p>
        <div className="flex items-center gap-3">
          <button className="p-3" onClick={goPrevWeek}>−1 {t('planner.week')}</button>
          <button className="p-3 underline" onClick={goToday}>{t('common.today')}</button>
          <button className="p-3" onClick={goNextWeek}>+1 {t('planner.week')}</button>
        </div>
        {error !== 'no_history' && <button className="p-3" onClick={() => loadPlan()}>{t('planner.error.tryAgain')}</button>}
      </div>
    );
  }

  // AI unavailable error — only when no plan exists
  if ((error === 'ai_unavailable') && !plan) {
    return (
      <div className={cn("flex flex-col items-center justify-center h-full p-8", styles.container)}>
        <AlertCircle className="w-10 h-10 mb-4 text-amber-500" />
        <div className={cn("text-lg font-semibold mb-2", styles.text)}>{t('planner.error.aiUnavailable')}</div>
        <div className={cn("text-sm mb-4 text-center max-w-xs", styles.textMuted)}>{errorMessage || t('planner.error.aiUnavailableDesc')}</div>
        <button
          onClick={() => { setError(null); setErrorMessage(null); loadPlan(); }}
          className={cn(
            "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white",
            "hover:opacity-80 transition-all",
            styles.button
          )}
        >
          <RefreshCw className="w-4 h-4" />
          {t('planner.error.tryAgain')}
        </button>
      </div>
    );
  }

  // Generic error (no plan)
  if (error && !plan) {
    return (
      <div className={cn("flex flex-col items-center justify-center h-full p-8", styles.container)}>
        <AlertCircle className="w-10 h-10 mb-4 text-red-400" />
        <div className={cn("text-lg font-semibold mb-2", styles.text)}>{t('planner.error.somethingWrong')}</div>
        <div className={cn("text-sm mb-4 text-center max-w-xs", styles.textMuted)}>{errorMessage || t('planner.error.tryAgainLater')}</div>
        <button
          onClick={() => { setError(null); setErrorMessage(null); loadPlan(); }}
          className={cn(
            "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white",
            "hover:opacity-80 transition-all",
            styles.button
          )}
        >
          <RefreshCw className="w-4 h-4" />
          {t('planner.error.tryAgain')}
        </button>
      </div>
    );
  }

  // Final null guard — prevent crash if plan is null (race condition / 503)
  if (!plan) {
    return (
      <div className={cn("flex flex-col items-center justify-center h-full p-8", styles.container)}>
        <AlertCircle className="w-10 h-10 mb-4 text-amber-500" />
        <div className={cn("text-lg font-semibold mb-2", styles.text)}>{t('planner.error.loadingPlan')}</div>
        <div className={cn("text-sm", styles.textMuted)}>{t('planner.error.loadingPlanDesc')}</div>
      </div>
    );
  }

  const overview = plan.weekly_overview;

  return (
    <div className={cn("flex flex-col h-full min-h-0 relative", styles.container)}>
      {/* Toast notification — inline flow, not absolute (parent clips overflow) */}
      {toastMessage && (
        <div style={{
          margin: '8px', padding: '8px 12px', borderRadius: '8px', flexShrink: 0,
          backgroundColor: 'rgba(245, 158, 11, 0.95)', color: 'white',
          fontSize: '12px', fontWeight: 600, boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
          textAlign: 'center',
        }}>
          {toastMessage}
        </div>
      )}

      {/* Regenerating overlay spinner on button area */}

      {/* AI Success Badge */}
      {(generationSource === 'ai' || generationSource === 'auto') && (
        <div className={cn("shrink-0 px-4 py-1.5 border-b", styles.border)}>
          <div className="flex items-center gap-1.5">
            <Brain className={cn("w-3.5 h-3.5 text-emerald-500")} />
            <span className={cn("text-[11px] font-medium text-emerald-600 dark:text-emerald-400")}>
              {t('planner.badge.aiGenerated')}{generationSource === 'auto' ? ` ${t('planner.badge.auto')}` : ''}
            </span>
          </div>
        </div>
      )}

      {/* Cached Plan Badge */}
      {generationSource === 'cached' && (
        <div className={cn("shrink-0 px-4 py-1.5 border-b", styles.border)}>
          <div className="flex items-center gap-1.5">
            <Clock className={cn("w-3.5 h-3.5", styles.textMuted)} />
            <span className={cn("text-[11px] font-medium", styles.textMuted)}>
              {t('planner.badge.cached')}
            </span>
          </div>
        </div>
      )}

      {/* Week Navigator + Plan info */}
      <div className={cn("shrink-0 px-4 py-3 border-b", styles.header)}>
        <div className="flex items-center gap-2 mb-2">
          <button onClick={goPrevWeek} className="p-1.5 rounded-lg active:scale-95 transition-all" style={{ backgroundColor: 'rgba(128,128,128,0.15)' }}>
            <ChevronLeft className={cn("w-4 h-4", styles.textMuted)} />
          </button>
          <div className="flex-1 text-center">
            <p className={cn("text-sm font-semibold", styles.text)}>
              {t('planner.week')} {currentWeek} <span className={cn("font-normal", styles.textMuted)}>({currentYear})</span>
            </p>
            <p className={cn("text-[11px]", styles.textMuted)}>{weekLabel}</p>
          </div>
          <button onClick={goNextWeek} className={cn("p-1.5 rounded-lg active:scale-95 transition-all", isCurrentWeek && "opacity-30 pointer-events-none")} style={{ backgroundColor: 'rgba(128,128,128,0.15)' }} disabled={isCurrentWeek}>
            <ChevronRight className={cn("w-4 h-4", styles.textMuted)} />
          </button>
          {!isCurrentWeek && (
            <button onClick={goToday} className="px-2 py-1 text-[10px] font-medium rounded-lg active:scale-95 transition-all" style={{ backgroundColor: 'rgba(128,128,128,0.15)' }}>
              {t('common.today')}
            </button>
          )}
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 min-w-0 truncate">
            <Flame className={cn("w-3.5 h-3.5 shrink-0", styles.icon)} />
            <Badge variant="outline" className={cn("text-[10px] shrink-0", styles.card)}>
              {Math.round((plan.plan_confidence || 0.7) * 100)}%
            </Badge>
            <span className={cn("flex items-center gap-0.5 text-[10px] shrink-0", styles.textMuted)}>
              <Dumbbell className="w-2.5 h-2.5" />
              {overview?.total_workout_days ?? 4} {t('planner.workout')}
            </span>
            <span className={cn("flex items-center gap-0.5 text-[10px] shrink-0", styles.textMuted)}>
              <Moon className="w-2.5 h-2.5" />
              {overview?.total_rest_days ?? 3} {t('planner.rest')}
            </span>
          </div>
          <button
            onClick={handleRegenerate}
            hidden={!isCurrentWeek} disabled={!isCurrentWeek || isRegenerating || regenerationsRemaining <= 0}
            className={cn(
              "flex items-center gap-1 shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-medium transition-all",
              "hover:opacity-80 disabled:opacity-40 disabled:cursor-not-allowed",
              styles.button
            )}
          >
            <RefreshCw className={cn("w-3 h-3", isRegenerating && "animate-spin")} />
            <span>
              {isRegenerating ? t('planner.generating') : regenerationsRemaining <= 0 ? t('planner.weeklyLimit') : t('planner.newPlan').replace('{n}', String(regenerationsRemaining))}
            </span>
          </button>
        </div>
      </div>

      {/* Why This Plan Section */}
      <WhyThisPlanSection plan={plan} styles={styles} t={t} />

      {/* Day Selector - Compact Pills */}
      <div className={cn("shrink-0 px-3 py-1.5 border-b", styles.border)}>
        <div className="flex gap-1 overflow-x-auto scrollbar-hide">
          {plan.daily_plan?.map((day, index) => {
            const today = format(new Date(), 'yyyy-MM-dd');
            const isToday = day.date === today;
            const isSelected = index === selectedDayIndex;
            
            return (
              <button
                key={day.date}
                onClick={() => setSelectedDayIndex(index)}
                className={cn(
                  "flex flex-col items-center px-2.5 py-1 rounded-lg text-[10px] font-medium transition-all shrink-0 min-w-[38px]",
                  isSelected 
                    ? styles.selected
                    : isToday 
                      ? styles.today
                      : styles.unselected
                )}
              >
                <span className="text-[11px] uppercase tracking-wider">{new Intl.DateTimeFormat(LOCALE_BCP47[locale], { weekday: 'short' }).format(new Date(day.date + 'T12:00:00'))}</span>
                <span className={cn("text-sm", day.is_workout_day && "font-bold")}>
                  {day.is_workout_day && day.workout ? '💪' : '😴'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content - Tabbed */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {currentDay && (
          <Tabs defaultValue="workout" className="w-full h-full flex flex-col">
            <TabsList className={cn("shrink-0 w-full grid grid-cols-3 rounded-none border-b", styles.tabBg, styles.border)}>
              <TabsTrigger value="workout" className={cn("data-[state=active]:", styles.tabBg)}>
                <Dumbbell className="w-4 h-4 mr-1" />
                {t('planner.tabs.workout')}
              </TabsTrigger>
              <TabsTrigger value="nutrition" className={cn("data-[state=active]:", styles.tabBg)}>
                <Utensils className="w-4 h-4 mr-1" />
                {t('planner.tabs.nutrition')}
              </TabsTrigger>
              <TabsTrigger value="recovery" className={cn("data-[state=active]:", styles.tabBg)}>
                <Moon className="w-4 h-4 mr-1" />
                {t('planner.tabs.recovery')}
              </TabsTrigger>
            </TabsList>

            {/* Workout Tab */}
            <TabsContent value="workout" className="flex-1 min-h-0 overflow-y-auto p-4 mt-0">
              {currentDay.is_workout_day !== false && currentDay.workout ? (
                <div className="space-y-4">
                  {/* Coach Message */}
                  <Card className={cn("border", styles.card)}>
                    <CardContent className="p-3">
                      <div className="flex items-start gap-2">
                        <Brain className={cn("w-4 h-4 shrink-0 mt-0.5", styles.icon)} />
                        <p className={cn("text-sm", styles.textMuted)}>{currentDay.coach_message}</p>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Workout Summary */}
                  <Card className={cn("border", styles.card)}>
                    <CardHeader className="pb-2 pt-3 px-3">
                      <CardTitle className={cn("text-base flex items-center justify-between", styles.text)}>
                        <span>{currentDay.workout.focus}</span>
                        <Badge variant="secondary" className="text-xs">
                          {currentDay.workout.duration_minutes} {t('planner.workoutTab.min')}
                        </Badge>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pb-3 px-3">
                      <div className={cn("flex gap-4 text-xs mb-3", styles.textMuted)}>
                        {currentDay.workout.cardio_minutes != null
                          ? <span>{locale === 'ar' ? 'كارديو' : 'Cardio'} · {currentDay.workout.cardio_minutes} {t('planner.workoutTab.min')}</span>
                          : <span>🔥 {currentDay.workout.estimated_calories_burned} {t('planner.workoutTab.cal')}</span>}
                        <span>⚡ {currentDay.workout.intensity}</span>
                      </div>
                      
                      {/* Exercise List */}
                      <div className="space-y-2">
                        {currentDay.workout.exercises?.slice(0, 5).map((ex, i) => (
                          <div key={i} className={cn("flex items-center justify-between p-2 rounded-lg", styles.cardAlt)}>
                            <div>
                              <div className={cn("font-medium text-sm", styles.text)}>{ex.name}</div>
                              <div className={cn("text-xs", styles.textSub)}>
                                {t('planner.workoutTab.setsReps').replace('{sets}', String(ex.sets)).replace('{reps}', ex.reps)}{ex.weight_kg ? ` ${t('planner.workoutTab.atWeight').replace('{weight}', String(ex.weight_kg))}` : ''}
                              </div>
                            </div>
                            <Badge variant="outline" className={cn("text-[10px]", styles.card)}>{ex.type}</Badge>
                          </div>
                        ))}
                      </div>

                      {currentDay.workout.warm_up && (
                        <div className={cn("mt-3 text-xs", styles.textSub)}>
                          <span className={cn("font-medium", styles.textMuted)}>{t('planner.workoutTab.warmUp')}</span> {currentDay.workout.warm_up}
                        </div>
                      )}
                      
                      {currentDay.workout.coach_notes && (
                        <div className={cn("mt-2 p-2 rounded text-xs", styles.accentBg, styles.accentText)}>
                          💡 {currentDay.workout.coach_notes}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <Moon className={cn("w-12 h-12 mb-3", styles.textMuted, "opacity-50")} />
                  <div className={cn("text-lg font-semibold", styles.text)}>{t('planner.workoutTab.restDay')}</div>
                  <p className={cn("text-sm mt-1", styles.textSub)}>{t('planner.workoutTab.restDayDesc')}</p>
                </div>
              )}
            </TabsContent>

            {/* Nutrition Tab */}
            <TabsContent value="nutrition" className="flex-1 min-h-0 overflow-y-auto p-4 mt-0">
              <div className="space-y-4">
                {/* Your 7-Day Actuals */}
                {plan.weekly_nutrition_summary && plan.weekly_nutrition_summary.avg_daily_calories > 0 && (
                  <Card className={cn("border", styles.accentBg)}>
                    <CardContent className="p-3">
                      <div className="flex items-center gap-2 mb-2">
                        <Activity className={cn("w-3.5 h-3.5", styles.accent)} />
                        <span className={cn("text-xs font-medium", styles.accentText)}>{t('planner.nutritionTab.your7DayAvg')}</span>
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-center">
                        <div>
                          <div className={cn("text-lg font-bold", styles.calColor)}>{plan.weekly_nutrition_summary.avg_daily_calories}</div>
                          <div className={cn("text-xs", styles.textMuted)}>{t('planner.macro.cal')}</div>
                        </div>
                        <div>
                          <div className={cn("text-lg font-bold", styles.proteinColor)}>{plan.weekly_nutrition_summary.avg_daily_protein}g</div>
                          <div className={cn("text-xs", styles.textMuted)}>{t('planner.macro.protein')}</div>
                        </div>
                        <div>
                          <div className={cn("text-lg font-bold", styles.carbsColor)}>{plan.weekly_nutrition_summary.avg_daily_carbs || '—'}</div>
                          <div className={cn("text-xs", styles.textMuted)}>{t('planner.macro.carbs')}</div>
                        </div>
                        <div>
                          <div className={cn("text-lg font-bold", styles.fatColor)}>{plan.weekly_nutrition_summary.avg_daily_fat || '—'}</div>
                          <div className={cn("text-xs", styles.textMuted)}>{t('planner.macro.fat')}</div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Plan Target Macros */}
                <Card className={cn("border", styles.card)}>
                  <CardContent className="p-3">
                    <div className="flex items-center gap-2 mb-2">
                      <Target className={cn("w-3.5 h-3.5", styles.icon)} />
                      <span className={cn("text-xs font-medium", styles.textMuted)}>{t('planner.nutritionTab.planTarget')}</span>
                    </div>
                    <MacroBar
                      protein={currentDay.nutrition.target_protein}
                      carbs={currentDay.nutrition.target_carbs}
                      fat={currentDay.nutrition.target_fat}
                      calories={currentDay.nutrition.target_calories}
                      styles={styles}
                      t={t}
                    />
                  </CardContent>
                </Card>

                {/* Hydration */}
                <div className={cn("flex items-center gap-2 p-3 rounded-lg border", styles.card, styles.border)}>
                  <Droplets className="w-4 h-4 text-blue-400" />
                  <span className={cn("text-sm", styles.textMuted)}>
                    {t('planner.nutritionTab.water').replace('{liters}', String(Math.round(currentDay.nutrition.hydration_ml / 1000))).replace('{glasses}', String(Math.round(currentDay.nutrition.hydration_ml / 250)))}
                  </span>
                </div>

                {/* Meals */}
                <div className="space-y-2">
                  {currentDay.nutrition.meals?.map((meal, i) => {
                    // Calculate macros from food items when total not provided
                    const calcCal = meal.total_calories || meal.foods?.reduce((s, f) => s + (f.calories || 0), 0) || 0;
                    const calcP = meal.total_protein || meal.foods?.reduce((s, f) => s + (f.protein || 0), 0) || 0;
                    const calcC = meal.total_carbs ?? (meal.foods?.reduce((s, f) => s + (f.carbs || 0), 0) || 0);
                    const calcF = meal.total_fat ?? (meal.foods?.reduce((s, f) => s + (f.fat || 0), 0) || 0);
                    const hasMacros = calcCal > 0 || calcP > 0;

                    return (
                      <Card key={i} className={cn("border", styles.card)}>
                        <CardContent className="p-3">
                          <div className="flex items-center justify-between mb-1.5">
                            <div className="flex items-center gap-2">
                              <MealIcon type={meal.meal_type} />
                              <span className={cn("font-medium text-sm capitalize", styles.text)}>{meal.meal_type}</span>
                              {meal.time && (
                                <span className={cn("text-[10px]", styles.textMuted)}>{meal.time}</span>
                              )}
                            </div>
                          </div>

                          {/* Macro bar for this meal */}
                          {hasMacros && (
                            <div className={cn("flex items-center gap-2 mb-2 text-[10px]", styles.textMuted)}>
                              <span className={cn("font-medium", styles.calColor)}>{Math.round(calcCal)}{t('planner.nutritionTab.macroAbbr.cal')}</span>
                              <span>•</span>
                              <span className={cn("font-medium", styles.proteinColor)}>{Math.round(calcP)}g {t('planner.nutritionTab.macroAbbr.protein')}</span>
                              <span>•</span>
                              <span className={cn("font-medium", styles.carbsColor)}>{Math.round(calcC)}g {t('planner.nutritionTab.macroAbbr.carbs')}</span>
                              <span>•</span>
                              <span className={cn("font-medium", styles.fatColor)}>{Math.round(calcF)}g {t('planner.nutritionTab.macroAbbr.fat')}</span>
                            </div>
                          )}

                          {/* Food items */}
                          {meal.foods?.length > 0 && meal.foods[0] && typeof meal.foods[0] === 'object' ? (
                            <div className="space-y-1">
                              {meal.foods.map((food, fi) => {
                                const foodName = typeof food === 'string' ? food : food.name;
                                const foodCal = typeof food === 'object' ? food.calories || undefined : undefined;
                                const foodP = typeof food === 'object' ? food.protein : undefined;
                                const foodC = typeof food === 'object' ? food.carbs : undefined;
                                const foodF = typeof food === 'object' ? food.fat : undefined;
                                const hasFoodMacros = foodCal || foodP || foodC || foodF;

                                return (
                                  <div key={fi} className={cn("flex items-center justify-between text-xs py-0.5", styles.textSub)}>
                                    <span className="truncate mr-2">{foodName}</span>
                                    {hasFoodMacros && (
                                      <span className="shrink-0 flex items-center gap-1.5">
                                        {foodCal ? <span>{Math.round(foodCal)}{t('planner.nutritionTab.macroAbbr.cal')}</span> : null}
                                        {foodP ? <span className={cn(styles.proteinColor)}>{Math.round(foodP)}{t('planner.nutritionTab.macroAbbr.protein')}</span> : null}
                                        {foodC ? <span className={cn(styles.carbsColor)}>{Math.round(foodC)}{t('planner.nutritionTab.macroAbbr.carbs')}</span> : null}
                                        {foodF ? <span className={cn(styles.fatColor)}>{Math.round(foodF)}{t('planner.nutritionTab.macroAbbr.fat')}</span> : null}
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            // Foods are just string names (from AI response)
                            <div className={cn("text-xs", styles.textSub)}>
                              {meal.foods?.slice(0, 4).map((f: any) => typeof f === 'string' ? f : f.name).join(', ')}
                              {meal.foods?.length > 4 && ` ${t('planner.nutritionTab.more').replace('{count}', String(meal.foods.length - 4))}`}
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            </TabsContent>

            {/* Recovery Tab */}
            <TabsContent value="recovery" className="flex-1 min-h-0 overflow-y-auto p-4 mt-0">
              <div className="space-y-4">
                {/* Sleep */}
                <Card className={cn("border", styles.card)}>
                  <CardHeader className="pb-2 pt-3 px-3">
                    <CardTitle className={cn("text-base flex items-center gap-2", styles.text)}>
                      <Moon className="w-4 h-4 text-indigo-400" />
                      {t('planner.recoveryTab.sleepTarget')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pb-3 px-3">
                    <div className="flex items-center justify-between">
                      <div className={cn("text-2xl font-bold", styles.text)}>
                        {currentDay.sleep.target_bedtime} → {currentDay.sleep.target_wake_time}
                      </div>
                      <Badge variant="secondary">{currentDay.sleep.target_duration_hours}h</Badge>
                    </div>
                  </CardContent>
                </Card>

                {/* Supplements */}
                <Card className={cn("border", styles.card)}>
                  <CardHeader className="pb-2 pt-3 px-3">
                    <CardTitle className={cn("text-base flex items-center gap-2", styles.text)}>
                      <Pill className="w-4 h-4 text-green-400" />
                      {t('planner.recoveryTab.supplements')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pb-3 px-3">
                    {currentDay.supplements?.length > 0 ? (
                      <div className="space-y-2">
                        {currentDay.supplements.map((s, i) => (
                          <div key={i} className="flex items-center justify-between text-sm">
                            <span className={styles.text}>{s.name}</span>
                            <span className={styles.textSub}>{s.dose} • {s.timing}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className={cn("text-sm", styles.textSub)}>{t('planner.recoveryTab.noSupplements')}</div>
                    )}
                  </CardContent>
                </Card>

                {/* Weekly Strategy */}
                <Card className={cn("border", styles.card)}>
                  <CardHeader className="pb-2 pt-3 px-3">
                    <CardTitle className={cn("text-base flex items-center gap-2", styles.text)}>
                      <Target className={cn("w-4 h-4", styles.icon)} />
                      {t('planner.recoveryTab.thisWeeksFocus')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pb-3 px-3">
                    <p className={cn("text-sm", styles.textMuted)}>{overview.weekly_strategy}</p>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {overview.focus_areas?.map((area, i) => (
                        <Badge key={i} variant="outline" className={cn("text-xs", styles.card)}>
                          {area.replace('_', ' ')}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}

export default WeeklyPlanner;
