"use client";

import { useContext } from 'react';
import { SubscriptionContext } from './subscription-context';

// ═══════════════════════════════════════════════════════════════
// useSubscription — primary hook
// ═══════════════════════════════════════════════════════════════

/**
 * Full subscription context hook.
 *
 * Provides subscription state, feature access checks, plan limits,
 * and the upgrade modal flow.
 */
export function useSubscription() {
  const context = useContext(SubscriptionContext);
  if (!context) {
    throw new Error('useSubscription must be used within a SubscriptionProvider');
  }
  return context;
}

// ═══════════════════════════════════════════════════════════════
// Convenience hooks — fine-grained subscriptions
// ═══════════════════════════════════════════════════════════════

/**
 * Check if the current user can access a specific feature.
 * Only re-renders when the subscription (and therefore plan) changes.
 *
 * @example
 * const canScan = useCanAccess('photo_food_scan');
 */
export function useCanAccess(feature: string): boolean {
  const context = useContext(SubscriptionContext);
  if (!context) {
    throw new Error('useCanAccess must be used within a SubscriptionProvider');
  }
  return context.canAccess(feature);
}

/**
 * Check if the current user is on the Pro plan (or higher).
 */
export function useIsPro(): boolean {
  const context = useContext(SubscriptionContext);
  if (!context) {
    throw new Error('useIsPro must be used within a SubscriptionProvider');
  }
  return context.plan === 'pro' || context.plan === 'elite';
}

/**
 * Check if the current user is on the Elite plan.
 */
export function useIsElite(): boolean {
  const context = useContext(SubscriptionContext);
  if (!context) {
    throw new Error('useIsElite must be used within a SubscriptionProvider');
  }
  return context.plan === 'elite';
}
