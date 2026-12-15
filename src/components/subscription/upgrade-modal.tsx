'use client';

import * as React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Crown,
  Sparkles,
  Check,
  X,
  Zap,
  Shield,
  Star,
  Loader2,
  ChevronRight,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/mobile-api';
import type { PlanId, CheckoutResponse } from '@/lib/subscription/types';
import { SubscriptionBadge } from './subscription-badge';

// ═══════════════════════════════════════════════════════════════
// Upgrade Modal
// ═══════════════════════════════════════════════════════════════
// Full plan comparison modal with Free / Pro / Elite tiers.
// Calls apiFetch('/api/subscription/checkout') to create a
// Stripe checkout session on upgrade.
//
// Accepts props: { open, onClose, triggerReason?, currentPlan? }
// ═══════════════════════════════════════════════════════════════

interface UpgradeModalProps {
  open: boolean;
  onClose: () => void;
  triggerReason?: string;
  currentPlan?: PlanId;
}

// ───────────────────────────────────────────────────────────────
// Plan display data (user-facing labels & feature list)
// ───────────────────────────────────────────────────────────────

interface PlanDisplay {
  id: PlanId;
  name: string;
  price: string | null;
  priceLabel: string;
  description: string;
  icon: typeof Crown;
  features: { label: string; included: boolean }[];
  ctaLabel: string | null;
  highlighted: boolean;
}

const COMPARISON_ROWS: {
  label: string;
  free: boolean | string;
  pro: boolean | string;
  elite: boolean | string;
}[] = [
  { label: 'Food & workout tracking', free: true, pro: true, elite: true },
  { label: 'AI coach messages', free: '5/day', pro: 'Unlimited', elite: 'Unlimited' },
  { label: 'Basic analytics', free: true, pro: true, elite: true },
  { label: 'Community access', free: 'Limited', pro: 'Full', elite: 'Full' },
  { label: 'Advanced analytics', free: false, pro: true, elite: true },
  { label: 'Photo food scan', free: false, pro: true, elite: true },
  { label: 'Nutrition intelligence', free: false, pro: true, elite: true },
  { label: 'Premium insights', free: false, pro: true, elite: true },
  { label: 'Weekly planner', free: false, pro: true, elite: true },
  { label: 'Body composition', free: false, pro: true, elite: true },
  { label: 'Experiments', free: false, pro: true, elite: true },
  { label: 'Data export', free: false, pro: true, elite: true },
  { label: 'Priority AI', free: false, pro: false, elite: true },
  { label: 'Custom reports', free: false, pro: false, elite: true },
  { label: 'Priority support', free: false, pro: false, elite: true },
];

function buildPlans(currentPlan: PlanId): PlanDisplay[] {
  return [
    {
      id: 'free',
      name: 'Free',
      price: null,
      priceLabel: 'Free',
      description: 'Basic tracking with limited AI',
      icon: Star,
      features: COMPARISON_ROWS.map((r) => ({
        label: r.label,
        included: r.free === true,
        value: r.free === true ? null : (typeof r.free === 'string' ? r.free : false),
      })),
      ctaLabel: currentPlan === 'free' ? 'Current Plan' : null,
      highlighted: false,
    },
    {
      id: 'pro',
      name: 'Pro',
      price: '19.9',
      priceLabel: '19.9 TND/mo',
      description: 'Full AI coaching & premium features',
      icon: Zap,
      features: COMPARISON_ROWS.map((r) => ({
        label: r.label,
        included: r.pro === true,
        value: r.pro === true ? null : (typeof r.pro === 'string' ? r.pro : false),
      })),
      ctaLabel:
        currentPlan === 'pro'
          ? 'Current Plan'
          : currentPlan === 'elite'
            ? null
            : 'Upgrade to Pro',
      highlighted: currentPlan !== 'pro' && currentPlan !== 'elite',
    },
    {
      id: 'elite',
      name: 'Elite',
      price: '49.9',
      priceLabel: '49.9 TND/mo',
      description: 'Unlimited everything with priority support',
      icon: Crown,
      features: COMPARISON_ROWS.map((r) => ({
        label: r.label,
        included: r.elite === true,
        value: r.elite === true ? null : (typeof r.elite === 'string' ? r.elite : false),
      })),
      ctaLabel:
        currentPlan === 'elite'
          ? 'Current Plan'
          : currentPlan === 'free'
            ? 'Upgrade to Elite'
            : 'Upgrade to Elite',
      highlighted: currentPlan === 'pro',
    },
  ];
}

// ───────────────────────────────────────────────────────────────
// Cell renderer
// ───────────────────────────────────────────────────────────────

function FeatureCell({
  value,
  compact,
}: {
  value: boolean | string | null;
  compact?: boolean;
}) {
  if (value === true || value === null) {
    return (
      <Check
        className={cn(
          'shrink-0 text-emerald-500',
          compact ? 'size-3.5' : 'size-4',
        )}
      />
    );
  }
  if (typeof value === 'string') {
    return (
      <span
        className={cn(
          'text-foreground/80 font-medium leading-none',
          compact ? 'text-[11px]' : 'text-xs',
        )}
      >
        {value}
      </span>
    );
  }
  return (
    <X
      className={cn(
        'shrink-0 text-muted-foreground/40',
        compact ? 'size-3.5' : 'size-4',
      )}
    />
  );
}

// ───────────────────────────────────────────────────────────────
// Upgrade Modal Component
// ───────────────────────────────────────────────────────────────

export function UpgradeModal({
  open,
  onClose,
  triggerReason,
  currentPlan = 'free',
}: UpgradeModalProps) {
  const [loadingPlan, setLoadingPlan] = React.useState<PlanId | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const plans = React.useMemo(() => buildPlans(currentPlan), [currentPlan]);

  const handleUpgrade = async (planId: PlanId) => {
    setError(null);
    setLoadingPlan(planId);

    try {
      const res = await apiFetch('/api/subscription/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan: planId, interval: 'month' as const }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Checkout failed (${res.status})`);
      }

      const data: CheckoutResponse = await res.json();

      // Redirect to Stripe Checkout
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoadingPlan(null);
    }
  };

  // Close on Escape
  React.useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && open && !loadingPlan) {
        onClose();
      }
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, loadingPlan, onClose]);

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !loadingPlan && onClose()}>
      <DialogContent
        className={cn(
          'sm:max-w-2xl p-0 overflow-hidden gap-0',
          'max-h-[92vh] overflow-y-auto',
        )}
        showCloseButton={false}
      >
        {/* ─── Header ─── */}
        <div className="bg-gradient-to-b from-primary/8 to-transparent p-5 pb-4 sm:p-6 sm:pb-5">
          <div className="flex items-start justify-between">
            <DialogHeader className="text-left space-y-1.5">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15">
                  <Sparkles className="size-5 text-primary" />
                </div>
                <DialogTitle className="text-lg sm:text-xl">
                  Upgrade Your Plan
                </DialogTitle>
              </div>
              <DialogDescription className="text-sm">
                {triggerReason
                  ? 'This feature requires a paid plan. Choose the plan that fits your goals.'
                  : 'Unlock the full potential of your fitness journey. Choose the plan that fits your goals.'}
              </DialogDescription>
            </DialogHeader>
            <button
              onClick={onClose}
              disabled={!!loadingPlan}
              className="mt-1 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-50"
              aria-label="Close"
            >
              <X className="size-4" />
            </button>
          </div>

          {/* Current plan indicator */}
          <div className="mt-3">
            <SubscriptionBadge plan={currentPlan} size="md" />
          </div>
        </div>

        <Separator />

        {/* ─── Plan Cards (stacked on mobile, side-by-side on sm+) ─── */}
        <div className="p-4 sm:p-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            <AnimatePresence mode="wait">
              {plans.map((plan) => {
                const isCurrentPlan = plan.id === currentPlan;
                const PlanIcon = plan.icon;

                return (
                  <motion.div
                    key={plan.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2, delay: plan.id === 'free' ? 0 : plan.id === 'pro' ? 0.05 : 0.1 }}
                    className={cn(
                      'relative flex flex-col rounded-xl border p-4 sm:p-5 transition-all',
                      plan.highlighted
                        ? 'border-primary/40 shadow-lg shadow-primary/5 ring-1 ring-primary/20 bg-background'
                        : isCurrentPlan
                          ? 'border-primary/25 bg-muted/30'
                          : 'border-border/70 bg-card',
                    )}
                  >
                    {/* Highlighted badge */}
                    {plan.highlighted && (
                      <div className="absolute -top-2.5 left-1/2 -translate-x-1/2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary-foreground shadow-md">
                          <Zap className="size-3" />
                          Popular
                        </span>
                      </div>
                    )}

                    {/* Plan icon + name */}
                    <div className="flex items-center gap-2 mb-3">
                      <div
                        className={cn(
                          'flex h-8 w-8 items-center justify-center rounded-lg',
                          plan.id === 'pro'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : plan.id === 'elite'
                              ? 'bg-amber-500/15 text-amber-500'
                              : 'bg-muted text-muted-foreground',
                        )}
                      >
                        <PlanIcon className="size-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-foreground">{plan.name}</h3>
                        <p className="text-[11px] text-muted-foreground leading-tight">
                          {plan.description}
                        </p>
                      </div>
                    </div>

                    {/* Price */}
                    <div className="mb-4">
                      {plan.price ? (
                        <div className="flex items-baseline gap-1">
                          <span className="text-2xl font-extrabold text-foreground">{plan.price}</span>
                          <span className="text-xs text-muted-foreground">TND</span>
                          <span className="text-xs text-muted-foreground">/mo</span>
                        </div>
                      ) : (
                        <div className="text-2xl font-extrabold text-foreground">Free</div>
                      )}
                    </div>

                    {/* Feature list (compact) */}
                    <div className="space-y-1.5 flex-1 mb-4">
                      {plan.features.slice(0, plan.id === 'free' ? 4 : 6).map((feat) => (
                        <div key={feat.label} className="flex items-center gap-2">
                          <FeatureCell value={feat.included} compact />
                          <span className="text-[11px] text-muted-foreground leading-tight truncate">
                            {feat.label}
                          </span>
                        </div>
                      ))}
                      {plan.id !== 'free' && (
                        <span className="text-[10px] text-muted-foreground/70 pl-5">
                          + more features
                        </span>
                      )}
                    </div>

                    {/* CTA */}
                    {plan.ctaLabel && (
                      <Button
                        disabled={!!loadingPlan}
                        onClick={() => handleUpgrade(plan.id)}
                        className={cn(
                          'w-full touch text-sm font-semibold',
                          plan.highlighted
                            ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                            : 'bg-secondary text-secondary-foreground hover:bg-secondary/80 border border-border/50',
                        )}
                      >
                        {loadingPlan === plan.id ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <>
                            {plan.ctaLabel}
                            <ChevronRight className="size-4" />
                          </>
                        )}
                      </Button>
                    )}

                    {isCurrentPlan && !plan.ctaLabel && (
                      <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground py-2.5">
                        <Shield className="size-3.5" />
                        Current Plan
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          {/* ─── Full Comparison Table ─── */}
          <div className="mt-6 sm:mt-8">
            <h3 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
              <Sparkles className="size-4 text-primary" />
              Full Feature Comparison
            </h3>

            <div className="rounded-xl border border-border/60 overflow-hidden">
              {/* Table header */}
              <div className="grid grid-cols-4 bg-muted/50 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                <div className="p-3 text-left">Feature</div>
                <div className="p-3 text-center">Free</div>
                <div className="p-3 text-center">Pro</div>
                <div className="p-3 text-center">Elite</div>
              </div>

              {/* Rows */}
              {COMPARISON_ROWS.map((row, i) => (
                <div
                  key={row.label}
                  className={cn(
                    'grid grid-cols-4 items-center',
                    i < COMPARISON_ROWS.length - 1 && 'border-b border-border/40',
                    i % 2 === 1 && 'bg-muted/20',
                  )}
                >
                  <div className="p-2.5 sm:p-3 text-xs text-foreground/80 font-medium truncate pr-2">
                    {row.label}
                  </div>
                  <div className="p-2.5 sm:p-3 flex justify-center">
                    <FeatureCell value={row.free} />
                  </div>
                  <div className="p-2.5 sm:p-3 flex justify-center">
                    <FeatureCell value={row.pro} />
                  </div>
                  <div className="p-2.5 sm:p-3 flex justify-center">
                    <FeatureCell value={row.elite} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* ─── Error ─── */}
          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-4 rounded-lg bg-destructive/10 border border-destructive/20 p-3"
              >
                <p className="text-xs text-destructive font-medium">{error}</p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ─── Dismiss ─── */}
          <div className="mt-5 flex justify-center">
            <Button
              variant="ghost"
              onClick={onClose}
              disabled={!!loadingPlan}
              className="text-sm text-muted-foreground hover:text-foreground"
            >
              Maybe Later
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default UpgradeModal;
