/**
 * Subscription Types
 *
 * Defines plan tiers, feature flags, limits, and subscription data shapes.
 * Used by both API routes and service layer.
 *
 * @module lib/subscription/types
 */

// ═══════════════════════════════════════════════════════════════
// Plan Identifiers
// ═══════════════════════════════════════════════════════════════

export type PlanId = 'free' | 'pro' | 'elite'
export type BillingInterval = 'month' | 'year'

export const PLAN_IDS: PlanId[] = ['free', 'pro', 'elite']
export const BILLING_INTERVALS: BillingInterval[] = ['month', 'year']

// ═══════════════════════════════════════════════════════════════
// Subscription Status
// ═══════════════════════════════════════════════════════════════

export type SubscriptionStatus =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'expired'
  | 'unpaid'

export const ACTIVE_SUBSCRIPTION_STATUSES: SubscriptionStatus[] = [
  'active',
  'trialing',
]

// ═══════════════════════════════════════════════════════════════
// Feature Access Map
// ═══════════════════════════════════════════════════════════════

export interface FeatureAccess {
  aiCoach: boolean
  aiNutrition: boolean
  aiWorkouts: boolean
  advancedAnalytics: boolean
  photoFoodScan: boolean
  bodyComposition: boolean
  experiments: boolean
  weeklyPlanner: boolean
  exportData: boolean
  communityFeatures: boolean
  progressPhotos: boolean
  mealPlanning: boolean
  gpsWorkouts: boolean
  customTargets: boolean
  prioritySupport: boolean
}

// ═══════════════════════════════════════════════════════════════
// Usage Limits
// ═══════════════════════════════════════════════════════════════

export interface UsageLimits {
  aiCoachMessagesPerDay: number
  foodLogsPerDay: number
  workoutsPerDay: number
  progressPhotos: number
  experiments: number
  communityMemberships: number
  dataRetentionDays: number
  exportFormats: string[]
  maxAiContextLength: number
}

// ═══════════════════════════════════════════════════════════════
// Plan Definition
// ═══════════════════════════════════════════════════════════════

export interface PlanDefinition {
  id: PlanId
  name: string
  description: string
  stripePriceId?: {
    month?: string
    year?: string
  }
  features: FeatureAccess
  limits: UsageLimits
}

// ═══════════════════════════════════════════════════════════════
// Subscription Record (DB shape)
// ═══════════════════════════════════════════════════════════════

export interface SubscriptionRecord {
  id: string
  user_id: string
  plan_id: PlanId
  status: SubscriptionStatus
  stripe_customer_id: string | null
  stripe_subscription_id: string | null
  current_period_start: string | null
  current_period_end: string | null
  cancel_at_period_end: boolean
  canceled_at: string | null
  trial_start: string | null
  trial_end: string | null
  provider: 'stripe' | 'apple' | 'google' | null
  created_at: string
  updated_at: string
}

// ═══════════════════════════════════════════════════════════════
// Payment Record (DB shape)
// ═══════════════════════════════════════════════════════════════

export interface PaymentRecord {
  id: string
  user_id: string
  subscription_id: string | null
  provider: 'stripe' | 'apple' | 'google'
  provider_payment_id: string | null
  amount: number
  currency: string
  status: 'succeeded' | 'pending' | 'failed' | 'refunded'
  description: string
  metadata: Record<string, unknown> | null
  created_at: string
}

// ═══════════════════════════════════════════════════════════════
// Plan Configuration (Free Tier Defaults)
// ═══════════════════════════════════════════════════════════════

export const FREE_TIER_FEATURES: FeatureAccess = {
  aiCoach: false,
  aiNutrition: false,
  aiWorkouts: false,
  advancedAnalytics: false,
  photoFoodScan: false,
  bodyComposition: false,
  experiments: false,
  weeklyPlanner: false,
  exportData: false,
  communityFeatures: true,
  progressPhotos: true,
  mealPlanning: false,
  gpsWorkouts: false,
  customTargets: false,
  prioritySupport: false,
}

export const PRO_FEATURES: FeatureAccess = {
  aiCoach: true,
  aiNutrition: true,
  aiWorkouts: true,
  advancedAnalytics: true,
  photoFoodScan: true,
  bodyComposition: true,
  experiments: true,
  weeklyPlanner: true,
  exportData: true,
  communityFeatures: true,
  progressPhotos: true,
  mealPlanning: true,
  gpsWorkouts: true,
  customTargets: true,
  prioritySupport: false,
}

export const ELITE_FEATURES: FeatureAccess = {
  aiCoach: true,
  aiNutrition: true,
  aiWorkouts: true,
  advancedAnalytics: true,
  photoFoodScan: true,
  bodyComposition: true,
  experiments: true,
  weeklyPlanner: true,
  exportData: true,
  communityFeatures: true,
  progressPhotos: true,
  mealPlanning: true,
  gpsWorkouts: true,
  customTargets: true,
  prioritySupport: true,
}

export const FREE_TIER_LIMITS: UsageLimits = {
  aiCoachMessagesPerDay: 0,
  foodLogsPerDay: 10,
  workoutsPerDay: 3,
  progressPhotos: 5,
  experiments: 0,
  communityMemberships: 2,
  dataRetentionDays: 30,
  exportFormats: [],
  maxAiContextLength: 0,
}

export const PRO_LIMITS: UsageLimits = {
  aiCoachMessagesPerDay: 50,
  foodLogsPerDay: 100,
  workoutsPerDay: 20,
  progressPhotos: 100,
  experiments: 10,
  communityMemberships: 10,
  dataRetentionDays: 365,
  exportFormats: ['csv', 'pdf', 'json'],
  maxAiContextLength: 8000,
}

export const ELITE_LIMITS: UsageLimits = {
  aiCoachMessagesPerDay: 999,
  foodLogsPerDay: 999,
  workoutsPerDay: 999,
  progressPhotos: 999,
  experiments: 999,
  communityMemberships: 999,
  dataRetentionDays: 999,
  exportFormats: ['csv', 'pdf', 'json', 'xlsx'],
  maxAiContextLength: 32000,
}

// ═══════════════════════════════════════════════════════════════
// Plan Map
// ═══════════════════════════════════════════════════════════════

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Free',
    description: 'Basic fitness tracking with limited features',
    features: FREE_TIER_FEATURES,
    limits: FREE_TIER_LIMITS,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    description: 'Full AI coaching, advanced analytics, and premium features',
    features: PRO_FEATURES,
    limits: PRO_LIMITS,
  },
  elite: {
    id: 'elite',
    name: 'Elite',
    description: 'Unlimited everything with priority support',
    features: ELITE_FEATURES,
    limits: ELITE_LIMITS,
  },
}

// ═══════════════════════════════════════════════════════════════
// API Response Types
// ═══════════════════════════════════════════════════════════════

export interface SubscriptionResponse {
  subscription: SubscriptionRecord | null
  plan: PlanDefinition
  features: FeatureAccess
  limits: UsageLimits
}

export interface CheckoutResponse {
  sessionId: string
  url: string
}

export interface PortalResponse {
  url: string
}

export interface ReceiptVerifyBody {
  provider: 'apple' | 'google'
  receipt: string
  transactionId?: string
}

// ═══════════════════════════════════════════════════════════════
// Compatibility Aliases (used by service, feature-gate, plans)
// ═══════════════════════════════════════════════════════════════

/** @deprecated Use PlanId instead */
export type PlanTier = PlanId;

/** @deprecated Use SubscriptionRecord instead */
export type Subscription = SubscriptionRecord;

export type Payment = PaymentRecord;

export type PaymentProvider = NonNullable<SubscriptionRecord['provider']>;

export type PaymentStatus = PaymentRecord['status'];

export interface SubscriptionCache {
  subscription: SubscriptionRecord;
  cachedAt: number;
}

export interface SubscriptionInsert {
  user_id: string;
  plan_id: PlanId;
  status: SubscriptionStatus;
  provider?: PaymentProvider | null;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  apple_original_transaction_id?: string | null;
  google_purchase_token?: string | null;
  current_period_start?: string | null;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean;
  canceled_at?: string | null;
  trial_start?: string | null;
  trial_end?: string | null;
}

export type SubscriptionUpdate = Partial<SubscriptionInsert>;

export interface PaymentInsert {
  user_id: string;
  provider: PaymentProvider;
  amount: number;
  currency: string;
  status?: PaymentStatus;
  transaction_id: string;
  subscription_id?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface FeatureFlag {
  feature_key: string;
  required_plan: PlanId;
  description: string;
}

export interface PlanConfig {
  tier: PlanId;
  name: string;
  price: number | null;
  currency: string;
  interval: 'month' | 'year' | null;
  features: string[];
  limits: Record<string, number | null>;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number | null;
  resetAt: Date | null;
}

// PLAN_FEATURES alias for context
export const PLAN_FEATURES: Record<PlanId, FeatureAccess> = {
  free: FREE_TIER_FEATURES,
  pro: PRO_FEATURES,
  elite: ELITE_FEATURES,
}
