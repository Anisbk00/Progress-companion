'use client';

import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users,
  MessageCircle,
  Trophy,
  Settings,
  Plus,
  Copy,
  Send,
  Shield,
  ChevronLeft,
  Crown,
  Medal,
  Star,
  Flame,
  Dumbbell,
  Utensils,
  TrendingUp,
  X,
  Check,
  Camera,
  Loader2,
  Lock,
  CalendarDays,
  UserPlus,
  CircleDot,
  Target,
  Zap,
  MessageSquare,
  ChevronRight,
  Activity,
  Footprints,
  Ruler,
  Timer,
  Crosshair,
  Reply,
  ArrowUp,
  ArrowDown,
  BarChart3,
  AlertTriangle,
  TrendingDown,
  Gem,
  ImageOff,
  Clock,
  Droplets,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useLocale } from '@/hooks/use-locale';
import type { TranslationKey } from '@/lib/i18n/translations';
import { useApp } from '@/contexts/app-context';
import { useCommunity, type GlobalCommunityRanking } from '@/contexts/community-context';
import { useTheme } from 'next-themes';
import { apiFetch } from '@/lib/mobile-api';
import { toast } from 'sonner';

// ─── Types ───────────────────────────────────────────────────────────────────

interface CommunitySummary {
  id: string;
  name: string;
  description?: string;
  avatar_url?: string | null;
  member_count: number;
  max_members: number;
  is_private: boolean;
  role: 'owner' | 'admin' | 'member';
  last_active_at: string;
  created_at: string;
  invite_codes?: { code: string; expires_at?: string }[];
}

interface CommunityMessage {
  id: string;
  community_id: string;
  user_id: string;
  user_name: string;
  user_avatar?: string;
  content: string;
  type: 'text' | 'system';
  reply_to?: {
    id: string;
    user_name: string;
    content: string;
  };
  created_at: string;
  updated_at?: string;
}

interface CommunityMember {
  id: string;
  user_id: string;
  community_id: string;
  role: 'owner' | 'admin' | 'member';
  user_name: string;
  user_avatar?: string;
  joined_at: string;
  stats?: {
    calories_burned?: number;
    weight_change?: number;
    personal_records?: number;
    streak?: number;
    level?: number;
    share_calories: boolean;
    share_weight: boolean;
    share_prs: boolean;
    share_streak: boolean;
    share_level: boolean;
  };
}

interface LeaderboardEntry {
  user_id: string;
  user_name: string;
  user_avatar?: string;
  composite_score: number;
  rank: number;
  breakdown: {
    workout_score: number;
    nutrition_score: number;
    consistency_score: number;
    pr_score: number;
  };
  is_current_user: boolean;
}

interface InviteCode {
  code: string;
  created_at: string;
  expires_at?: string;
  uses_count: number;
  max_uses?: number;
  is_active: boolean;
}

// ─── Helper Functions ────────────────────────────────────────────────────────

function formatTimeAgo(dateStr: string, t: (key: TranslationKey, vars?: Record<string, string | number>) => string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return t('community.time.justNow');
  if (diffMins < 60) return t('community.time.minutesAgo', { n: diffMins });
  if (diffHours < 24) return t('community.time.hoursAgo', { n: diffHours });
  if (diffDays < 7) return t('community.time.daysAgo', { n: diffDays });
  return date.toLocaleDateString();
}

function formatMessageTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  if (isToday) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' +
    date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatFullTimestamp(dateStr: string, t: (key: TranslationKey, vars?: Record<string, string | number>) => string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (isToday) return t('community.time.todayAt', { time });
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return t('community.time.yesterdayAt', { time });
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) + ' ' + t('community.time.at') + ' ' + time;
}

function formatDividerTime(dateStr: string, t: (key: TranslationKey, vars?: Record<string, string | number>) => string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (isToday) return t('community.time.todayComma', { time: timeStr });
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return t('community.time.yesterdayComma', { time: timeStr });
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) + ', ' +
    date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

const TIME_GAP_MS = 5 * 60 * 1000; // 5 minutes

function getRoleBadge(role: string, t: (key: TranslationKey, vars?: Record<string, string | number>) => string) {
  switch (role) {
    case 'owner':
      return { icon: Crown, label: t('community.role.owner'), className: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border-amber-200 dark:border-amber-800' };
    case 'admin':
      return { icon: Shield, label: t('community.role.admin'), className: 'bg-primary/10 text-primary border-primary/20' };
    default:
      return { icon: Users, label: t('community.role.member'), className: 'bg-muted text-muted-foreground border-muted' };
  }
}

function getRankStyle(rank: number) {
  switch (rank) {
    case 1:
      return { color: 'text-amber-500', bg: 'bg-amber-50 dark:bg-amber-950/30', icon: Trophy };
    case 2:
      return { color: 'text-slate-400', bg: 'bg-slate-50 dark:bg-slate-950/30', icon: Medal };
    case 3:
      return { color: 'text-amber-700 dark:text-amber-600', bg: 'bg-amber-50/50 dark:bg-amber-950/20', icon: Medal };
    default:
      return { color: 'text-muted-foreground', bg: 'bg-card', icon: null };
  }
}

function getRankTierConfig(tier: string, t: (key: TranslationKey, vars?: Record<string, string | number>) => string) {
  switch (tier) {
    case 'transcend':
      return { label: t('community.rankTier.transcend'), color: 'text-amber-400 dark:text-amber-300', bg: 'bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-950/60 dark:to-orange-950/60', border: 'border-amber-300 dark:border-amber-700', icon: Flame, glow: 'shadow-amber-500/30' };
    case 'legend':
      return { label: t('community.rankTier.legend'), color: 'text-purple-600 dark:text-purple-400', bg: 'bg-purple-100 dark:bg-purple-950/40', border: 'border-purple-200 dark:border-purple-800', icon: Crown, glow: 'shadow-purple-500/20' };
    case 'master':
      return { label: t('community.rankTier.master'), color: 'text-rose-600 dark:text-rose-400', bg: 'bg-rose-100 dark:bg-rose-950/40', border: 'border-rose-200 dark:border-rose-800', icon: Star, glow: 'shadow-rose-500/20' };
    case 'diamond':
      return { label: t('community.rankTier.diamond'), color: 'text-teal-600 dark:text-teal-400', bg: 'bg-teal-100 dark:bg-teal-950/40', border: 'border-teal-200 dark:border-teal-800', icon: Gem, glow: 'shadow-teal-500/20' };
    case 'platinum':
      return { label: t('community.rankTier.platinum'), color: 'text-cyan-600 dark:text-cyan-400', bg: 'bg-cyan-100 dark:bg-cyan-950/40', border: 'border-cyan-200 dark:border-cyan-800', icon: Medal, glow: 'shadow-cyan-500/20' };
    case 'gold':
      return { label: t('community.rankTier.gold'), color: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-100 dark:bg-amber-950/40', border: 'border-amber-200 dark:border-amber-800', icon: Trophy, glow: 'shadow-amber-500/20' };
    case 'silver':
      return { label: t('community.rankTier.silver'), color: 'text-slate-500 dark:text-slate-400', bg: 'bg-slate-100 dark:bg-slate-800/50', border: 'border-slate-200 dark:border-slate-700', icon: Medal, glow: 'shadow-slate-500/20' };
    case 'bronze':
      return { label: t('community.rankTier.bronze'), color: 'text-amber-800 dark:text-amber-500', bg: 'bg-amber-100/80 dark:bg-amber-950/30', border: 'border-amber-200 dark:border-amber-800', icon: Medal, glow: 'shadow-amber-500/20' };
    case 'steel':
      return { label: t('community.rankTier.steel'), color: 'text-zinc-600 dark:text-zinc-400', bg: 'bg-zinc-100 dark:bg-zinc-800/50', border: 'border-zinc-200 dark:border-zinc-700', icon: Shield, glow: 'shadow-zinc-500/20' };
    case 'iron':
      return { label: t('community.rankTier.iron'), color: 'text-zinc-700 dark:text-zinc-500', bg: 'bg-zinc-100 dark:bg-zinc-900/50', border: 'border-zinc-300 dark:border-zinc-600', icon: Shield, glow: 'shadow-zinc-500/20' };
    // Legacy fallbacks
    case 'elite':
      return { label: t('community.rankTier.transcend'), color: 'text-purple-600 dark:text-purple-400', bg: 'bg-purple-100 dark:bg-purple-950/40', border: 'border-purple-200 dark:border-purple-800', icon: Gem, glow: 'shadow-purple-500/20' };
    default:
      return { label: t('community.rankTier.starter'), color: 'text-stone-500 dark:text-stone-400', bg: 'bg-stone-100 dark:bg-stone-900/40', border: 'border-stone-200 dark:border-stone-700', icon: Activity, glow: 'shadow-stone-500/20' };
  }
}

function getSignalIcon(signalType: string): React.ElementType {
  switch (signalType) {
    case 'workout': return Dumbbell;
    case 'nutrition': return Utensils;
    case 'protein': return Utensils;
    case 'water': return Droplets;
    case 'pr': return Trophy;
    case 'consistency': return TrendingUp;
    case 'milestone': return Star;
    case 'trend': return BarChart3;
    case 'inactivity': return AlertTriangle;
    default: return Activity;
  }
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

// ─── Skeleton Components ─────────────────────────────────────────────────────

function CommunityCardSkeleton() {
  return (
    <div className="animate-pulse rounded-2xl overflow-hidden bg-muted/40">
      <div className="h-[220px] sm:h-[240px] bg-muted" />
    </div>
  );
}

function MessageSkeleton() {
  return (
    <div className="flex gap-3 p-4 animate-pulse">
      <div className="h-8 w-8 rounded-full bg-muted shrink-0" />
      <div className="flex-1 space-y-2">
        <div className="h-4 w-24 rounded bg-muted" />
        <div className="h-4 w-full rounded bg-muted" />
        <div className="h-3 w-16 rounded bg-muted" />
      </div>
    </div>
  );
}

function MemberSkeleton() {
  return (
    <div className="flex items-center gap-3 p-3 animate-pulse">
      <div className="h-10 w-10 rounded-full bg-muted" />
      <div className="flex-1 space-y-2">
        <div className="h-4 w-24 rounded bg-muted" />
        <div className="h-3 w-32 rounded bg-muted" />
      </div>
    </div>
  );
}

function LeaderboardSkeleton() {
  return (
    <div className="flex items-center gap-3 p-4 animate-pulse">
      <div className="h-8 w-8 rounded bg-muted" />
      <div className="h-10 w-10 rounded-full bg-muted" />
      <div className="flex-1 space-y-2">
        <div className="h-4 w-24 rounded bg-muted" />
        <div className="h-2 w-full rounded bg-muted" />
      </div>
      <div className="h-6 w-12 rounded bg-muted" />
    </div>
  );
}

// ─── Empty State Component ───────────────────────────────────────────────────

function EmptyState({ title, description, icon: Icon, action }: { title: string; description: string; icon: React.ElementType; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      <div className="h-20 w-20 rounded-full bg-muted flex items-center justify-center mb-4">
        <Icon className="h-10 w-10 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-semibold text-foreground mb-2">{title}</h3>
      <p className="text-sm text-muted-foreground max-w-xs mb-6">{description}</p>
      {action}
    </div>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────

interface CommunityPageProps {
  onDepthChange?: (inside: boolean) => void;
}

export default function CommunityPage({ onDepthChange }: CommunityPageProps) {
  const { t } = useLocale();
  const { user } = useApp();
  const communityCtx = useCommunity();

  // ─── Local State ─────────────────────────────────────────────────────────

  const [selectedCommunityId, setSelectedCommunityId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>('chat');
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const [memberStatsDialogOpen, setMemberStatsDialogOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState<CommunityMember | null>(null);
  const [memberDetailStats, setMemberDetailStats] = useState<any>(null);
  const [memberDetailLoading, setMemberDetailLoading] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (lightboxIndex === null) return;
    const photos = memberDetailStats?.progress_photos;
    if (!photos?.length) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setLightboxIndex(null); return; }
      if (e.key === 'ArrowLeft' && lightboxIndex > 0) setLightboxIndex(lightboxIndex - 1);
      if (e.key === 'ArrowRight' && lightboxIndex < photos.length - 1) setLightboxIndex(lightboxIndex + 1);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxIndex, memberDetailStats?.progress_photos]);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [contextMenuMessageId, setContextMenuMessageId] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [replyToMessage, setReplyToMessage] = useState<CommunityMessage | null>(null);

  // Create community form
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newAvatarUrl, setNewAvatarUrl] = useState('');
  const [createError, setCreateError] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [nameChecking, setNameChecking] = useState(false);
  const [nameAvailable, setNameAvailable] = useState<boolean | null>(null);

  // Join community form
  const [inviteCode, setInviteCode] = useState('');
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');

  // Chat
  const roomRef = useRef<string | null>(null);
  const detailRequest = useRef(0);
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [privacySaving, setPrivacySaving] = useState(false);
  const pendingSend = useRef<{ id: string; content: string; reply?: string } | null>(null);
  const [messageInput, setMessageInput] = useState('');
  const [editInput, setEditInput] = useState('');
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);
  const { theme: currentTheme } = useTheme();

  // Keyboard awareness — tracks visualViewport so the chat container
  // fills exactly the visible area above the keyboard (Instagram-like)
  const [vvHeight, setVvHeight] = useState<number | null>(null);

  // Swipe-to-reply — ref-based for zero re-renders during gesture
  const swipeRef = useRef<{
    msgId: string | null;
    startX: number;
    startY: number;
    isHoriz: boolean | null;
    curX: number;
    el: HTMLElement | null;
    strip: HTMLElement | null;
  }>({ msgId: null, startX: 0, startY: 0, isHoriz: null, curX: 0, el: null, strip: null });

  // Leaderboard period
  const [leaderboardPeriod, setLeaderboardPeriod] = useState<'weekly' | 'monthly'>('weekly');

  // Settings
  const [settingsName, setSettingsName] = useState('');
  const [settingsDescription, setSettingsDescription] = useState('');
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsMaxMembers, setSettingsMaxMembers] = useState(50);
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [transferTarget, setTransferTarget] = useState<{ userId: string; name: string } | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Avatar upload
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [newAvatarPreview, setNewAvatarPreview] = useState<string | null>(null);
  const [settingsAvatarPreview, setSettingsAvatarPreview] = useState<string | null>(null);
  const createAvatarInputRef = useRef<HTMLInputElement>(null);
  const settingsAvatarInputRef = useRef<HTMLInputElement>(null);

  // Community member photos (up to 2)
  const [communityPhotos, setCommunityPhotos] = useState<Array<{ id: string; imageUrl: string | null; mimeType?: string; createdAt: string }>>([]);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoDeleting, setPhotoDeleting] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // ─── Debounced Name Availability Check ─────────────────────────────────

  useEffect(() => {
    const trimmed = newName.trim();
    if (trimmed.length < 3) {
      setNameAvailable(null);
      setNameChecking(false);
      return;
    }
    let cancelled = false;
    setNameChecking(true);
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/communities/check-name?name=${encodeURIComponent(trimmed)}`);
        if (!cancelled) {
          const data = await res.json();
          setNameAvailable(data.available);
          setNameChecking(false);
        }
      } catch {
        if (!cancelled) {
          setNameAvailable(null);
          setNameChecking(false);
        }
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [newName]);

  // ─── Derived State ───────────────────────────────────────────────────────

  // Map context data to page-friendly shapes
  const communities = useMemo<CommunitySummary[]>(() =>
    communityCtx.communities.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description ?? undefined,
      avatar_url: c.avatar_url ?? null,
      member_count: c.member_count,
      max_members: c.max_members,
      is_private: c.is_private,
      role: (c.member_role as CommunitySummary['role']) ?? 'member',
      last_active_at: c.updated_at,
      created_at: c.created_at,
    })),
    [communityCtx.communities],
  );

  const currentCommunity = useMemo<CommunitySummary | null>(() => {
    const ac = communityCtx.activeCommunity;
    if (!ac) return null;
    return {
      id: ac.id,
      name: ac.name,
      description: ac.description ?? undefined,
      avatar_url: ac.avatar_url ?? null,
      member_count: ac.member_count,
      max_members: ac.max_members,
      is_private: ac.is_private,
      role: (ac.member_role as CommunitySummary['role']) ?? 'member',
      last_active_at: ac.updated_at,
      created_at: ac.created_at,
    };
  }, [communityCtx.activeCommunity]);

  const messages = useMemo<CommunityMessage[]>(() => {
    const raw = communityCtx.messages.filter((m) => !m.deleted_at);
    if (raw.length === 0) return [] as CommunityMessage[];

    // Single pass: map messages + build lookup map for O(1) reply resolution
    type MsgItem = CommunityMessage & { _rid?: string | null };
    const byId = new Map<string, MsgItem>();
    const result: MsgItem[] = new Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      const m = raw[i];
      const item: MsgItem = {
        id: m.id,
        community_id: m.community_id,
        user_id: m.sender_id,
        user_name: m.sender_name ?? t('community.unknownUser'),
        user_avatar: m.sender_avatar,
        content: m.content,
        type: (m.message_type === 'remark_notification' ? 'system' : m.message_type) as CommunityMessage['type'],
        reply_to: undefined,
        created_at: m.created_at,
        updated_at: m.edited_at ?? undefined,
        _rid: m.reply_to_id,
      };
      byId.set(m.id, item);
      result[i] = item;
    }

    // Resolve reply_to references in-place (O(n) not O(n²))
    for (let i = 0; i < result.length; i++) {
      const item = result[i];
      if (item._rid) {
        const parent = byId.get(item._rid);
        if (parent) {
          item.reply_to = { id: parent.id, user_name: parent.user_name, content: parent.content };
        }
        delete item._rid;
      }
    }

    // Sort chronologically (oldest → newest) so newest always at bottom
    result.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    return result as CommunityMessage[];
  }, [communityCtx.messages]);

  const members = useMemo<CommunityMember[]>(() =>
    communityCtx.members.map((m) => ({
      id: m.id,
      user_id: m.user_id,
      community_id: m.community_id,
      role: m.role,
      user_name: m.user_name ?? t('community.unknownUser'),
      user_avatar: m.user_avatar,
      joined_at: m.joined_at,
    })),
    [communityCtx.members],
  );

  const leaderboard = useMemo<LeaderboardEntry[]>(() =>
    communityCtx.rankings.map((r) => ({
      user_id: r.user_id,
      user_name: r.user_name ?? t('community.unknownUser'),
      user_avatar: r.user_avatar,
      composite_score: r.composite_score,
      rank: r.rank_position,
      breakdown: {
        workout_score: r.workout_score,
        nutrition_score: r.nutrition_score,
        consistency_score: r.progress_score,
        pr_score: r.engagement_score,
      },
      is_current_user: r.user_id === user?.id,
    })),
    [communityCtx.rankings, user?.id],
  );

  const leaderboardMaxes = useMemo(() => {
    let maxWorkout = 1, maxNutrition = 1, maxConsistency = 1, maxPr = 1;
    for (let i = 0; i < leaderboard.length; i++) {
      const b = leaderboard[i].breakdown;
      if (b.workout_score > maxWorkout) maxWorkout = b.workout_score;
      if (b.nutrition_score > maxNutrition) maxNutrition = b.nutrition_score;
      if (b.consistency_score > maxConsistency) maxConsistency = b.consistency_score;
      if (b.pr_score > maxPr) maxPr = b.pr_score;
    }
    return { maxWorkout, maxNutrition, maxConsistency, maxPr };
  }, [leaderboard]);

  // Lookup: user_id → member role ('owner' | 'admin' | 'member')
  const memberRoleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) {
      map.set(m.user_id, m.role);
    }
    return map;
  }, [members]);

  // Lookup: user_id of #1 ranked member
  const topRankUserId = useMemo(() => {
    if (leaderboard.length === 0) return null;
    const top = leaderboard.reduce((best, entry) =>
      entry.rank < best.rank ? entry : best
    );
    return top.rank === 1 ? top.user_id : null;
  }, [leaderboard]);

  // Community owner id
  const communityOwnerId = communityCtx.activeCommunity?.owner_id ?? null;

  const inviteCodes = useMemo<InviteCode[]>(() =>
    communityCtx.inviteCodes.map((ic) => ({
      code: ic.code,
      created_at: ic.created_at,
      expires_at: ic.expires_at ?? undefined,
      uses_count: ic.current_uses,
      max_uses: ic.max_uses ?? undefined,
      is_active: ic.status === 'active',
    })),
    [communityCtx.inviteCodes],
  );

  const loading = communityCtx.loading.communities;
  const messagesLoading = communityCtx.loading.messages;
  const membersLoading = communityCtx.loading.members;
  const globalRankings = communityCtx.globalRankings;
  const globalRankingsLoading = communityCtx.globalRankingsLoading;
  const globalRankingsPeriod = communityCtx.globalRankingsPeriod;
  const userCommunityRanks = communityCtx.userCommunityRanks;

  // Global ranking period toggle state
  const [globalPeriod, setGlobalPeriod] = useState<'weekly' | 'monthly'>('weekly');

  // Fetch global rankings when period changes
  useEffect(() => {
    if (user?.id) {
      communityCtx.fetchGlobalRankings(globalPeriod);
    }
  }, [globalPeriod, user?.id]);

  const currentMember = useMemo(() => {
    if (!user?.id || !selectedCommunityId) return null;
    return members.find((m) => m.user_id === user.id) ?? null;
  }, [members, user?.id, selectedCommunityId]);

  const isAdminOrOwner = useMemo(() => {
    return currentMember?.role === 'owner' || currentMember?.role === 'admin';
  }, [currentMember]);

  const isOwner = useMemo(() => {
    return currentMember?.role === 'owner';
  }, [currentMember]);

  // ─── Handlers ────────────────────────────────────────────────────────────

  const handleSelectCommunity = useCallback((communityId: string) => {
    if (!communityCtx.communities.some(c => c.id === communityId)) return;
    roomRef.current = communityId;
    setLeaderboardPeriod('weekly');
    setSelectedCommunityId(communityId);
    setActiveTab('chat');
    // Reset notification tracking so initial messages don't trigger toasts
    lastMessageCountRef.current = 0;
    lastNotifiedMsgId.current = null;
    communityCtx.selectCommunity(communityId);
    onDepthChange?.(true);
  }, [communityCtx, onDepthChange]);

  const handleBackToCommunities = useCallback(() => {
    roomRef.current = null;
    detailRequest.current++;
    pendingSend.current = null;
    void communityCtx.selectCommunity(null);
    setMessageInput('');
    setSending(false);
    setLoadingOlder(false);
    setPrivacySaving(false);
    setEditInput('');
    setMemberStatsDialogOpen(false);
    setSelectedMember(null);
    setMemberDetailStats(null);
    setCommunityPhotos([]);
    setLightboxIndex(null);
    setSettingsAvatarPreview(null);
    setTransferTarget(null);
    setTransferDialogOpen(false);
    setDeleteDialogOpen(false);
    setLeaveDialogOpen(false);
    setSelectedCommunityId(null);
    setActiveTab('chat');
    setContextMenuMessageId(null);
    setEditingMessageId(null);
    setReplyToMessage(null);
    onDepthChange?.(false);
  }, [onDepthChange, communityCtx]);

  useEffect(() => {
    if (selectedCommunityId && (!user?.id || !communityCtx.activeCommunity)) {
      handleBackToCommunities();
    }
  }, [user?.id, selectedCommunityId, communityCtx.activeCommunity, handleBackToCommunities]);

  const handleCreateCommunity = useCallback(async () => {
    if (newName.trim().length < 3) {
      setCreateError(t('community.error.nameMinLength'));
      return;
    }
    if (newName.trim().length > 50) {
      setCreateError(t('community.error.nameMaxLength'));
      return;
    }
    if (newDescription.length > 500) {
      setCreateError(t('community.error.descMaxLength'));
      return;
    }
    if (nameAvailable === false) {
      setCreateError(t('community.error.nameExists'));
      return;
    }
    setCreateError('');
    setIsCreating(true);
    const pendingAvatar = newAvatarUrl.trim() || null;
    try {
      // Step 1: Create community WITHOUT avatar (avoids large payload / 500 errors)
      const community = await communityCtx.createCommunity({
        name: newName.trim(),
        description: newDescription.trim(),
        isPrivate: true,
      });
      // Step 2: Upload avatar separately via dedicated endpoint
      if (!community) {
        setCreateError(t('community.error.createFailed'));
        return;
      }
      if (pendingAvatar) {
        try {
          const response = await apiFetch(`/api/communities/${community.id}/avatar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image: pendingAvatar }),
          });
          if (!response.ok) throw new Error('Avatar upload failed');
          const result = await response.json();
          await communityCtx.updateCommunity(community.id, { avatarUrl: result.avatarUrl });
        } catch {
          toast.error(t('community.error.uploadFailed'));
        }
      }
      setCreateDialogOpen(false);
      setNewName('');
      setNewDescription('');
      setNewAvatarUrl('');
      setNewAvatarPreview(null);
      setNameAvailable(null);
    } catch (err: any) {
      const msg = err?.message || t('community.error.createFailed');
      if (msg.includes('already exists') || msg.includes('unique')) {
        setCreateError(t('community.error.nameExists'));
        setNameAvailable(false);
      } else {
        setCreateError(msg);
      }
    } finally {
      setIsCreating(false);
    }
  }, [newName, newDescription, newAvatarUrl, communityCtx, nameAvailable]);

  const handleJoinCommunity = useCallback(async () => {
    if (joining) return;
    const code = inviteCode.trim().toUpperCase();
    if (code.length !== 8) {
      setJoinError(t('community.error.inviteCodeLength'));
      return;
    }
    setJoinError('');
    setJoining(true);
    try {
      const joined = await communityCtx.joinCommunity(code);
      if (!joined) {
        setJoinError(t('community.error.joinFailed'));
        return;
      }
      setJoinDialogOpen(false);
      setInviteCode('');
    } catch (err: any) {
      const msg = err?.message || t('community.error.joinFailed');
      if (msg.includes('not found') || msg.includes('invalid')) {
        setJoinError(t('community.error.invalidCode'));
      } else if (msg.includes('expired')) {
        setJoinError(t('community.error.codeExpired'));
      } else if (msg.includes('full')) {
        setJoinError(t('community.error.communityFull'));
      } else {
        setJoinError(msg);
      }
    } finally {
      setJoining(false);
    }
  }, [inviteCode, communityCtx, joining, t]);

  const handleSendMessage = useCallback(async () => {
    const content = messageInput.trim();
    if (!content || !selectedCommunityId || sending) return;
    const reply = replyToMessage?.id;
    const previous = pendingSend.current;
    const request = previous && previous.content === content && previous.reply === reply
      ? previous : { content, reply, id: crypto.randomUUID() };
    pendingSend.current = request;
    nearBottom.current = true;
    setSending(true);
    try {
      await communityCtx.sendMessage(selectedCommunityId, content, { replyToId: reply, clientId: request.id });
      if (pendingSend.current !== request) return;
      pendingSend.current = null;
      setMessageInput('');
      setReplyToMessage(null);
      if (messageInputRef.current) messageInputRef.current.style.height = 'auto';
    } catch {
      // The provider reports the error. Keep the text and retry ID.
    } finally {
      if (roomRef.current === selectedCommunityId) {
        setSending(false);
        messageInputRef.current?.focus();
      }
    }
  }, [messageInput, replyToMessage, selectedCommunityId, communityCtx, sending]);

  const handleEditMessage = useCallback(async (messageId: string) => {
    const content = editInput.trim();
    if (!content) return;
    try {
      if (!selectedCommunityId) return;
      await communityCtx.editMessage(selectedCommunityId, messageId, content);
      setEditingMessageId(null);
      setEditInput('');
    } catch (err) {
    }
  }, [editInput, selectedCommunityId, communityCtx]);

  const handleDeleteMessage = useCallback(async (messageId: string) => {
    try {
      if (!selectedCommunityId) return;
      await communityCtx.deleteMessage(selectedCommunityId, messageId);
      setContextMenuMessageId(null);
    } catch (err) {
    }
  }, [selectedCommunityId, communityCtx]);

  const handleCopyInviteCode = useCallback((code: string) => {
    if (!navigator.clipboard) {
      toast.error('Clipboard unavailable');
      return;
    }
    navigator.clipboard.writeText(code).then(
      () => toast.success(t('community.toast.codeCopied')),
      () => toast.error('Unable to copy invite code')
    );
  }, [t]);

  const handleCreateInviteCode = useCallback(async () => {
    if (!selectedCommunityId || creatingInvite) return;
    setCreatingInvite(true);
    try {
      const invite = await communityCtx.createInviteCode(selectedCommunityId);
      if (!invite) return;
      toast.success(t('community.toast.codeCreated'));
    } finally {
      setCreatingInvite(false);
    }
  }, [selectedCommunityId, communityCtx, creatingInvite, t]);

  const handleRevokeInviteCode = useCallback(async (code: string) => {
    if (!selectedCommunityId) return;
    try {
      // Find the invite code ID from the context data
      const ic = communityCtx.inviteCodes.find((c) => c.code === code);
      if (ic) {
        await communityCtx.revokeInviteCode(selectedCommunityId, ic.id);
        toast.success(t('community.toast.codeRevoked'));
      }
    } catch (err) {
    }
  }, [selectedCommunityId, communityCtx]);

  const handlePromoteMember = useCallback(async (userId: string) => {
    if (!selectedCommunityId) return;
    setActionLoading(userId);
    try {
      await communityCtx.updateMemberRole(selectedCommunityId, userId, 'admin');
      toast.success(t('community.toast.promoted'));
    } catch (err) {
      toast.error(t('community.error.promoteFailed'));
    } finally {
      setActionLoading(null);
    }
  }, [selectedCommunityId, communityCtx]);

  const handleDemoteMember = useCallback(async (userId: string) => {
    if (!selectedCommunityId) return;
    setActionLoading(userId);
    try {
      await communityCtx.updateMemberRole(selectedCommunityId, userId, 'member');
      toast.success(t('community.toast.demoted'));
    } catch (err) {
      toast.error(t('community.error.demoteFailed'));
    } finally {
      setActionLoading(null);
    }
  }, [selectedCommunityId, communityCtx]);

  const handleKickMember = useCallback(async (userId: string) => {
    if (!selectedCommunityId) return;
    setActionLoading(userId);
    try {
      await communityCtx.kickMember(selectedCommunityId, userId);
      toast.success(t('community.toast.memberRemoved'));
    } catch (err) {
      toast.error(t('community.error.removeFailed'));
    } finally {
      setActionLoading(null);
    }
  }, [selectedCommunityId, communityCtx]);

  const handleLeaveCommunity = useCallback(async () => {
    if (!selectedCommunityId) return;
    if (user?.id === communityOwnerId) {
      setLeaveDialogOpen(false);
      toast.error(t('community.error.ownerCannotLeave'));
      return;
    }
    try {
      await communityCtx.leaveCommunity(selectedCommunityId);
      setLeaveDialogOpen(false);
      toast.success(t('community.toast.left'));
      handleBackToCommunities();
    } catch (err) {
      // Error toast already shown by context
    }
  }, [selectedCommunityId, communityCtx, handleBackToCommunities, user?.id, communityOwnerId]);

  const handleDeleteCommunity = useCallback(async () => {
    if (!selectedCommunityId) return;
    try {
      await communityCtx.deleteCommunity(selectedCommunityId);
      setDeleteDialogOpen(false);
      toast.success(t('community.toast.deleted'));
      handleBackToCommunities();
    } catch (err) {
    }
  }, [selectedCommunityId, communityCtx, handleBackToCommunities]);

  const handleTransferOwnership = useCallback(async () => {
    if (!selectedCommunityId || !transferTarget) return;
    setActionLoading('transfer');
    try {
      await communityCtx.transferOwnership(selectedCommunityId, transferTarget.userId);
      toast.success(t('community.toast.ownershipTransferred'));
      setTransferDialogOpen(false);
      setTransferTarget(null);
    } catch (err: any) {
      toast.error(err?.message || t('community.error.transferFailed'));
    } finally {
      setActionLoading(null);
    }
  }, [selectedCommunityId, transferTarget, communityCtx]);

  const handleSaveSettings = useCallback(async () => {
    if (!selectedCommunityId) return;
    setSettingsSaving(true);
    try {
      await communityCtx.updateCommunity(selectedCommunityId, {
        name: settingsName,
        description: settingsDescription,
        maxMembers: settingsMaxMembers,
      });
      toast.success(t('community.toast.settingsSaved'));
    } catch (err) {
      toast.error(t('community.error.settingsFailed'));
    }
    setSettingsSaving(false);
  }, [settingsName, settingsDescription, settingsMaxMembers, selectedCommunityId, communityCtx]);

  const handleAvatarSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>, target: 'create' | 'settings') => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      return;
    }

    // For GIFs: read as raw base64 to preserve animation
    if (file.type === 'image/gif') {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        if (target === 'create') {
          setNewAvatarPreview(dataUrl);
          setNewAvatarUrl(dataUrl);
        } else {
          setSettingsAvatarPreview(dataUrl);
        }
      };
      reader.readAsDataURL(file);
      return;
    }

    // For static images: compress and resize to avatar dimensions
    const img = new Image();
    const blobUrl = URL.createObjectURL(file);
    img.onload = () => {
      const MAX_SIZE = 256;
      let { width, height } = img;
      if (width > MAX_SIZE || height > MAX_SIZE) {
        if (width > height) { height = Math.round((height / width) * MAX_SIZE); width = MAX_SIZE; }
        else { width = Math.round((width / height) * MAX_SIZE); height = MAX_SIZE; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
      if (target === 'create') {
        setNewAvatarPreview(dataUrl);
        setNewAvatarUrl(dataUrl);
      } else {
        setSettingsAvatarPreview(dataUrl);
      }
      URL.revokeObjectURL(blobUrl);
    };
    img.onerror = () => URL.revokeObjectURL(blobUrl);
    img.src = blobUrl;
  }, []);

  const handleSettingsAvatarUpload = useCallback(async () => {
    if (!selectedCommunityId || !settingsAvatarPreview) return;
    setAvatarUploading(true);
    try {
      const response = await apiFetch(`/api/communities/${selectedCommunityId}/avatar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: settingsAvatarPreview }),
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || t('community.error.avatarUploadFailed'));;
      }
      const result = await response.json();
      // Update the community in context
      await communityCtx.updateCommunity(selectedCommunityId, {
        avatarUrl: result.avatarUrl,
      });
      setSettingsAvatarPreview(null);
      toast.success(t('community.toast.avatarUpdated'));
    } catch (err) {
      toast.error(t('community.error.avatarUploadFailed'));
    } finally {
      setAvatarUploading(false);
    }
  }, [selectedCommunityId, settingsAvatarPreview, communityCtx]);

  const handleUpdatePrivacy = useCallback(async (field: string, value: boolean) => {
    if (!selectedCommunityId || privacySaving || !communityCtx.privacySettings) return;
    setPrivacySaving(true);
    try {
      // Map boolean toggle to the context's enum format
      const privacyValue = value ? 'everyone' : 'nobody';
      await communityCtx.updatePrivacy(selectedCommunityId, { [field]: privacyValue });
    } catch {
      // Keep the last confirmed settings.
    } finally {
      if (roomRef.current === selectedCommunityId) setPrivacySaving(false);
    }
  }, [selectedCommunityId, communityCtx, privacySaving]);

  // ─── Community Photos Handlers ─────────────────────────────────────────

  const fetchCommunityPhotos = useCallback(async () => {
    if (!selectedCommunityId) return;
    try {
      const res = await apiFetch(`/api/communities/${selectedCommunityId}/photos`);
      if (res.ok) {
        const data = await res.json();
        if (roomRef.current === selectedCommunityId) setCommunityPhotos(data.photos ?? []);
      }
    } catch {
      // Silent fail
    }
  }, [selectedCommunityId]);

  const handlePhotoSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) return;

    // For GIFs: skip canvas compression to preserve animation frames
    const uploadAsDataUrl = async (dataUrl: string) => {
      if (!selectedCommunityId) return;
      setPhotoUploading(true);
      try {
        const res = await apiFetch(`/api/communities/${selectedCommunityId}/photos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: dataUrl }),
        });
        if (res.ok) {
          const data = await res.json();
          if (roomRef.current !== selectedCommunityId) return;
          if (data.photo) setCommunityPhotos(prev => [...prev, data.photo]);
          toast.success(t('community.toast.photoUploaded'));
        } else {
          const err = await res.json().catch(() => ({}));
          toast.error(err.error || t('community.error.uploadFailed'));
        }
      } catch {
        toast.error(t('community.error.uploadFailed'));
      } finally {
        setPhotoUploading(false);
        if (photoInputRef.current) photoInputRef.current.value = '';
      }
    };

    if (file.type === 'image/gif') {
      // Read GIF as base64 directly — no canvas, preserves animation
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        uploadAsDataUrl(dataUrl);
      };
      reader.readAsDataURL(file);
      return;
    }

    // For static images: compress and resize via canvas
    const img = new Image();
    const blobUrl = URL.createObjectURL(file);
    img.onload = () => {
      const MAX_SIZE = 1024;
      let { width, height } = img;
      if (width > MAX_SIZE || height > MAX_SIZE) {
        if (width > height) { height = Math.round((height / width) * MAX_SIZE); width = MAX_SIZE; }
        else { width = Math.round((width / height) * MAX_SIZE); height = MAX_SIZE; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) { URL.revokeObjectURL(blobUrl); return; }
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      URL.revokeObjectURL(blobUrl);
      uploadAsDataUrl(dataUrl);
    };
    img.onerror = () => URL.revokeObjectURL(blobUrl);
    img.src = blobUrl;
  }, [selectedCommunityId]);

  const handleDeletePhoto = useCallback(async (photoId: string) => {
    if (!selectedCommunityId) return;
    setPhotoDeleting(photoId);
    try {
      const res = await apiFetch(`/api/communities/${selectedCommunityId}/photos`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoId }),
      });
      if (res.ok) {
        setCommunityPhotos(prev => prev.filter(p => p.id !== photoId));
        toast.success(t('community.toast.photoRemoved'));
      } else {
        toast.error(t('community.error.photoRemoveFailed'));
      }
    } catch {
      toast.error(t('community.error.photoRemoveFailed'));
    } finally {
      setPhotoDeleting(null);
    }
  }, [selectedCommunityId]);

  const handleOpenMemberDetail = useCallback(async (member: CommunityMember) => {
    if (!selectedCommunityId) return;
    const request = ++detailRequest.current;
    setSelectedMember(member);
    setMemberStatsDialogOpen(true);
    setMemberDetailLoading(true);
    setMemberDetailStats(null);

    try {
      const statsData = await communityCtx.getMemberStats(selectedCommunityId, member.user_id);
      if (request === detailRequest.current && statsData) setMemberDetailStats(statsData);
    } catch (err) {
    } finally {
      if (request === detailRequest.current) setMemberDetailLoading(false);
    }
  }, [selectedCommunityId, communityCtx]);

  // ─── Effects ─────────────────────────────────────────────────────────────

  // Whether the virtual keyboard is currently visible
  const isKeyboardVisible = vvHeight !== null && vvHeight < (typeof window !== 'undefined' ? window.innerHeight : 9999) * 0.85;

  // Helper: scroll chat to bottom
  const scrollChatToBottom = useCallback((smooth = false) => {
    // The ScrollArea's Viewport is the actual scrollable container
    const viewport = chatScrollRef.current?.querySelector('[data-slot="scroll-area-viewport"]') as HTMLElement | null;
    if (viewport) {
      viewport.scrollTo({ top: viewport.scrollHeight, behavior: smooth ? 'smooth' : 'instant' });
    }
  }, []);

  const latestId = messages.at(-1)?.id;
  const nearBottom = useRef(true);
  const anchor = useRef<{ height: number; top: number; first?: string } | null>(null);
  const firstId = messages[0]?.id;
  // The animated detail panel can mount after the initial messages have arrived.
  const attachChat = useCallback((element: HTMLDivElement | null) => {
    chatScrollRef.current = element;
    nearBottom.current = true;
    anchor.current = null;
    if (element) requestAnimationFrame(() => {
      if (chatScrollRef.current === element) scrollChatToBottom();
    });
  }, [scrollChatToBottom]);

  useLayoutEffect(() => {
    const saved = anchor.current;
    if (!saved || loadingOlder) return;
    anchor.current = null;
    const viewport = chatScrollRef.current?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]');
    if (viewport && saved.first !== firstId) viewport.scrollTop = saved.top + viewport.scrollHeight - saved.height;
  }, [firstId, loadingOlder]);

  useLayoutEffect(() => {
    if (activeTab === 'chat' && nearBottom.current && !messagesLoading) scrollChatToBottom();
  }, [latestId, activeTab, messagesLoading, scrollChatToBottom]);

  const loadOlder = async () => {
    if (loadingOlder) return;
    const viewport = chatScrollRef.current?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]');
    if (viewport) anchor.current = { height: viewport.scrollHeight, top: viewport.scrollTop, first: firstId };
    setLoadingOlder(true);
    try { await communityCtx.fetchMoreMessages(); }
    finally { if (roomRef.current === selectedCommunityId) setLoadingOlder(false); }
  };

  // When the keyboard opens/closes, the container resizes via communityDetailStyle
  // (position: fixed + vvHeight). We must scroll AFTER React has committed the new
  // layout to the DOM, otherwise the scroll is calculated against the old dimensions.
  // useLayoutEffect fires synchronously after DOM mutations but before browser paint.
  useLayoutEffect(() => {
    if (activeTab === 'chat' && nearBottom.current && vvHeight !== null) {
      scrollChatToBottom(false);
    }
  }, [vvHeight, activeTab, scrollChatToBottom]);

  // In-app notification (toast) when another user sends a message.
  // Only fires when user is NOT actively viewing the chat tab of that community,
  // and the message is genuinely new (not from initial load).
  const lastNotifiedMsgId = useRef<string | null>(null);
  const lastMessageCountRef = useRef(0);
  useEffect(() => {
    if (!user?.id || !selectedCommunityId || messages.length === 0) return;

    // After initial load, remember the count so we can detect NEW arrivals
    if (lastMessageCountRef.current === 0) {
      lastMessageCountRef.current = messages.length;
      lastNotifiedMsgId.current = messages[messages.length - 1]?.id ?? null;
      return;
    }

    // Detect a new message arriving (count increased)
    if (messages.length > lastMessageCountRef.current) {
      const latestMsg = messages[messages.length - 1];
      lastMessageCountRef.current = messages.length;

      // Skip: own message, system message, already notified, or user is on chat tab
      if (
        !latestMsg ||
        latestMsg.user_id === user.id ||
        latestMsg.type === 'system' ||
        latestMsg.id === lastNotifiedMsgId.current ||
        activeTab === 'chat'
      ) {
        return;
      }

      lastNotifiedMsgId.current = latestMsg.id;

      const communityName = currentCommunity?.name || t('community.fallbackName');
      toast(`${latestMsg.user_name}: ${latestMsg.content.slice(0, 60)}${latestMsg.content.length > 60 ? '…' : ''}`, {
        description: communityName,
        duration: 4000,
      });
    }
  }, [messages, activeTab, selectedCommunityId, user?.id, currentCommunity?.name]);

  // Track visualViewport height so the chat container can resize to fit
  // exactly the visible area above the keyboard (Instagram-like behavior).
  // Also scrolls to bottom on every resize event.
  useEffect(() => {
    if (activeTab !== 'chat' || !selectedCommunityId) return;
    const vv = window.visualViewport;
    if (!vv) return;

    const onResize = () => {
      setVvHeight(vv.height);
      if (activeTab === 'chat') {
        // Use rAF so the DOM has re-laid out before we scroll
        requestAnimationFrame(() => scrollChatToBottom(false));
      }
    };

    // Also listen for scroll (iOS Safari fires this when keyboard animates)
    const onScroll = () => {
      if (activeTab === 'chat') {
        requestAnimationFrame(() => scrollChatToBottom(false));
      }
    };

    vv.addEventListener('resize', onResize);
    vv.addEventListener('scroll', onScroll);
    // Set initial height
    setVvHeight(vv.height);

    return () => {
      vv.removeEventListener('resize', onResize);
      vv.removeEventListener('scroll', onScroll);
      setVvHeight(null);
    };
  }, [activeTab, selectedCommunityId, scrollChatToBottom]);

  // Load settings when community selected
  useEffect(() => {
    if (currentCommunity) {
      setSettingsName(currentCommunity.name);
      setSettingsDescription(currentCommunity.description || '');
      setSettingsMaxMembers(currentCommunity.max_members || 50);
    }
  }, [currentCommunity?.id, currentCommunity?.name, currentCommunity?.description, currentCommunity?.max_members]);

  // Fetch community photos when selected
  useEffect(() => {
    if (selectedCommunityId) {
      fetchCommunityPhotos();
    }
  }, [selectedCommunityId, fetchCommunityPhotos]);

  // ─── Render: Global Rankings Section ────────────────────────────────────

  const renderGlobalRankings = () => {
    if (globalRankingsLoading && !globalRankings) {
      return (
        <div className="px-4 pb-4">
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 p-3 rounded-xl bg-muted/50 animate-pulse">
                <div className="h-5 w-5 rounded-full bg-muted" />
                <div className="h-10 w-10 rounded-full bg-muted" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 w-28 rounded bg-muted" />
                  <div className="h-3 w-20 rounded bg-muted" />
                </div>
                <div className="h-6 w-10 rounded-full bg-muted" />
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (!globalRankings || globalRankings.length === 0) {
      if (globalRankingsLoading) return null; // skeleton already handled above
      return (
        <div className="px-4 py-6 text-center">
          <Trophy className="h-8 w-8 mx-auto text-muted-foreground/30 mb-2" />
          <p className="text-xs text-muted-foreground/50">{t('community.noGlobalRankings')}</p>
        </div>
      );
    }

    // Find top 3 for podium highlight
    const top3 = globalRankings.slice(0, 3);
    const rest = globalRankings.slice(3);

    return (
      <div className="px-4 pb-2">
        {/* Top 3 Podium */}
        <div className="grid grid-cols-3 gap-2 mb-4">
          {top3.map((entry) => {
            const tierConfig = getRankTierConfig(entry.rank_tier, t);
            const TierIcon = tierConfig.icon;
            const isUserCommunity = entry.is_member;
            const medalColors = ['text-amber-400', 'text-slate-400', 'text-amber-700'];
            const medalColorsDark = ['dark:text-amber-300', 'dark:text-slate-300', 'dark:text-amber-500'];
            const medalColor = medalColors[entry.rank - 1] || 'text-muted-foreground';
            const medalColorDark = medalColorsDark[entry.rank - 1] || '';

            return (
              <motion.button
                key={entry.community_id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: entry.rank * 0.05 }}
                onClick={() => isUserCommunity && handleSelectCommunity(entry.community_id)}
                className={cn(
                  "relative flex flex-col items-center p-3 rounded-2xl border transition-colors",
                  isUserCommunity
                    ? "bg-primary/5 dark:bg-primary/10 border-primary/20"
                    : "bg-card border-border"
                )}
              >
                {/* Rank badge */}
                <div className={cn("text-xs font-black tabular-nums mb-1.5", medalColor, medalColorDark)}>
                  #{entry.rank}
                </div>

                {/* Avatar */}
                <Avatar className={cn("h-10 w-10 mb-1.5 ring-2", isUserCommunity ? "ring-primary/30" : "ring-transparent")}>
                  <AvatarImage src={entry.avatar_url ?? undefined} />
                  <AvatarFallback className="text-xs">
                    {entry.name.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>

                {/* Name */}
                <p className={cn(
                  "text-[11px] font-semibold truncate w-full text-center leading-tight",
                  isUserCommunity ? "text-foreground" : "text-foreground/80"
                )}>
                  {entry.name}
                </p>

                {/* Score + Tier */}
                <div className="flex items-center gap-1 mt-1">
                  <TierIcon className={cn("h-3 w-3", tierConfig.color)} />
                  <span className={cn("text-[10px] font-bold tabular-nums", tierConfig.color)}>
                    {entry.composite_score}
                  </span>
                </div>

                {/* Members */}
                <span className="text-[9px] text-muted-foreground mt-0.5">
                  {t('community.membersCount', { n: entry.member_count })}
                </span>

                {/* Member indicator */}
                {isUserCommunity && (
                  <div className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-emerald-500 flex items-center justify-center">
                    <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />
                  </div>
                )}
              </motion.button>
            );
          })}
        </div>

        {/* Rest of rankings (compact list) */}
        <div className="space-y-1">
          {rest.map((entry) => {
            const tierConfig = getRankTierConfig(entry.rank_tier, t);
            const TierIcon = tierConfig.icon;
            const isUserCommunity = entry.is_member;

            return (
              <motion.button
                key={entry.community_id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2 }}
                onClick={() => isUserCommunity && handleSelectCommunity(entry.community_id)}
                className={cn(
                  "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors text-left",
                  isUserCommunity
                    ? "bg-primary/5 dark:bg-primary/10"
                    : "hover:bg-muted/50 active:bg-muted/80"
                )}
              >
                {/* Rank number */}
                <span className="text-[11px] font-bold text-muted-foreground/60 tabular-nums w-6 text-right shrink-0">
                  {entry.rank}
                </span>

                {/* Avatar */}
                <Avatar className="h-8 w-8 shrink-0">
                  <AvatarImage src={entry.avatar_url ?? undefined} />
                  <AvatarFallback className="text-[10px]">
                    {entry.name.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>

                {/* Name + members */}
                <div className="flex-1 min-w-0">
                  <p className={cn(
                    "text-[13px] font-medium truncate leading-tight",
                    isUserCommunity ? "text-foreground" : "text-foreground/80"
                  )}>
                    {entry.name}
                  </p>
                  <p className="text-[10px] text-muted-foreground/60 mt-0.5">
                    {t('community.membersCount', { n: entry.member_count })}
                    {entry.is_private && ' · ' + t('community.private')}
                  </p>
                </div>

                {/* Score + tier */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <TierIcon className={cn("h-3.5 w-3.5", tierConfig.color)} />
                  <span className={cn("text-[12px] font-bold tabular-nums", tierConfig.color)}>
                    {entry.composite_score}
                  </span>
                </div>

                {/* Member check */}
                {isUserCommunity && (
                  <div className="h-4 w-4 rounded-full bg-emerald-500/15 flex items-center justify-center shrink-0">
                    <Check className="h-2.5 w-2.5 text-emerald-500" strokeWidth={3} />
                  </div>
                )}
              </motion.button>
            );
          })}
        </div>
      </div>
    );
  };

  // ─── Render: My Communities View ─────────────────────────────────────────

  const renderMyCommunities = () => {
    if (loading) {
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
          <CommunityCardSkeleton />
          <CommunityCardSkeleton />
          <CommunityCardSkeleton />
        </div>
      );
    }

    return (
      <div className="flex flex-col h-full">
        {/* Header — minimal, no border */}
        <div className="shrink-0 z-10">
          <div className="flex items-center justify-between px-4 pt-4 pb-2">
            <h1 className="text-2xl font-bold text-foreground tracking-tight">
              {t('community.title') || 'Communities'}
            </h1>
            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setJoinDialogOpen(true)}
                className="h-9 w-9 rounded-full"
              >
                <Users className="h-4.5 w-4.5" />
              </Button>
              <Button
                size="icon"
                onClick={() => setCreateDialogOpen(true)}
                className="h-9 w-9 rounded-full"
              >
                <Plus className="h-4.5 w-4.5" />
              </Button>
            </div>
          </div>

          {/* User's community ranks summary */}
          {userCommunityRanks.length > 0 && (
            <div className="px-4 pb-2">
              <div className="flex items-center gap-2">
                {userCommunityRanks.map((ucr) => {
                  const tierCfg = getRankTierConfig(
                    globalRankings?.find(r => r.community_id === ucr.community_id)?.rank_tier ?? 'starter',
                    t
                  );
                  const TierIcon = tierCfg.icon;
                  return (
                    <button
                      key={ucr.community_id}
                      onClick={() => handleSelectCommunity(ucr.community_id)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-primary/5 dark:bg-primary/10 border border-primary/15 text-[11px] font-medium text-foreground/80 hover:bg-primary/10 transition-colors"
                    >
                      <TierIcon className={cn("h-3 w-3", tierCfg.color)} />
                      <span>{ucr.name}</span>
                      <span className={cn("font-bold tabular-nums", tierCfg.color)}>#{ucr.rank}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto min-h-0">
          {/* ═══ Community List ═══ */}
          {communities.length === 0 ? (
            <div className="pb-[calc(6rem+env(safe-area-inset-bottom,0px))]">
              <EmptyState
                icon={Users}
                title={t('community.empty_title') || 'No Communities Yet'}
                description={t('community.empty_desc') || ''}
                action={
                  <div className="flex gap-3">
                    <Button variant="outline" onClick={() => setJoinDialogOpen(true)}>
                      <Users className="h-4 w-4 mr-2" />
                      {t('community.join')}
                    </Button>
                    <Button onClick={() => setCreateDialogOpen(true)}>
                      <Plus className="h-4 w-4 mr-2" />
                      {t('community.createButton')}
                    </Button>
                  </div>
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 px-4">
            <AnimatePresence mode="popLayout">
              {communities.map((community) => {
                const roleBadge = getRoleBadge(community.role, t);
                const RoleIcon = roleBadge.icon;
                return (
                  <motion.div
                    key={community.id}
                    layout
                    initial={{ opacity: 0, y: 20, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -20, scale: 0.97 }}
                    transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
                    className="cursor-pointer"
                    onClick={() => handleSelectCommunity(community.id)}
                  >
                    <div className="relative rounded-2xl overflow-hidden shadow-lg shadow-black/20 active:scale-[0.98] transition-transform duration-200">
                      {/* Image — determines card height naturally */}
                      {community.avatar_url ? (
                        <img
                          src={community.avatar_url}
                          alt=""
                          className="w-full block"
                        />
                      ) : (
                        <div className="w-full min-h-[220px] sm:min-h-[240px] bg-gradient-to-br from-primary/20 via-primary/10 to-transparent" />
                      )}

                      {/* Gradient overlay — bottom semi-transparent → top opaque */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-black/10" />

                      {/* Subtle glass border */}
                      <div className="absolute inset-0 rounded-2xl ring-1 ring-white/10" />

                      {/* Content — positioned over the image */}
                      <div className="absolute inset-0 flex flex-col justify-end p-4 pb-4">
                        {/* Top row — role + privacy */}
                        <div className="absolute top-3 left-3 flex items-center gap-1.5">
                          <Badge variant="outline" className={cn(
                            'text-[10px] px-1.5 py-0 border-white/20 bg-white/10 backdrop-blur-md text-white',
                          )}>
                            <RoleIcon className="h-2.5 w-2.5 mr-0.5" />
                            {roleBadge.label}
                          </Badge>
                          {community.is_private ? (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-white/15 bg-white/5 backdrop-blur-md text-white/70">
                              <Lock className="h-2.5 w-2.5 mr-0.5" />
                              {t('community.private')}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-white/15 bg-white/5 backdrop-blur-md text-white/70">
                              <UserPlus className="h-2.5 w-2.5 mr-0.5" />
                              {t('community.open')}
                            </Badge>
                          )}
                        </div>

                        {/* Bottom info */}
                        <div>
                          <h3 className="font-bold text-white text-[17px] drop-shadow-sm leading-tight mb-0.5">
                            {community.name}
                          </h3>
                          {community.description && (
                            <p className="text-[13px] text-white/70 line-clamp-2 mb-2 drop-shadow-sm">
                              {community.description}
                            </p>
                          )}
                          <div className="flex items-center gap-3 text-[12px] text-white/60">
                            <span className="flex items-center gap-1">
                              <Users className="h-3 w-3" />
                              {community.member_count}
                            </span>
                            <span className="flex items-center gap-1">
                              <MessageCircle className="h-3 w-3" />
                              {formatTimeAgo(community.last_active_at, t)}
                            </span>
                            <span className="ml-auto text-white/40">
                              {formatTimeAgo(community.created_at, t)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
            </div>
          )}

          {/* ═══ Divider ═══ */}
          {globalRankings && globalRankings.length > 0 && (
            <div className="px-4 py-3">
              <div className="flex items-center gap-2">
                <Separator className="flex-1" />
                <span className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-wider">
                  {t('community.globalRankings.title')}
                </span>
                <Separator className="flex-1" />
              </div>
            </div>
          )}

          {/* ═══ Global Rankings — at bottom ═══ */}
          <div className="pb-[calc(6rem+env(safe-area-inset-bottom,0px))]">
            {renderGlobalRankings()}
          </div>
        </div>
      </div>
    );
  };

  // ─── Render: Chat Tab ────────────────────────────────────────────────────

  const renderChatTab = () => {
    return (
      <div className="flex flex-col h-full">
        {/* Messages */}
        <div ref={attachChat} className="flex-1 overflow-hidden chat-area-bg"
          onScrollCapture={event => {
            const viewport = event.target as HTMLElement;
            if (viewport.dataset.slot === 'scroll-area-viewport') {
              nearBottom.current = viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop < 90;
            }
          }}>
          <ScrollArea className="h-full">
            <div className="flex flex-col">
              {!messagesLoading && communityCtx.hasMoreMessages && (
                <Button variant="ghost" size="sm" onClick={loadOlder} disabled={loadingOlder}>
                  {loadingOlder ? <Loader2 className="size-4 animate-spin" /> : 'Load older messages'}
                </Button>
              )}
              {messagesLoading ? (
                <div className="space-y-0">
                  <MessageSkeleton />
                  <MessageSkeleton />
                  <MessageSkeleton />
                  <MessageSkeleton />
                  <MessageSkeleton />
                </div>
              ) : messages.length === 0 ? (
                <EmptyState
                  icon={MessageCircle}
                  title={t('community.no_messages_title') || 'No Messages Yet'}
                  description={t('community.no_messages_desc') || 'Be the first to say hello to your community!'}
                />
              ) : (
                <AnimatePresence initial={false}>
                  {messages.map((msg, idx) => {
                    const isOwn = msg.user_id === user?.id;
                    const isSystem = msg.type === 'system';
                    const prevMsg = idx > 0 ? messages[idx - 1] : null;
                    const nextMsg = idx < messages.length - 1 ? messages[idx + 1] : null;
                    const isFirstInGroup = !prevMsg || prevMsg.user_id !== msg.user_id ||
                      (new Date(msg.created_at).getTime() - new Date(prevMsg.created_at).getTime() > TIME_GAP_MS);
                    const isLastInGroup = !nextMsg || nextMsg.user_id !== msg.user_id ||
                      (new Date(nextMsg.created_at).getTime() - new Date(msg.created_at).getTime() > TIME_GAP_MS) ||
                      nextMsg.type === 'system';
                    const showAvatar = isLastInGroup;
                    const showSenderHeader = isFirstInGroup;
                    const isEditing = editingMessageId === msg.id;
                    const isContextMenuOpen = contextMenuMessageId === msg.id;

                    if (isSystem) {
                      return (
                        <motion.div
                          key={msg.id}
                          initial={{ opacity: 0, scale: 0.95 }}
                          animate={{ opacity: 1, scale: 1 }}
                          className="flex justify-center py-1 px-4"
                        >
                          <span className="text-xs text-muted-foreground bg-muted/50 px-3 py-1 rounded-full">
                            {msg.content}
                          </span>
                        </motion.div>
                      );
                    }

                    // Insert time divider before this message if there's a gap or it's the first message
                    const showTimeDivider = isFirstInGroup && (idx === 0 || (prevMsg && prevMsg.type !== 'system'));

                    return (
                      <React.Fragment key={msg.id}>
                        {showTimeDivider && (
                          <div className="flex justify-center py-2 px-4">
                            <span className="text-[11px] text-muted-foreground bg-muted/40 px-3 py-0.5 rounded-full">
                              {formatDividerTime(msg.created_at, t)}
                            </span>
                          </div>
                        )}
                      <motion.div
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: isOwn ? 20 : -20 }}
                        transition={{ duration: 0.15 }}
                        className={cn(
                          'group relative flex gap-2 px-4 transition-colors',
                          isOwn ? 'flex-row-reverse' : '',
                          isFirstInGroup ? 'pt-1' : 'pt-0',
                          isLastInGroup ? 'pb-1.5' : 'pb-0.5'
                        )}
                        style={{ touchAction: 'pan-y' }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenuMessageId(isContextMenuOpen ? null : msg.id);
                        }}
                        onClick={() => {
                          if (isContextMenuOpen) setContextMenuMessageId(null);
                        }}
                        onTouchStart={(e) => {
                          const t = e.touches[0];
                          const strip = e.currentTarget.querySelector('.swipe-timestamp-strip') as HTMLElement | null;
                          swipeRef.current = {
                            msgId: msg.id,
                            startX: t.clientX,
                            startY: t.clientY,
                            isHoriz: null,
                            curX: t.clientX,
                            el: e.currentTarget as HTMLElement,
                            strip,
                          };
                        }}
                        onTouchMove={(e) => {
                          const s = swipeRef.current;
                          if (!s.el || s.msgId !== msg.id) return;
                          const t = e.touches[0];
                          const dx = t.clientX - s.startX;
                          const dy = t.clientY - s.startY;
                          if (s.isHoriz === null && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
                            s.isHoriz = Math.abs(dx) > Math.abs(dy) * 1.2;
                          }
                          if (!s.isHoriz) return;
                          s.curX = t.clientX;
                          const offset = Math.min(Math.max(dx, 0), 80);
                          s.el.style.transform = `translateX(${offset}px)`;
                          s.el.style.transition = 'none';
                          if (s.strip) {
                            s.strip.style.opacity = Math.min(offset / 40, 1).toString();
                          }
                        }}
                        onTouchEnd={() => {
                          const s = swipeRef.current;
                          if (!s.el || s.msgId !== msg.id) return;
                          const dx = s.curX - s.startX;
                          s.el.style.transition = 'transform 0.25s cubic-bezier(0.2, 0, 0, 1)';
                          s.el.style.transform = '';
                          if (s.strip) {
                            s.strip.style.opacity = '0';
                          }
                          swipeRef.current = { msgId: null, startX: 0, startY: 0, isHoriz: null, curX: 0, el: null, strip: null };
                        }}
                      >
                        {/* Swipe-to-reveal timestamp strip */}
                        <div className="swipe-timestamp-strip">
                          <Clock className="h-4 w-4 text-white drop-shadow-sm" />
                          <span className="text-[11px] text-white font-medium whitespace-nowrap">
                            {formatMessageTime(msg.created_at)}
                          </span>
                        </div>

                        {/* Avatar — shows on LAST message of group */}
                        <div className="shrink-0 pt-0.5">
                          {showAvatar ? (
                            <Avatar className="h-7 w-7">
                              <AvatarImage src={msg.user_avatar} />
                              <AvatarFallback className="text-xs bg-primary/10 text-primary">
                                {getInitials(msg.user_name)}
                              </AvatarFallback>
                            </Avatar>
                          ) : (
                            <div className="w-7" />
                          )}
                        </div>

                        {/* Message Content */}
                        <div className={cn('flex-1 min-w-0', isOwn && 'text-right')}>
                          {showSenderHeader && (
                            <div className={cn('flex items-center gap-1.5 mb-0.5', isOwn && 'flex-row-reverse')}>
                              <span className="text-[13px] font-medium text-foreground">
                                {msg.user_name}
                              </span>
                              {/* Role & rank badges */}
                              {msg.user_id === communityOwnerId && (
                                <Crown className="h-3 w-3 text-amber-500 shrink-0" />
                              )}
                              {msg.user_id !== communityOwnerId && memberRoleMap.get(msg.user_id) === 'admin' && (
                                <Shield className="h-3 w-3 text-primary shrink-0" />
                              )}
                              {topRankUserId && msg.user_id === topRankUserId && msg.user_id !== communityOwnerId && (
                                <Medal className="h-3 w-3 text-orange-500 shrink-0" />
                              )}
                            </div>
                          )}

                          {/* Reply indicator */}
                          {msg.reply_to && (
                            <div className={cn(
                              'flex items-center gap-1.5 mb-1 px-2 py-1 rounded-md bg-muted/50 text-xs text-muted-foreground',
                              isOwn && 'flex-row-reverse'
                            )}>
                              <CornerReplyIcon className="h-3 w-3 shrink-0" />
                              <span className="font-medium">{msg.reply_to.user_name}:</span>
                              <span className="truncate">{msg.reply_to.content}</span>
                            </div>
                          )}

                          {/* Edit mode */}
                          {isEditing ? (
                            <div className="flex items-center gap-2 mt-1">
                              <Input
                                value={editInput}
                                onChange={(e) => setEditInput(e.target.value)}
                                className="h-8 text-sm"
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleEditMessage(msg.id);
                                  if (e.key === 'Escape') { setEditingMessageId(null); setEditInput(''); }
                                }}
                                autoFocus
                              />
                              <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => handleEditMessage(msg.id)}>
                                <Check className="h-4 w-4" />
                              </Button>
                              <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => { setEditingMessageId(null); setEditInput(''); }}>
                                <X className="h-4 w-4" />
                              </Button>
                            </div>
                          ) : (
                            <div className={cn(
                              'inline-block px-3 py-1.5 text-[15px] max-w-[85%] break-words leading-snug',
                              isOwn
                                ? cn(
                                    'bg-primary text-primary-foreground',
                                    isFirstInGroup && isLastInGroup && 'rounded-2xl rounded-br-md',
                                    isFirstInGroup && !isLastInGroup && 'rounded-2xl rounded-br-sm',
                                    !isFirstInGroup && isLastInGroup && 'rounded-2xl rounded-br-md rounded-tr-sm',
                                    !isFirstInGroup && !isLastInGroup && 'rounded-2xl rounded-br-sm rounded-tr-sm',
                                  )
                                : cn(
                                    'bg-muted text-foreground',
                                    isFirstInGroup && isLastInGroup && 'rounded-2xl rounded-bl-md',
                                    isFirstInGroup && !isLastInGroup && 'rounded-2xl rounded-bl-sm',
                                    !isFirstInGroup && isLastInGroup && 'rounded-2xl rounded-bl-md rounded-tl-sm',
                                    !isFirstInGroup && !isLastInGroup && 'rounded-2xl rounded-bl-sm rounded-tl-sm',
                                  )
                            )}>
                              {msg.content}
                            </div>
                          )}

                          {/* Context menu for own messages */}
                          {isContextMenuOpen && isOwn && !isEditing && (
                            <div className="flex items-center gap-1 mt-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReplyToMessage(msg);
                                  setContextMenuMessageId(null);
                                  messageInputRef.current?.focus();
                                }}
                              >
                                {t('community.reply')}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingMessageId(msg.id);
                                  setEditInput(msg.content);
                                  setContextMenuMessageId(null);
                                }}
                              >
                                {t('community.editMessage')}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs text-destructive hover:text-destructive"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteMessage(msg.id);
                                }}
                              >
                                {t('community.deleteMessage')}
                              </Button>
                            </div>
                          )}

                          {/* Context menu for other users' messages — reply only */}
                          {isContextMenuOpen && !isOwn && !isEditing && (
                            <div className="flex items-center gap-1 mt-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReplyToMessage(msg);
                                  setContextMenuMessageId(null);
                                  messageInputRef.current?.focus();
                                }}
                              >
                                {t('community.reply')}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setContextMenuMessageId(null);
                                }}
                              >
                                <X className="h-3 w-3 mr-0.5" />
                                {t('community.cancel')}
                              </Button>
                            </div>
                          )}
                        </div>
                      </motion.div>
                      </React.Fragment>
                    );
                  })}
                </AnimatePresence>
              )}
              {/* Bottom spacer — keeps last message above input field */}
              {!messagesLoading && messages.length > 0 && (
                <div className="h-3 shrink-0" />
              )}
            </div>
          </ScrollArea>
        </div>

        {/* Reply indicator */}
        <AnimatePresence>
          {replyToMessage && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="border-t border-border bg-muted/30 overflow-hidden"
            >
              <div className="flex items-center gap-2 px-4 py-2">
                <CornerReplyIcon className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-medium text-foreground">{replyToMessage.user_name}</span>
                  <p className="text-xs text-muted-foreground truncate">{replyToMessage.content}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0 shrink-0"
                  onClick={() => setReplyToMessage(null)}
                >
                  <X className="h-3 w-3" />
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Message Input — Instagram-style */}
        <div className="shrink-0 border-t border-border bg-background/95 backdrop-blur-sm safe-area-inset-bottom">
          <div className="px-3 pt-2.5 pb-3">
            <div className="flex items-end gap-2">
              <div className="flex-1 relative">
                <textarea
                  ref={messageInputRef}
                  readOnly={sending}
                  value={messageInput}
                  onChange={(e) => {
                    if (e.target.value.length <= 2000) setMessageInput(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  onFocus={() => scrollChatToBottom(false)}
                  placeholder={t('community.message_placeholder') || 'Message...'}
                  rows={1}
                  maxLength={2000}
                  enterKeyHint="send"
                  autoComplete="off"
                  className="w-full resize-none rounded-xl border border-border/80 bg-muted/40 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/40 transition-all duration-150 min-h-[40px] max-h-[100px] overflow-y-auto"
                  style={{ height: 'auto', overflow: messageInput.includes('\n') ? 'auto' : 'hidden' }}
                  onInput={(e) => {
                    const target = e.target as HTMLTextAreaElement;
                    target.style.height = 'auto';
                    target.style.overflow = messageInput.includes('\n') ? 'auto' : 'hidden';
                    const nextH = Math.min(target.scrollHeight, 100);
                    target.style.height = `${nextH}px`;
                  }}
                />
                {/* Character counter — appears near limit */}
                {messageInput.length > 1800 && (
                  <span className={cn(
                    'absolute bottom-1.5 right-2.5 text-[10px] tabular-nums transition-colors',
                    messageInput.length >= 2000
                      ? 'text-destructive font-semibold'
                      : messageInput.length >= 1900
                        ? 'text-amber-500'
                        : 'text-muted-foreground/50'
                  )}>
                    {messageInput.length}/2000
                  </span>
                )}
              </div>
              <Button
                size="icon"
                className={cn(
                  'h-10 w-10 shrink-0 rounded-full transition-all duration-200',
                  messageInput.trim()
                    ? 'bg-primary hover:bg-primary/90 shadow-md shadow-primary/20'
                    : 'bg-muted text-muted-foreground/50'
                )}
                onClick={handleSendMessage}
                disabled={sending || !messageInput.trim()}
                onPointerDown={(e) => e.preventDefault()}
              >
                <Send className={cn(
                  'h-4 w-4 transition-transform duration-200',
                  messageInput.trim() && 'translate-x-[1px] -translate-y-[1px]'
                )} />
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ─── Render: Members Tab ─────────────────────────────────────────────────

  const renderMembersTab = () => {
    // Sort: by rank_position (asc) if available, then by role
    const sortedMembers = [...members].sort((a, b) => {
      const aRank = (a as any).rank_position ?? 999;
      const bRank = (b as any).rank_position ?? 999;
      if (aRank !== 999 || bRank !== 999) return aRank - bRank;
      const roleOrder = { owner: 0, admin: 1, member: 2 };
      return (roleOrder[a.role] ?? 2) - (roleOrder[b.role] ?? 2);
    });

    return (
      <div className="flex flex-col h-full">
        {isAdminOrOwner && (
          <div className="p-4 pb-2">
            <Button variant="outline" className="w-full h-10" onClick={() => {
              const activeCode = inviteCodes.find((c) => c.is_active);
              if (activeCode) handleCopyInviteCode(activeCode.code);
            }}>
              <Copy className="h-4 w-4 mr-2" />
              {t('community.copyInviteCode')}
            </Button>
          </div>
        )}

        {membersLoading ? (
          <div className="space-y-0 p-4">
            <MemberSkeleton /><MemberSkeleton /><MemberSkeleton /><MemberSkeleton />
          </div>
        ) : sortedMembers.length === 0 ? (
          <EmptyState icon={Users} title={t('community.noMembers') || ''} description={t('community.noMembersDesc') || ''} />
        ) : (
          <ScrollArea className="flex-1">
            <div className="divide-y divide-border">
              {sortedMembers.map((member, idx) => {
                  const roleBadge = getRoleBadge(member.role, t);
                  const RoleIcon = roleBadge.icon;
                  const canManage = isAdminOrOwner && member.user_id !== user?.id && member.role !== 'owner';
                  const m = member as any;
                  const rank = m.rank_position;
                  const score = m.composite_score;
                  const isOnline = m.is_online;
                  const rankStyle = rank ? getRankStyle(rank) : null;

                  return (
                    <motion.div key={member.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.05, delay: Math.min(idx * 0.01, 0.3) }}>
                      <div className="flex items-center gap-2.5 p-3 hover:bg-muted/30 transition-colors cursor-pointer active:bg-muted/50" onClick={() => handleOpenMemberDetail(member)}>
                        <div className="shrink-0 w-7 flex justify-center">
                          {rankStyle && rank ? (
                            <div className={cn('w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold', rankStyle.bg, rankStyle.color)}>{rank}</div>
                          ) : (
                            <span className="text-xs text-muted-foreground w-7 text-center">{rank ? rank : '—'}</span>
                          )}
                        </div>
                        <div className="relative shrink-0">
                          <Avatar className="h-10 w-10">
                            <AvatarImage src={member.user_avatar} />
                            <AvatarFallback className="bg-primary/10 text-primary text-sm">{getInitials(member.user_name)}</AvatarFallback>
                          </Avatar>
                          {isOnline && <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-background" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-foreground truncate text-sm">{member.user_name}</span>
                            <Badge variant="outline" className={cn('text-[10px] px-1.5 py-0 shrink-0', roleBadge.className)}>
                              <RoleIcon className="h-2.5 w-2.5 mr-0.5" />{roleBadge.label}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-2.5 mt-0.5 text-[11px] text-muted-foreground">
                            {score != null && <span className="flex items-center gap-0.5"><Activity className="h-3 w-3" />{score}</span>}
                            {(m.current_streak ?? 0) > 0 && <span className="flex items-center gap-0.5 text-orange-500"><Flame className="h-3 w-3" />{m.current_streak}d</span>}
                            {(m.level ?? 0) > 0 && <span className="flex items-center gap-0.5 text-yellow-500"><Star className="h-3 w-3" />Lv.{m.level}</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {score != null && (
                            <div className="h-1.5 w-12 rounded-full bg-muted overflow-hidden">
                              <div className={cn('h-full rounded-full transition-all', score >= 80 ? 'bg-emerald-500' : score >= 50 ? 'bg-amber-500' : 'bg-red-400')} style={{ width: `${Math.min(score, 100)}%` }} />
                            </div>
                          )}
                          <ChevronRight className="h-4 w-4 text-muted-foreground/50" />
                          {canManage && (
                            <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                              {member.role === 'member' && <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => handlePromoteMember(member.user_id)}><Shield className="h-3 w-3" /></Button>}
                              {member.role === 'admin' && isOwner && <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => handleDemoteMember(member.user_id)}><ChevronLeft className="h-3 w-3" /></Button>}
                              <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-destructive hover:text-destructive" onClick={() => handleKickMember(member.user_id)}><X className="h-3 w-3" /></Button>
                            </div>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
          </ScrollArea>
        )}
      </div>
    );
  };

  // ─── Render: Leaderboard Tab ─────────────────────────────────────────────

  const renderLeaderboardTab = () => {
    const boardStatsData = communityCtx.boardStats;
    const boardSignalsData = communityCtx.boardSignals;
    const boardLoading = communityCtx.loading.board;
    const tierConfig = getRankTierConfig(boardStatsData?.rank_tier ?? 'bronze', t);
    const TierIcon = tierConfig.icon;

    return (
      <div className="flex flex-col h-full min-h-0">
        <ScrollArea className="flex-1 min-h-0">
          <div className="p-4 space-y-4 pb-32">
            {/* ═══ A. Community Header ═══ */}
            <div>
              <h2 className="font-bold text-foreground text-base truncate">{currentCommunity?.name}</h2>
            </div>

            {/* ═══ B. Global Community Score ═══ */}
            {boardLoading ? (
              <div className="animate-pulse">
                <div className="h-28 rounded-xl bg-muted" />
              </div>
            ) : boardStatsData ? (
              <div className={cn('rounded-xl border p-4 shadow-sm', tierConfig.bg, tierConfig.border)}>
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <div className={cn('flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold', tierConfig.bg, tierConfig.color, 'border', tierConfig.border)}>
                        <TierIcon className="h-3 w-3" />
                        {tierConfig.label}
                      </div>
                      <Popover>
                        <PopoverTrigger asChild>
                          <button className="h-4 w-4 rounded-full flex items-center justify-center text-[10px] font-bold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors" aria-label={t('community.aria.rankInfo')}>
                            !
                          </button>
                        </PopoverTrigger>
                        <PopoverContent side="top" align="end" className="w-72 p-0">
                          <div className="p-3 pb-2">
                            <p className="text-xs font-semibold text-foreground mb-0.5">{t('community.leaderboard.communityRanks')}</p>
                            <p className="text-[10px] text-muted-foreground">{t('community.leaderboard.ranksDesc')}</p>
                          </div>
                          <div className="max-h-52 overflow-y-auto">
                            {[
                              { tier: 'transcend', label: t('community.rankTier.transcend'), min: 90, icon: Flame, color: 'text-amber-400' },
                              { tier: 'legend', label: t('community.rankTier.legend'), min: 82, icon: Crown, color: 'text-purple-500' },
                              { tier: 'master', label: t('community.rankTier.master'), min: 73, icon: Star, color: 'text-rose-500' },
                              { tier: 'diamond', label: t('community.rankTier.diamond'), min: 63, icon: Gem, color: 'text-teal-500' },
                              { tier: 'platinum', label: t('community.rankTier.platinum'), min: 53, icon: Medal, color: 'text-cyan-500' },
                              { tier: 'gold', label: t('community.rankTier.gold'), min: 43, icon: Trophy, color: 'text-amber-500' },
                              { tier: 'silver', label: t('community.rankTier.silver'), min: 33, icon: Medal, color: 'text-slate-500' },
                              { tier: 'bronze', label: t('community.rankTier.bronze'), min: 23, icon: Medal, color: 'text-amber-700' },
                              { tier: 'steel', label: t('community.rankTier.steel'), min: 14, icon: Shield, color: 'text-zinc-500' },
                              { tier: 'iron', label: t('community.rankTier.iron'), min: 5, icon: Shield, color: 'text-zinc-600' },
                              { tier: 'starter', label: t('community.rankTier.starter'), min: 0, icon: Activity, color: 'text-stone-400' },
                            ].map((r, i) => {
                              const RIcon = r.icon;
                              const isCurrent = r.tier === (boardStatsData?.rank_tier ?? 'starter');
                              return (
                                <div key={r.tier} className={cn('flex items-center gap-2 px-3 py-1.5', isCurrent && 'bg-muted/60')}>
                                  <span className="text-[10px] text-muted-foreground w-3 text-right">{i + 1}</span>
                                  <RIcon className={cn('h-3 w-3', r.color)} />
                                  <span className={cn('text-xs font-medium flex-1', isCurrent ? 'text-foreground' : 'text-muted-foreground')}>{r.label}</span>
                                  <span className="text-[10px] text-muted-foreground tabular-nums">{r.min}+</span>
                                </div>
                              );
                            })}
                          </div>
                          <div className="p-2 pt-1 border-t">
                            <p className="text-[11px] text-muted-foreground text-center">{t('community.leaderboard.ranksFooter')}</p>
                          </div>
                        </PopoverContent>
                      </Popover>
                    </div>
                    <motion.div
                      className={cn('text-4xl font-black tracking-tight', tierConfig.color)}
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.4, ease: 'easeOut' }}
                    >
                      {boardStatsData.community_score}
                    </motion.div>
                    <div className="text-xs text-muted-foreground mt-0.5">{t('community.leaderboard.communityScore')}</div>
                  </div>
                  {/* Delta indicator */}
                  {boardStatsData.score_delta !== null && (
                    <div className={cn(
                      'flex items-center gap-1 px-2.5 py-1 rounded-lg text-sm font-semibold',
                      boardStatsData.score_delta > 0
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                        : boardStatsData.score_delta < 0
                          ? 'bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400'
                          : 'bg-muted text-muted-foreground'
                    )}>
                      {boardStatsData.score_delta > 0 ? (
                        <ArrowUp className="h-3.5 w-3.5" />
                      ) : boardStatsData.score_delta < 0 ? (
                        <ArrowDown className="h-3.5 w-3.5" />
                      ) : null}
                      {boardStatsData.score_delta > 0 ? `+${boardStatsData.score_delta}` : boardStatsData.score_delta}
                    </div>
                  )}
                </div>

                {/* Score breakdown mini-cards */}
                <div className="grid grid-cols-4 gap-1.5 mt-3">
                  <div className="text-center p-2 rounded-xl bg-black/5 dark:bg-white/5 overflow-hidden">
                    <Dumbbell className="h-3.5 w-3.5 mx-auto mb-0.5 text-blue-500" />
                    <div className="text-sm font-bold text-foreground tabular-nums">{boardStatsData.avg_workout_score}</div>
                    <div className="text-[10px] text-muted-foreground uppercase truncate">{t('community.workoutScore')}</div>
                  </div>
                  <div className="text-center p-2 rounded-xl bg-black/5 dark:bg-white/5 overflow-hidden">
                    <Utensils className="h-3.5 w-3.5 mx-auto mb-0.5 text-green-500" />
                    <div className="text-sm font-bold text-foreground tabular-nums">{boardStatsData.avg_nutrition_score}</div>
                    <div className="text-[10px] text-muted-foreground uppercase truncate">{t('community.nutritionScore')}</div>
                  </div>
                  <div className="text-center p-2 rounded-xl bg-black/5 dark:bg-white/5 overflow-hidden">
                    <TrendingUp className="h-3.5 w-3.5 mx-auto mb-0.5 text-pink-500" />
                    <div className="text-sm font-bold text-foreground tabular-nums">{boardStatsData.avg_progress_score}</div>
                    <div className="text-[10px] text-muted-foreground uppercase truncate">{t('community.progressScore')}</div>
                  </div>
                  <div className="text-center p-2 rounded-xl bg-black/5 dark:bg-white/5 overflow-hidden">
                    <Flame className="h-3.5 w-3.5 mx-auto mb-0.5 text-amber-500" />
                    <div className="text-sm font-bold text-foreground tabular-nums">{boardStatsData.avg_engagement_score}</div>
                    <div className="text-[10px] text-muted-foreground uppercase truncate">{t('community.engagementScore')}</div>
                  </div>
                </div>
              </div>
            ) : null}

            {/* ═══ C. Leaderboard ═══ */}
            <div>
              {/* Period Toggle */}
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-foreground">{t('community.leaderboard')}</h3>
                <div className="flex items-center gap-1 bg-muted rounded-lg p-0.5">
                  <Button
                    variant={leaderboardPeriod === 'weekly' ? 'default' : 'ghost'}
                    size="sm"
                    className={cn(
                      'h-7 px-3 text-[11px]',
                      leaderboardPeriod === 'weekly' && 'shadow-sm'
                    )}
                    onClick={() => {
                      setLeaderboardPeriod('weekly');
                      if (selectedCommunityId) {
                        communityCtx.fetchBoardData(selectedCommunityId, 'weekly');
                      }
                    }}
                  >
                    {t('community.weekly')}
                  </Button>
                  <Button
                    variant={leaderboardPeriod === 'monthly' ? 'default' : 'ghost'}
                    size="sm"
                    className={cn(
                      'h-7 px-3 text-[11px]',
                      leaderboardPeriod === 'monthly' && 'shadow-sm'
                    )}
                    onClick={() => {
                      setLeaderboardPeriod('monthly');
                      if (selectedCommunityId) {
                        communityCtx.fetchBoardData(selectedCommunityId, 'monthly');
                      }
                    }}
                  >
                    {t('community.monthly')}
                  </Button>
                </div>
              </div>

              {/* Leaderboard List */}
              {boardLoading && leaderboard.length === 0 ? (
                <div className="space-y-0">
                  <LeaderboardSkeleton />
                  <LeaderboardSkeleton />
                  <LeaderboardSkeleton />
                  <LeaderboardSkeleton />
                </div>
              ) : leaderboard.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-center">
                  <div className="h-14 w-14 rounded-full bg-muted flex items-center justify-center mb-3">
                    <Trophy className="h-7 w-7 text-muted-foreground/50" />
                  </div>
                  <h3 className="text-sm font-semibold text-foreground mb-1">
                    {t('community.no_leaderboard_title') || 'No Leaderboard Data'}
                  </h3>
                  <p className="text-xs text-muted-foreground max-w-[200px]">
                    {t('community.no_leaderboard_desc') || 'Start logging workouts to see the leaderboard!'}
                  </p>
                </div>
              ) : (
                <div className="space-y-0.5">
                  <AnimatePresence>
                    {leaderboard.map((entry, idx) => {
                      const rankStyle = getRankStyle(entry.rank);
                      const RankIcon = rankStyle.icon;
                      const { maxWorkout, maxNutrition, maxConsistency, maxPr } = leaderboardMaxes;

                      return (
                        <motion.div
                          key={entry.user_id}
                          layout
                          initial={{ opacity: 0, y: 5 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.1, delay: Math.min(idx * 0.02, 0.6) }}
                          className={cn(
                            'flex items-center gap-3 p-3 rounded-xl transition-colors',
                            rankStyle.bg,
                            entry.is_current_user && 'ring-1 ring-inset ring-primary/30 bg-primary/5'
                          )}
                        >
                          {/* Rank */}
                          <div className={cn('w-7 text-center font-bold text-base shrink-0', rankStyle.color)}>
                            {RankIcon ? <RankIcon className="h-5 w-5 mx-auto" /> : `#${entry.rank}`}
                          </div>

                          {/* Avatar */}
                          <Avatar className="h-9 w-9 shrink-0">
                            <AvatarImage src={entry.user_avatar} />
                            <AvatarFallback className="text-xs bg-primary/10 text-primary">
                              {getInitials(entry.user_name)}
                            </AvatarFallback>
                          </Avatar>

                          {/* Name + Score Bars */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className="font-medium text-foreground text-sm truncate">
                                {entry.user_name}
                              </span>
                              {entry.is_current_user && (
                                <Badge variant="outline" className="text-[10px] px-1 py-0 shrink-0 bg-primary/10 text-primary border-primary/20">
                                  {t('community.leaderboard.you')}
                                </Badge>
                              )}
                            </div>

                            {/* Compact score bars */}
                            <div className="flex items-center gap-1.5">
                              <div className="flex-1 h-1.5 bg-muted/60 rounded-full overflow-hidden">
                                <motion.div
                                  className="h-full rounded-full bg-blue-500"
                                  initial={{ width: 0 }}
                                  animate={{ width: `${Math.min((entry.breakdown.workout_score / maxWorkout) * 100, 100)}%` }}
                                  transition={{ duration: 0.3, delay: Math.min(idx * 0.02, 0.6) }}
                                />
                              </div>
                              <div className="flex-1 h-1.5 bg-muted/60 rounded-full overflow-hidden">
                                <motion.div
                                  className="h-full rounded-full bg-green-500"
                                  initial={{ width: 0 }}
                                  animate={{ width: `${Math.min((entry.breakdown.nutrition_score / maxNutrition) * 100, 100)}%` }}
                                  transition={{ duration: 0.3, delay: Math.min(idx * 0.02, 0.6) }}
                                />
                              </div>
                              <div className="flex-1 h-1.5 bg-muted/60 rounded-full overflow-hidden">
                                <motion.div
                                  className="h-full rounded-full bg-pink-500"
                                  initial={{ width: 0 }}
                                  animate={{ width: `${Math.min((entry.breakdown.consistency_score / maxConsistency) * 100, 100)}%` }}
                                  transition={{ duration: 0.3, delay: Math.min(idx * 0.02, 0.6) }}
                                />
                              </div>
                              <div className="flex-1 h-1.5 bg-muted/60 rounded-full overflow-hidden">
                                <motion.div
                                  className="h-full rounded-full bg-amber-500"
                                  initial={{ width: 0 }}
                                  animate={{ width: `${Math.min((entry.breakdown.pr_score / maxPr) * 100, 100)}%` }}
                                  transition={{ duration: 0.3, delay: Math.min(idx * 0.02, 0.6) }}
                                />
                              </div>
                            </div>
                          </div>

                          {/* Composite Score */}
                          <div className="text-right shrink-0">
                            <div className="text-base font-bold text-foreground leading-none">
                              {Math.round(entry.composite_score)}
                            </div>
                            <div className="text-[10px] text-muted-foreground mt-0.5">{t('community.leaderboard.pts')}</div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}
            </div>

            {/* ═══ D. Activity Signals ═══ */}
            {!boardLoading && boardSignalsData && boardSignalsData.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-foreground mb-2">{t('community.leaderboard.activitySignals')}</h3>
                <div className="space-y-1.5">
                  <AnimatePresence>
                    {boardSignalsData.map((signal, i) => {
                      const SignalIcon = getSignalIcon(signal.icon);
                      return (
                        <motion.div
                          key={`${signal.type}-${signal.message}-${i}`}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.2, delay: i * 0.05 }}
                          className={cn(
                            'flex items-center gap-2.5 p-2.5 rounded-lg',
                            signal.type === 'positive' && 'bg-emerald-50/70 dark:bg-emerald-950/20',
                            signal.type === 'warning' && 'bg-amber-50/70 dark:bg-amber-950/20',
                            signal.type === 'neutral' && 'bg-muted/50'
                          )}
                        >
                          <div className={cn(
                            'h-7 w-7 rounded-lg flex items-center justify-center shrink-0',
                            signal.type === 'positive' && 'bg-emerald-100 dark:bg-emerald-950/40',
                            signal.type === 'warning' && 'bg-amber-100 dark:bg-amber-950/40',
                            signal.type === 'neutral' && 'bg-muted'
                          )}>
                            <SignalIcon className={cn(
                              'h-3.5 w-3.5',
                              signal.type === 'positive' && 'text-emerald-600 dark:text-emerald-400',
                              signal.type === 'warning' && 'text-amber-600 dark:text-amber-400',
                              signal.type === 'neutral' && 'text-muted-foreground'
                            )} />
                          </div>
                          <span className={cn(
                            'text-xs',
                            signal.type === 'warning' ? 'text-amber-800 dark:text-amber-300 font-medium' : 'text-foreground'
                          )}>
                            {signal.message}
                          </span>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              </div>
            )}
          </div>
        </ScrollArea>
      </div>
    );
  };

  // ─── Render: Settings Tab ────────────────────────────────────────────────

  const renderSettingsTab = () => {
    return (
      <div className="flex flex-col h-full min-h-0">
        <ScrollArea className="flex-1 min-h-0">
          <div className="p-4 space-y-6 pb-32">
            {/* Community Info — Admin/Owner Only */}
            {isAdminOrOwner && (
              <>
                <div>
                  <h3 className="text-sm font-semibold text-foreground mb-3">
                    {t('community.settings.communityInfo')}
                  </h3>
                  <div className="space-y-3">
                    {/* Avatar Upload */}
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">{t('community.settings.avatar')}</label>
                      <div className="flex items-center gap-3">
                        <div
                          className="relative h-14 w-14 rounded-full bg-muted flex items-center justify-center cursor-pointer overflow-hidden group shrink-0"
                          onClick={() => settingsAvatarInputRef.current?.click()}
                        >
                          {settingsAvatarPreview ? (
                            <img src={settingsAvatarPreview} alt={t('community.alt.newAvatar')} className="h-full w-full object-cover" />
                          ) : currentCommunity?.avatar_url ? (
                            <Avatar className="h-14 w-14">
                              <AvatarImage src={currentCommunity.avatar_url} alt={currentCommunity.name} />
                              <AvatarFallback className="bg-primary/10 text-primary">
                                {getInitials(currentCommunity.name)}
                              </AvatarFallback>
                            </Avatar>
                          ) : (
                            <Users className="h-6 w-6 text-muted-foreground" />
                          )}
                          <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <Camera className="h-5 w-5 text-white" />
                          </div>
                        </div>
                        <div className="flex-1">
                          {settingsAvatarPreview ? (
                            <div className="flex items-center gap-2">
                              <Button
                                size="sm"
                                className="h-8 text-xs"
                                onClick={handleSettingsAvatarUpload}
                                disabled={avatarUploading}
                              >
                                {avatarUploading ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}
                                {avatarUploading ? t('community.settings.uploading') : t('community.settings.apply')}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 text-xs"
                                onClick={() => setSettingsAvatarPreview(null)}
                                disabled={avatarUploading}
                              >
                                {t('community.cancel')}
                              </Button>
                            </div>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8 text-xs"
                              onClick={() => settingsAvatarInputRef.current?.click()}
                            >
                              <Camera className="h-3.5 w-3.5 mr-1.5" />
                              {t('community.settings.change')}
                            </Button>
                          )}
                          <p className="text-xs text-muted-foreground mt-0.5">{t('community.settings.avatarFormats')}</p>
                        </div>
                        <input
                          ref={settingsAvatarInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => handleAvatarSelect(e, 'settings')}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">{t('community.name')}</label>
                      <Input
                        value={settingsName}
                        onChange={(e) => setSettingsName(e.target.value)}
                        maxLength={50}
                        className="h-9"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">{t('community.description')}</label>
                      <textarea
                        value={settingsDescription}
                        onChange={(e) => setSettingsDescription(e.target.value)}
                        maxLength={500}
                        rows={3}
                        className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 resize-none"
                      />
                      <span className="text-xs text-muted-foreground">{settingsDescription.length}/500</span>
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">{t('community.maxMembers')}</label>
                      <Input
                        type="number"
                        value={settingsMaxMembers}
                        onChange={(e) => setSettingsMaxMembers(Math.min(500, Math.max(2, parseInt(e.target.value) || 2)))}
                        min={2}
                        max={500}
                        className="h-9"
                      />
                    </div>
                    <Button
                      onClick={handleSaveSettings}
                      disabled={settingsSaving}
                      className="w-full h-9"
                    >
                      {settingsSaving ? t('community.settings.saving') : t('community.settings.saveChanges')}
                    </Button>
                  </div>
                </div>

                <Separator />

                {/* Invite Codes — Admin/Owner Only */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold text-foreground">{t('community.settings.inviteCodes')}</h3>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={handleCreateInviteCode}
                      disabled={creatingInvite}
                    >
                      <Plus className="h-3 w-3 mr-1" />
                      {t('community.settings.newCode')}
                    </Button>
                  </div>
                  {inviteCodes.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">
                      {t('community.settings.noInviteCodes')}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {inviteCodes.map((code) => (
                        <div
                          key={code.code}
                          className={cn(
                            'flex items-center justify-between p-3 rounded-lg border border-border',
                            !code.is_active && 'opacity-50'
                          )}
                        >
                          <div>
                            <code className="text-sm font-mono font-semibold text-foreground tracking-wider">
                              {code.code}
                            </code>
                            <div className="text-xs text-muted-foreground mt-0.5">
                              {code.uses_count}{code.max_uses ? `/${code.max_uses}` : ''} {t('community.settings.uses')}
                              {code.expires_at && ` · ${t('community.settings.exp')}: ${new Date(code.expires_at).toLocaleDateString()}`}
                              {!code.is_active && ` · ${t('community.settings.inactive')}`}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0"
                              onClick={() => handleCopyInviteCode(code.code)}
                              disabled={!code.is_active}
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                            {code.is_active && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                                onClick={() => handleRevokeInviteCode(code.code)}
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <Separator />

                {/* Member Management — Admin/Owner Only */}
                <div>
                  <h3 className="text-sm font-semibold text-foreground mb-3">{t('community.settings.memberManagement')}</h3>
                  <div className="space-y-1">
                    {members
                      .filter((m) => m.user_id !== user?.id && m.role !== 'owner')
                      .map((member) => {
                        const roleBadge = getRoleBadge(member.role, t);
                        const RoleIcon = roleBadge.icon;
                        return (
                          <div key={member.id} className="flex items-center justify-between py-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Avatar className="h-7 w-7 shrink-0">
                                <AvatarImage src={member.user_avatar} />
                                <AvatarFallback className="text-xs bg-primary/10 text-primary">
                                  {getInitials(member.user_name)}
                                </AvatarFallback>
                              </Avatar>
                              <span className="text-sm text-foreground truncate">{member.user_name}</span>
                              <Badge variant="outline" className={cn('text-xs shrink-0', roleBadge.className)}>
                                <RoleIcon className="h-2.5 w-2.5 mr-0.5" />
                                {roleBadge.label}
                              </Badge>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {member.role === 'member' && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => handlePromoteMember(member.user_id)}
                                  disabled={actionLoading === member.user_id}
                                >
                                  {actionLoading === member.user_id ? (
                                    <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                                  ) : <Shield className="h-3 w-3 mr-1" />}
                                  {t('community.role.admin')}
                                </Button>
                              )}
                              {member.role === 'admin' && isOwner && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => handleDemoteMember(member.user_id)}
                                  disabled={actionLoading === member.user_id}
                                >
                                  {actionLoading === member.user_id ? (
                                    <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                                  ) : null}
                                  {t('community.settings.demote')}
                                </Button>
                              )}
                              {isOwner && (
                              <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 text-xs text-amber-600 hover:text-amber-700"
                                  onClick={() => {
                                    setTransferTarget({ userId: member.user_id, name: member.user_name || t('community.unknownUser') });
                                    setTransferDialogOpen(true);
                                  }}
                                  disabled={actionLoading === member.user_id}
                                >
                                  <Crown className="h-3 w-3 mr-1" />
                                  {t('community.settings.transfer')}
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs text-destructive hover:text-destructive"
                                onClick={() => handleKickMember(member.user_id)}
                                disabled={actionLoading === member.user_id}
                              >
                                {actionLoading === member.user_id ? (
                                  <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                                ) : null}
                                {t('community.settings.kick')}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>

                <Separator />
              </>
            )}

            {/* Privacy Controls — Visible to all members */}
            <div>
              <h3 className="text-sm font-semibold text-foreground mb-3">
                {t('community.settings.privacyControls')}
              </h3>
              <p className="text-xs text-muted-foreground mb-3">
                {t('community.settings.privacyDesc')}
              </p>
              {!communityCtx.privacySettings ? (
                <button type="button" className="text-sm underline" onClick={() => {
                  if (selectedCommunityId) void communityCtx.fetchPrivacySettings(selectedCommunityId);
                }}>Reload privacy settings</button>
              ) : <div className="space-y-3" inert={privacySaving} aria-busy={privacySaving}>
                <PrivacyToggle
                  label={t('community.settings.caloriesMacros')}
                  icon={Flame}
                  description={t('community.settings.caloriesMacrosDesc')}
                  enabled={communityCtx.privacySettings?.share_calories !== 'nobody'}
                  onToggle={(v) => handleUpdatePrivacy('shareCalories', v)}
                />
                <PrivacyToggle
                  label={t('community.settings.workouts')}
                  icon={Dumbbell}
                  description={t('community.settings.workoutsDesc')}
                  enabled={communityCtx.privacySettings?.share_workouts !== 'nobody'}
                  onToggle={(v) => handleUpdatePrivacy('shareWorkouts', v)}
                />
                <PrivacyToggle
                  label={t('community.settings.weight')}
                  icon={TrendingUp}
                  description={t('community.settings.weightDesc')}
                  enabled={communityCtx.privacySettings?.share_weight !== 'nobody'}
                  onToggle={(v) => handleUpdatePrivacy('shareWeight', v)}
                />
                <PrivacyToggle
                  label={t('community.settings.personalRecords')}
                  icon={Trophy}
                  description={t('community.settings.personalRecordsDesc')}
                  enabled={communityCtx.privacySettings?.share_prs !== 'nobody'}
                  onToggle={(v) => handleUpdatePrivacy('sharePrs', v)}
                />
                <PrivacyToggle
                  label={t('community.settings.streak')}
                  icon={Flame}
                  description={t('community.settings.streakDesc')}
                  enabled={communityCtx.privacySettings?.share_streak !== 'nobody'}
                  onToggle={(v) => handleUpdatePrivacy('shareStreak', v)}
                />
                <PrivacyToggle
                  label={t('community.settings.goals')}
                  icon={Target}
                  description={t('community.settings.goalsDesc')}
                  enabled={communityCtx.privacySettings?.share_goals !== 'nobody'}
                  onToggle={(v) => handleUpdatePrivacy('shareGoals', v)}
                />
                <PrivacyToggle
                  label={t('community.settings.level')}
                  icon={Star}
                  description={t('community.settings.levelDesc')}
                  enabled={communityCtx.privacySettings?.share_level !== 'nobody'}
                  onToggle={(v) => handleUpdatePrivacy('shareLevel', v)}
                />
                <PrivacyToggle
                  label={t('community.settings.bodyMetrics')}
                  icon={Activity}
                  description={t('community.settings.bodyMetricsDesc')}
                  enabled={communityCtx.privacySettings?.share_body_metrics !== 'nobody'}
                  onToggle={(v) => handleUpdatePrivacy('shareBodyMetrics', v)}
                />
              </div>}
            </div>

            <Separator />

            {/* My Photos — Visible to all members */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-foreground">
                  {t('community.settings.myPhotos')}
                </h3>
                <span className="text-xs text-muted-foreground">
                  {communityPhotos.length}/2
                </span>
              </div>
              <p className="text-xs text-muted-foreground mb-3">
                {t('community.settings.myPhotosDesc')}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {communityPhotos.map((photo) => (
                  <div key={photo.id} className="relative aspect-square rounded-lg overflow-hidden bg-muted group">
                    {photo.imageUrl ? (
                      <img
                        src={photo.mimeType === 'image/gif' && photo.createdAt ? `${photo.imageUrl}?t=${new Date(photo.createdAt).getTime()}` : photo.imageUrl}
                        alt={t('community.alt.communityPhoto')}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center">
                        <ImageOff className="h-5 w-5 text-muted-foreground" />
                      </div>
                    )}
                    <div
                      className="absolute top-1.5 right-1.5 h-6 w-6 rounded-full bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      onClick={() => handleDeletePhoto(photo.id)}
                    >
                      {photoDeleting === photo.id ? (
                        <Loader2 className="h-3 w-3 text-white animate-spin" />
                      ) : (
                        <X className="h-3 w-3 text-white" />
                      )}
                    </div>
                  </div>
                ))}
                {communityPhotos.length < 2 && (
                  <div
                    className={cn(
                      'relative aspect-square rounded-lg border-2 border-dashed flex flex-col items-center justify-center cursor-pointer transition-colors',
                      photoUploading
                        ? 'border-primary/50 bg-primary/5 opacity-60'
                        : 'border-border hover:border-primary/40 hover:bg-muted/50'
                    )}
                    onClick={() => !photoUploading && photoInputRef.current?.click()}
                  >
                    {photoUploading ? (
                      <Loader2 className="h-5 w-5 text-primary animate-spin" />
                    ) : (
                      <>
                        <Plus className="h-5 w-5 text-muted-foreground" />
                        <span className="text-[10px] text-muted-foreground mt-1">{t('community.settings.addPhoto')}</span>
                      </>
                    )}
                  </div>
                )}
              </div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={handlePhotoSelect}
              />
            </div>

            <Separator />

            {/* Danger Zone — Visible to all members */}
            <div>
              <h3 className="text-sm font-semibold text-destructive mb-3">{t('community.settings.dangerZone')}</h3>
              <div className="space-y-2">
                {!isOwner && (
                <Button
                  variant="outline"
                  className="w-full h-10 text-destructive border-destructive/30 hover:bg-destructive/10"
                  onClick={() => setLeaveDialogOpen(true)}
                >
                  {t('community.leave')}
                </Button>
                )}
                {isOwner && (
                  <Button
                    variant="outline"
                    className="w-full h-10 text-destructive border-destructive/30 hover:bg-destructive/10"
                    onClick={() => setDeleteDialogOpen(true)}
                  >
                    {t('community.deleteButton')}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </ScrollArea>
      </div>
    );
  };

  // ─── Render: Community Detail View ───────────────────────────────────────

  // Inline style for the community detail container: when the keyboard is
  // visible on the chat tab, use position:fixed to fill exactly the visible
  // viewport above the keyboard. This prevents the "gap" between messages
  // and the input field.
  const communityDetailStyle = useMemo(() => {
    if (!isKeyboardVisible || activeTab !== 'chat' || !vvHeight) return undefined;
    return {
      position: 'fixed' as const,
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      height: `${vvHeight}px`,
      zIndex: 50,
    };
  }, [isKeyboardVisible, activeTab, vvHeight]);

  const renderCommunityDetail = () => {
    return (
      <div className="flex flex-col h-full" style={communityDetailStyle}>
        {/* Header */}
        {currentCommunity?.avatar_url ? (
          <div className="shrink-0 z-10 relative h-32 sm:h-40 overflow-hidden">
            <img
              src={currentCommunity.avatar_url}
              alt=""
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-background/20" />
            <div className="absolute bottom-0 left-0 right-0 p-4 flex items-center gap-3">
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0 bg-background/60 backdrop-blur-sm hover:bg-background/80"
                onClick={handleBackToCommunities}
              >
                <ChevronLeft className="h-5 w-5" />
              </Button>
              <div className="flex-1 min-w-0">
                <h1 className="text-lg font-semibold text-foreground truncate drop-shadow-sm">
                  {currentCommunity?.name || t('community.fallbackName')}
                </h1>
                <p className="text-xs text-foreground/80">
                  {t('community.membersCount', { n: members.length })}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="shrink-0 z-10 bg-background/80 backdrop-blur-lg border-b border-border">
            <div className="flex items-center gap-3 p-4">
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0"
                onClick={handleBackToCommunities}
              >
                <ChevronLeft className="h-5 w-5" />
              </Button>
              <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <Users className="h-4 w-4 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <h1 className="text-lg font-semibold text-foreground truncate">
                  {currentCommunity?.name || t('community.fallbackName')}
                </h1>
                <p className="text-xs text-muted-foreground">
                  {t('community.membersCount', { n: members.length })}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Tab Bar */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="border-b border-border px-4">
            <TabsList className="w-full h-10 bg-transparent p-0 gap-0">
              <TabsTrigger
                value="chat"
                className="flex-1 h-10 data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none data-[state=active]:bg-transparent"
              >
                <MessageCircle className="h-4 w-4 mr-1.5" />
                <span className="hidden sm:inline">{t('community.chat')}</span>
              </TabsTrigger>
              <TabsTrigger
                value="members"
                className="flex-1 h-10 data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none data-[state=active]:bg-transparent"
              >
                <Users className="h-4 w-4 mr-1.5" />
                <span className="hidden sm:inline">{t('community.members')}</span>
              </TabsTrigger>
              <TabsTrigger
                value="leaderboard"
                className="flex-1 h-10 data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none data-[state=active]:bg-transparent"
              >
                <Trophy className="h-4 w-4 mr-1.5" />
                <span className="hidden sm:inline">{t('community.board')}</span>
              </TabsTrigger>
              <TabsTrigger
                value="settings"
                className="flex-1 h-10 data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none data-[state=active]:bg-transparent"
              >
                <Settings className="h-4 w-4 mr-1.5" />
                <span className="hidden sm:inline">{t('community.settings')}</span>
              </TabsTrigger>
            </TabsList>
          </div>

          {/* Tab Content */}
          <TabsContent value="chat" className="flex-1 min-h-0 overflow-hidden m-0 data-[state=inactive]:hidden">
            {activeTab === 'chat' && (
              <div className="h-full">
                {renderChatTab()}
              </div>
            )}
          </TabsContent>

          <TabsContent value="members" className="flex-1 min-h-0 overflow-hidden m-0 data-[state=inactive]:hidden">
            {activeTab === 'members' && (
              <div className="h-full">
                {renderMembersTab()}
              </div>
            )}
          </TabsContent>

          <TabsContent value="leaderboard" className="flex-1 min-h-0 overflow-y-auto m-0 data-[state=inactive]:hidden">
            {activeTab === 'leaderboard' && (
              <div className="h-full min-h-0">
                {renderLeaderboardTab()}
              </div>
            )}
          </TabsContent>

          <TabsContent value="settings" className="flex-1 min-h-0 overflow-hidden m-0 data-[state=inactive]:hidden">
            {activeTab === 'settings' && (
              <div className="h-full">
                {renderSettingsTab()}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    );
  };

  // ─── Render: Create Community Dialog ─────────────────────────────────────

  const renderCreateDialog = () => {
    return (
      <Dialog open={createDialogOpen} onOpenChange={(open) => {
        setCreateDialogOpen(open);
        if (!open) { setNameAvailable(null); setNameChecking(false); }
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('community.create_title') || 'Create Community'}</DialogTitle>
            <DialogDescription>
              {t('community.create_desc') || 'Start a new fitness community and invite others to join'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {createError && (
              <div className="text-sm text-destructive bg-destructive/10 px-3 py-2 rounded-md">
                {createError}
              </div>
            )}

            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">
                {t('community.name')} <span className="text-destructive">*</span>
              </label>
              <div className="relative">
                <Input
                  value={newName}
                  onChange={(e) => { setNewName(e.target.value); setCreateError(''); }}
                  placeholder={t('community.create.namePlaceholder')}
                  maxLength={50}
                  className="h-10 pr-9"
                />
                {nameChecking && (
                  <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground animate-spin" />
                )}
                {!nameChecking && nameAvailable === true && (
                  <Check className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-500" />
                )}
                {!nameChecking && nameAvailable === false && (
                  <X className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-destructive" />
                )}
              </div>
              <div className="flex items-center justify-between mt-1">
                <span className="text-xs text-muted-foreground">{newName.length}/50</span>
                {!nameChecking && nameAvailable === false && (
                  <span className="text-xs text-destructive">{t('community.create.nameTaken')}</span>
                )}
                {!nameChecking && nameAvailable === true && (
                  <span className="text-xs text-emerald-500">{t('community.create.nameAvailable')}</span>
                )}
              </div>
            </div>

            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">
                {t('community.description')}
              </label>
              <textarea
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder={t('community.create.descriptionPlaceholder')}
                maxLength={500}
                rows={3}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 resize-none"
              />
              <span className="text-xs text-muted-foreground">{newDescription.length}/500</span>
            </div>

            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">
                {t('community.create.avatarLabel')}
              </label>
              <div className="flex items-center gap-3">
                <div
                  className="relative h-16 w-16 rounded-xl bg-muted flex items-center justify-center cursor-pointer overflow-hidden group"
                  onClick={() => createAvatarInputRef.current?.click()}
                >
                  {newAvatarPreview ? (
                    <img src={newAvatarPreview} alt={t('community.alt.avatarPreview')} className="h-full w-full object-cover" />
                  ) : (
                    <Camera className="h-6 w-6 text-muted-foreground group-hover:text-foreground transition-colors" />
                  )}
                  <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center rounded-xl">
                    <Camera className="h-5 w-5 text-white" />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">{t('community.settings.avatarFormats')}.</p>
                <input
                  ref={createAvatarInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => handleAvatarSelect(e, 'create')}
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
              {t('community.cancel')}
            </Button>
            <Button
              onClick={handleCreateCommunity}
              disabled={newName.trim().length < 3 || nameAvailable === false || isCreating}
            >
              {isCreating ? (
                <>
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                  {t('community.create.creating')}
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4 mr-1.5" />
                  {t('community.createButton')}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  };

  // ─── Render: Join Community Dialog ───────────────────────────────────────

  const renderJoinDialog = () => {
    return (
      <Dialog open={joinDialogOpen} onOpenChange={setJoinDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('community.join_title') || 'Join Community'}</DialogTitle>
            <DialogDescription>
              {t('community.join_desc') || 'Enter an invite code to join an existing community'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {joinError && (
              <div className="text-sm text-destructive bg-destructive/10 px-3 py-2 rounded-md">
                {joinError}
              </div>
            )}

            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">
                {t('community.inviteCode')}
              </label>
              <Input
                value={inviteCode}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
                  setInviteCode(val);
                  setJoinError('');
                }}
                placeholder={t('community.placeholder.inviteCode')}
                maxLength={8}
                className="h-12 text-center text-lg font-mono tracking-widest uppercase"
              />
              <p className="text-xs text-muted-foreground mt-1.5">
                {t('community.join.codeHint')}
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setJoinDialogOpen(false)}>
              {t('community.cancel')}
            </Button>
            <Button
              onClick={handleJoinCommunity}
              disabled={joining || inviteCode.trim().length !== 8}
            >
              <Users className="h-4 w-4 mr-1.5" />
              {t('community.join')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  };

  // ─── Render: Member Stats Dialog ─────────────────────────────────────────

  const renderMemberStatsDialog = () => {
    if (!selectedMember) return null;
    const s = memberDetailStats;
    const hasCaloriesData = s?.calories_today != null || s?.protein_today != null || s?.carbs_today != null || s?.fat_today != null;
    const hasWorkoutData = s?.workouts_completed_today != null || (s as any)?.today_workouts?.length > 0;
    const hasBodyData = s?.current_weight != null || (s as any)?.user_profile != null;
    const hasStrengthData = (s as any)?.recent_prs?.length > 0 || (s as any)?.recent_progress_logs?.length > 0 || (s as any)?.strength_stats != null;
    const hasNoData = !hasCaloriesData && !hasWorkoutData && !hasBodyData && !hasStrengthData && !s?.top_pr_highlight && !((s?.current_streak ?? 0) > 0) && !(s?.weekly_consistency_score != null);

    return (
      <Dialog open={memberStatsDialogOpen} onOpenChange={setMemberStatsDialogOpen}>
        <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="relative">
                <Avatar className="h-12 w-12">
                  <AvatarImage src={selectedMember.user_avatar} />
                  <AvatarFallback className="bg-primary/10 text-primary">{getInitials(selectedMember.user_name)}</AvatarFallback>
                </Avatar>
                {((selectedMember as any).is_online) && <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-background" />}
              </div>
              <div className="flex-1 min-w-0">
                <DialogTitle className="truncate">{selectedMember.user_name}</DialogTitle>
                <DialogDescription>
                  {getRoleBadge(selectedMember.role, t).label} · {t('community.memberStats.joined')} {formatTimeAgo(selectedMember.joined_at, t)}
                </DialogDescription>
              </div>
              {((selectedMember as any).composite_score ?? 0) > 0 && (
                <div className="text-center shrink-0">
                  <div className={cn('text-2xl font-bold', (getRankStyle((selectedMember as any).rank_position) || { color: 'text-muted-foreground' }).color)}>
                    #{(selectedMember as any).rank_position}
                  </div>
                  <div className="text-[10px] text-muted-foreground">{t('community.memberStats.rank')}</div>
                </div>
              )}
            </div>
          </DialogHeader>

          {memberDetailLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : s?.message ? (
            <div className="text-center py-8">
              <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mx-auto mb-3">
                <Lock className="h-6 w-6 text-muted-foreground" />
              </div>
              <p className="text-sm text-muted-foreground">{s.message}</p>
            </div>
          ) : hasNoData && !s ? (
            <div className="text-center py-8">
              <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mx-auto mb-3">
                <Shield className="h-6 w-6 text-muted-foreground" />
              </div>
              <p className="text-sm text-muted-foreground">{t('community.memberStats.noStats')}</p>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              {/* ═══ Today's Calories & Macros ═══ */}
              {hasCaloriesData && (
                <div>
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{t('community.memberStats.todayNutrition')}</h4>
                  {s.calories_today != null && (
                    <div className="text-center p-2.5 rounded-lg bg-orange-50 dark:bg-orange-950/30 mb-2">
                      <Flame className="h-5 w-5 text-orange-500 mx-auto mb-1" />
                      <div className="text-lg font-bold text-foreground">{Math.round(s.calories_today)}</div>
                      <div className="text-[10px] text-muted-foreground">{t('community.memberStats.caloriesConsumed')}</div>
                    </div>
                  )}
                  {(s.protein_today != null || s.carbs_today != null || s.fat_today != null) && (
                    <div className="grid grid-cols-3 gap-2">
                      {s.protein_today != null && (
                        <div className="text-center p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30">
                          <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">{Math.round(s.protein_today)}g</div>
                          <div className="text-[10px] text-muted-foreground">{t('community.memberStats.protein')}</div>
                        </div>
                      )}
                      {s.carbs_today != null && (
                        <div className="text-center p-2 rounded-lg bg-amber-50 dark:bg-amber-950/30">
                          <div className="text-sm font-bold text-amber-600 dark:text-amber-400">{Math.round(s.carbs_today)}g</div>
                          <div className="text-[10px] text-muted-foreground">{t('community.memberStats.carbs')}</div>
                        </div>
                      )}
                      {s.fat_today != null && (
                        <div className="text-center p-2 rounded-lg bg-rose-50 dark:bg-rose-950/30">
                          <div className="text-sm font-bold text-rose-600 dark:text-rose-400">{Math.round(s.fat_today)}g</div>
                          <div className="text-[10px] text-muted-foreground">{t('community.memberStats.fat')}</div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* ═══ Today's Workouts ═══ */}
              {hasWorkoutData && (
                <div>
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{t('community.memberStats.todayWorkouts')}</h4>
                  {s.workouts_completed_today != null && s.workouts_completed_today > 0 && (s as any).today_workouts?.length > 0 ? (
                    <div className="space-y-1.5">
                      {(s as any).today_workouts.map((w: any, i: number) => (
                        <div key={i} className="flex items-center gap-2.5 p-2 rounded-lg bg-muted/50">
                          <div className="h-8 w-8 rounded-lg bg-blue-100 dark:bg-blue-950/40 flex items-center justify-center shrink-0">
                            <Dumbbell className="h-4 w-4 text-blue-500" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium text-foreground truncate">{w.name}</div>
                            <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                              {w.duration_minutes != null && (
                                <span className="flex items-center gap-0.5"><Timer className="h-2.5 w-2.5" />{w.duration_minutes} min</span>
                              )}
                              {w.calories_burned != null && (
                                <span className="flex items-center gap-0.5"><Flame className="h-2.5 w-2.5" />{Math.round(w.calories_burned)} kcal</span>
                              )}
                              {w.total_volume != null && (
                                <span className="flex items-center gap-0.5"><Activity className="h-2.5 w-2.5" />{Math.round(w.total_volume)} kg</span>
                              )}
                            </div>
                          </div>
                          {w.activity_type && (
                            <Badge variant="outline" className="text-[11px] px-1.5 py-0 shrink-0 capitalize">{w.activity_type}</Badge>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : s.workouts_completed_today === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-2">{t('community.memberStats.noWorkoutsToday')}</p>
                  ) : s.workouts_completed_today != null ? (
                    <div className="flex items-center gap-2 p-2 rounded-lg bg-blue-50 dark:bg-blue-950/30">
                      <Dumbbell className="h-4 w-4 text-blue-500 shrink-0" />
                      <div>
                        <div className="text-sm font-semibold">{s.workouts_completed_today}</div>
                        <div className="text-[10px] text-muted-foreground">{t('community.memberStats.workoutsCompleted')}</div>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}

              {/* ═══ Body & Weight ═══ */}
              <div>
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{t('community.memberStats.bodyWeight')}</h4>
                <div className="grid grid-cols-2 gap-2">
                    <div className={cn('flex items-center gap-2 p-2 rounded-lg', s.current_weight != null ? 'bg-muted/50' : 'bg-muted/30 opacity-60')}>
                      <TrendingUp className="h-4 w-4 text-blue-500 shrink-0" />
                      <div>
                        <div className="text-sm font-semibold">{s.current_weight != null ? `${s.current_weight.toFixed(1)} kg` : t('community.memberStats.notSet')}</div>
                        <div className="text-[10px] text-muted-foreground">{t('community.memberStats.currentWeight')}</div>
                      </div>
                    </div>
                    <div className={cn('flex items-center gap-2 p-2 rounded-lg', (s as any)?.user_profile?.target_weight_kg != null ? 'bg-muted/50' : 'bg-muted/30 opacity-60')}>
                      <Crosshair className="h-4 w-4 text-emerald-500 shrink-0" />
                      <div>
                        <div className="text-sm font-semibold">{(s as any)?.user_profile?.target_weight_kg != null ? `${(s as any).user_profile.target_weight_kg} kg` : t('community.memberStats.notSet')}</div>
                        <div className="text-[10px] text-muted-foreground">{t('community.memberStats.targetWeight')}</div>
                      </div>
                    </div>
                    {(s as any)?.user_profile?.height_cm != null && (
                      <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/50">
                        <Ruler className="h-4 w-4 text-violet-500 shrink-0" />
                        <div>
                          <div className="text-sm font-semibold">{(s as any).user_profile.height_cm} cm</div>
                          <div className="text-[10px] text-muted-foreground">{t('community.memberStats.height')}</div>
                        </div>
                      </div>
                    )}
                    {(s as any)?.user_profile?.primary_goal && (
                      <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/50">
                        <Target className="h-4 w-4 text-amber-500 shrink-0" />
                        <div>
                          <div className="text-sm font-semibold capitalize">{(s as any).user_profile.primary_goal.replace(/_/g, ' ')}</div>
                          <div className="text-[10px] text-muted-foreground">{t('community.memberStats.fitnessGoal')}</div>
                        </div>
                      </div>
                    )}
                    {(s as any)?.user_profile?.activity_level && (
                      <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/50">
                        <Zap className="h-4 w-4 text-orange-500 shrink-0" />
                        <div>
                          <div className="text-sm font-semibold capitalize">{(s as any).user_profile.activity_level.replace(/_/g, ' ')}</div>
                          <div className="text-[10px] text-muted-foreground">{t('community.memberStats.activityLevel')}</div>
                        </div>
                      </div>
                    )}
                    {(s as any)?.user_profile?.fitness_level && (
                      <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/50">
                        <Activity className="h-4 w-4 text-cyan-500 shrink-0" />
                        <div>
                          <div className="text-sm font-semibold capitalize">{(s as any).user_profile.fitness_level.replace(/_/g, ' ')}</div>
                          <div className="text-[10px] text-muted-foreground">{t('community.memberStats.fitnessLevel')}</div>
                        </div>
                      </div>
                    )}
                  </div>
              </div>

              {/* ═══ Consistency & Streak ═══ */}
              {(s.weekly_consistency_score != null || (s.current_streak ?? 0) > 0) && (
                <div>
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{t('community.memberStats.consistency')}</h4>
                  <div className="grid grid-cols-2 gap-2">
                    {s.weekly_consistency_score != null && (
                      <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/50">
                        <Zap className="h-4 w-4 text-amber-500 shrink-0" />
                        <div>
                          <div className="text-sm font-semibold">{Math.round(s.weekly_consistency_score)}%</div>
                          <div className="text-[10px] text-muted-foreground">{t('community.memberStats.weeklyConsistency')}</div>
                        </div>
                      </div>
                    )}
                    {s.current_streak != null && s.current_streak > 0 && (
                      <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/50">
                        <Flame className="h-4 w-4 text-orange-500 shrink-0" />
                        <div>
                          <div className="text-sm font-semibold">{s.current_streak} {t('community.units.days')}</div>
                          <div className="text-[10px] text-muted-foreground">{t('community.memberStats.streak')}</div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ═══ Strength Progress ═══ */}
              {hasStrengthData && (
                <div>
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{t('community.memberStats.strengthProgress')}</h4>

                  {/* Quick Stats */}
                  {(s as any)?.strength_stats && (
                    <div className="grid grid-cols-3 gap-2 mb-3">
                      {(s as any).strength_stats.total_volume != null && (
                        <div className="text-center p-2 rounded-lg bg-blue-50 dark:bg-blue-950/30">
                          <div className="text-sm font-bold text-blue-600 dark:text-blue-400">{(s as any).strength_stats.total_volume >= 1000 ? `${((s as any).strength_stats.total_volume / 1000).toFixed(1)}k` : (s as any).strength_stats.total_volume}</div>
                          <div className="text-[10px] text-muted-foreground">{t('community.memberStats.volumeKg')}</div>
                        </div>
                      )}
                      {(s as any).strength_stats.total_sets != null && (
                        <div className="text-center p-2 rounded-lg bg-violet-50 dark:bg-violet-950/30">
                          <div className="text-sm font-bold text-violet-600 dark:text-violet-400">{(s as any).strength_stats.total_sets}</div>
                          <div className="text-[10px] text-muted-foreground">{t('community.memberStats.sets')}</div>
                        </div>
                      )}
                      {(s as any).strength_stats.unique_exercises != null && (
                        <div className="text-center p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30">
                          <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">{(s as any).strength_stats.unique_exercises}</div>
                          <div className="text-[10px] text-muted-foreground">{t('community.memberStats.exercises')}</div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Recent PRs */}
                  {(s as any)?.recent_prs && (s as any).recent_prs.length > 0 && (
                    <div className="mb-3">
                      <div className="flex items-center gap-1.5 mb-1.5">
                        <Trophy className="h-3.5 w-3.5 text-amber-500" />
                        <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">{t('community.memberStats.personalRecords')}</span>
                        <Badge variant="outline" className="text-[11px] px-1.5 py-0 ml-auto">{(s as any).recent_prs.length}</Badge>
                      </div>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {(s as any).recent_prs.map((pr: any, i: number) => (
                          <div key={i} className="flex items-center gap-2.5 p-2 rounded-lg bg-amber-50/70 dark:bg-amber-950/20">
                            <div className="h-8 w-8 rounded-lg bg-amber-100 dark:bg-amber-950/40 flex items-center justify-center shrink-0">
                              <Trophy className="h-4 w-4 text-amber-500" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-medium text-foreground truncate">{pr.exercise_name}</div>
                              <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                                <span className="font-semibold text-foreground">{pr.weight_kg}kg</span>
                                <span>× {pr.reps} {t('community.units.reps')}</span>
                                {pr.sets > 1 && <span>{pr.sets} {t('community.units.sets')}</span>}
                                {pr.estimated_1rm && <span className="text-amber-600 dark:text-amber-400">e1RM {Math.round(pr.estimated_1rm)}kg</span>}
                              </div>
                            </div>
                            {pr.pr_type && (
                              <Badge variant="outline" className="text-[11px] px-1.5 py-0 shrink-0 capitalize text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800">{pr.pr_type.replace(/_/g, ' ')}</Badge>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Recent Exercise Logs */}
                  {(s as any)?.recent_progress_logs && (s as any).recent_progress_logs.length > 0 && (
                    <div>
                      <div className="flex items-center gap-1.5 mb-1.5">
                        <Dumbbell className="h-3.5 w-3.5 text-blue-500" />
                        <span className="text-xs font-semibold text-muted-foreground">{t('community.memberStats.recentExercises')}</span>
                        <span className="text-[10px] text-muted-foreground ml-auto">{t('community.memberStats.last7Days')}</span>
                      </div>
                      <div className="space-y-1 max-h-48 overflow-y-auto">
                        {Object.entries(
                          (s as any).recent_progress_logs.reduce((acc: Record<string, any[]>, log: any) => {
                            const name = log.exercise_name;
                            if (!acc[name]) acc[name] = [];
                            acc[name].push(log);
                            return acc;
                          }, {})
                        ).slice(0, 8).map(([exerciseName, logs]: [string, any]) => {
                          const bestLog = logs.reduce((best: any, l: any) => (l.weight_kg > best.weight_kg ? l : best), logs[0]);
                          const totalSets = logs.reduce((sum: number, l: any) => sum + (l.sets ?? 0), 0);
                          const totalVolume = logs.reduce((sum: number, l: any) => sum + ((l.weight_kg ?? 0) * (l.reps ?? 0) * (l.sets ?? 0)), 0);
                          const muscleGroup = bestLog.muscle_group;
                          return (
                            <div key={exerciseName} className="flex items-center gap-2.5 p-2 rounded-lg bg-muted/50">
                              <div className="h-8 w-8 rounded-lg bg-blue-100 dark:bg-blue-950/40 flex items-center justify-center shrink-0">
                                <Dumbbell className="h-4 w-4 text-blue-500" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-sm font-medium text-foreground truncate">{exerciseName}</span>
                                  {bestLog.is_pr && <Trophy className="h-3 w-3 text-amber-500 shrink-0" />}
                                </div>
                                <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                                  {muscleGroup && <span className="capitalize">{muscleGroup}</span>}
                                  <span>{t('community.units.best')} {bestLog.weight_kg}kg × {bestLog.reps}</span>
                                  <span>{totalSets} {t('community.units.sets')}</span>
                                  <span>{totalVolume >= 1000 ? `${(totalVolume / 1000).toFixed(1)}k` : totalVolume} vol</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ═══ Photos ═══ */}
              <div>
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{t('community.memberStats.photos')}</h4>
                {s?.progress_photos?.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2">
                    {s.progress_photos.map((photo: any, idx: number) => (
                      <div key={photo.id} className="relative aspect-square rounded-lg overflow-hidden bg-muted cursor-pointer" onClick={() => setLightboxIndex(idx)}>
                        <img
                          src={(photo.mimeType || photo.mime_type) === 'image/gif' ? `${photo.imageUrl || photo.image_url}?t=${new Date(photo.createdAt || photo.created_at).getTime()}` : (photo.imageUrl || photo.image_url)}
                          alt={t('community.alt.photo')}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-6 text-center">
                    <div className="h-12 w-12 rounded-full bg-muted/60 flex items-center justify-center mb-2">
                      <Camera className="h-5 w-5 text-muted-foreground/50" />
                    </div>
                    <p className="text-xs text-muted-foreground">{t('community.memberStats.noPhotos')}</p>
                    <p className="text-[10px] text-muted-foreground/60 mt-0.5">{t('community.memberStats.noPhotosDesc')}</p>
                  </div>
                )}
              </div>

            </div>
          )}
        </DialogContent>
      </Dialog>
    );
  };

  // ─── Render: Leave Community Dialog ──────────────────────────────────────

  const renderLeaveDialog = () => {
    return (
      <Dialog open={leaveDialogOpen} onOpenChange={setLeaveDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('community.leave')}</DialogTitle>
            <DialogDescription>
              {t('community.leaveConfirmDesc', { name: currentCommunity?.name ?? '' })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setLeaveDialogOpen(false)}>
              {t('community.cancel')}
            </Button>
            <Button variant="destructive" onClick={handleLeaveCommunity}>
              {t('community.leaveButton')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  };

  // ─── Render: Delete Community Dialog ─────────────────────────────────────

  const renderDeleteDialog = () => {
    return (
      <DeleteCommunityDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        communityName={currentCommunity?.name || ''}
        onConfirm={handleDeleteCommunity}
      />
    );
  };

  // ─── Main Render ─────────────────────────────────────────────────────────

  return (
    <div className="h-full bg-background">
      <AnimatePresence mode="wait">
        {!selectedCommunityId ? (
          <motion.div
            key="communities-list"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.2 }}
            className="h-full"
          >
            {renderMyCommunities()}
          </motion.div>
        ) : (
          <motion.div
            key="community-detail"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.2 }}
            className="h-full"
          >
            {renderCommunityDetail()}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dialogs */}
      {renderCreateDialog()}
      {renderJoinDialog()}
      {renderMemberStatsDialog()}
      {renderLeaveDialog()}
      {renderDeleteDialog()}
      <TransferOwnershipDialog
        open={transferDialogOpen}
        onOpenChange={setTransferDialogOpen}
        communityName={currentCommunity?.name || ''}
        targetName={transferTarget?.name || ''}
        onConfirm={handleTransferOwnership}
        loading={actionLoading === 'transfer'}
      />

      {/* Photo Lightbox — portal to body to stack above Radix Dialog */}
      {lightboxIndex !== null && memberDetailStats?.progress_photos?.length > 0 && typeof window !== 'undefined' && createPortal(
        <AnimatePresence>
          {(() => {
            const photos = memberDetailStats.progress_photos;
            const photo = photos[lightboxIndex];
            if (!photo) return null;
            const src = (photo.mimeType || photo.mime_type) === 'image/gif'
              ? `${photo.imageUrl || photo.image_url}?t=${new Date(photo.createdAt || photo.created_at).getTime()}`
              : (photo.imageUrl || photo.image_url);

            const handleTouchStart = (e: React.TouchEvent) => {
              (e.currentTarget as any)._touchStartX = e.touches[0].clientX;
            };
            const handleTouchEnd = (e: React.TouchEvent) => {
              const startX = (e.currentTarget as any)._touchStartX;
              if (startX == null) return;
              const diff = e.changedTouches[0].clientX - startX;
              if (Math.abs(diff) > 60) {
                if (diff < 0 && lightboxIndex < photos.length - 1) setLightboxIndex(lightboxIndex + 1);
                else if (diff > 0 && lightboxIndex > 0) setLightboxIndex(lightboxIndex - 1);
              }
            };

            return (
              <motion.div
                key="community-lightbox"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-0 z-[9999] bg-black/90 flex items-center justify-center"
                onClick={() => setLightboxIndex(null)}
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
              >
                <button
                  onClick={() => setLightboxIndex(null)}
                  className="absolute top-4 right-4 z-10 w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white"
                  aria-label={t('community.lightbox.close')}
                >
                  <X className="w-5 h-5" />
                </button>

                {/* Photo counter */}
                {photos.length > 1 && (
                  <div className="absolute top-4 left-4 z-10 px-3 py-1 rounded-full bg-white/10 text-white text-xs font-medium">
                    {lightboxIndex + 1} / {photos.length}
                  </div>
                )}

                {/* Previous button */}
                {photos.length > 1 && lightboxIndex > 0 && (
                  <button
                    onClick={(e) => { e.stopPropagation(); setLightboxIndex(lightboxIndex - 1); }}
                    className="absolute left-3 z-10 w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white hover:bg-white/20 transition-colors"
                    aria-label={t('community.lightbox.previous')}
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}

                {/* Next button */}
                {photos.length > 1 && lightboxIndex < photos.length - 1 && (
                  <button
                    onClick={(e) => { e.stopPropagation(); setLightboxIndex(lightboxIndex + 1); }}
                    className="absolute right-3 z-10 w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white hover:bg-white/20 transition-colors"
                    aria-label={t('community.lightbox.next')}
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                )}

                <motion.img
                  key={lightboxIndex}
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.9, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  src={src}
                  alt={`${t('community.alt.photo')} ${lightboxIndex + 1}`}
                  className="max-w-[90vw] max-h-[85vh] object-contain rounded-lg"
                  onClick={(e) => e.stopPropagation()}
                />
              </motion.div>
            );
          })()}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}

// ─── Sub-Components ──────────────────────────────────────────────────────────

function StatCard({
  icon: Icon,
  label,
  value,
  color,
  bgColor,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  color: string;
  bgColor: string;
}) {
  return (
    <div className={cn('rounded-lg p-3', bgColor)}>
      <div className="flex items-center gap-2 mb-1">
        <Icon className={cn('h-4 w-4', color)} />
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      <p className="text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}

function PrivacyToggle({
  label,
  icon: Icon,
  description,
  enabled,
  onToggle,
}: {
  label: string;
  icon: React.ElementType;
  description: string;
  enabled: boolean;
  onToggle: (value: boolean) => void;
}) {
  return (
    <button type="button" role="switch" aria-checked={enabled} aria-label={label}
      className="w-full text-start flex items-center justify-between gap-3 py-2 cursor-pointer active:opacity-80"
      onClick={() => onToggle(!enabled)}
    >
      <div className="flex items-center gap-3">
        <div className={cn(
          'h-9 w-9 rounded-lg flex items-center justify-center',
          enabled ? 'bg-primary/10' : 'bg-muted'
        )}>
          <Icon className={cn('h-4 w-4', enabled ? 'text-primary' : 'text-muted-foreground')} />
        </div>
        <div>
          <p className="text-sm font-medium text-foreground">{label}</p>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
      </div>
      <div
        className={cn(
          'h-6 w-11 rounded-full transition-colors duration-200 relative shrink-0',
          enabled ? 'bg-primary' : 'bg-muted'
        )}
      >
        <motion.div
          className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm"
          animate={{ left: enabled ? '22px' : '2px' }}
          transition={{ duration: 0.2 }}
        />
      </div>
    </button>
  );
}

function DeleteCommunityDialog({
  open,
  onOpenChange,
  communityName,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  communityName: string;
  onConfirm: () => void;
}) {
  const { t } = useLocale();
  const [confirmText, setConfirmText] = useState('');
  const canDelete = confirmText === communityName && communityName.length > 0;

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) setConfirmText(''); onOpenChange(isOpen); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-destructive">{t('community.deleteButton')}</DialogTitle>
          <DialogDescription>
            {t('community.deleteWarning')}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <p className="text-sm text-muted-foreground">
            {t('community.deleteConfirmPrompt', { name: communityName })}
          </p>
          <Input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={t('community.deleteConfirmPlaceholder')}
            className="h-10"
          />
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('community.cancel')}
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={!canDelete}>
            {t('community.deleteButton')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CornerReplyIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <polyline points="9 17 4 12 9 7" />
      <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
    </svg>
  );
}

function TransferOwnershipDialog({
  open,
  onOpenChange,
  communityName,
  targetName,
  onConfirm,
  loading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  communityName: string;
  targetName: string;
  onConfirm: () => void;
  loading: boolean;
}) {
  const { t } = useLocale();
  const [confirmText, setConfirmText] = useState('');
  const isValid = confirmText === communityName;

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) setConfirmText(''); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('community.transferOwnership')}</DialogTitle>
          <DialogDescription>
            {t('community.transferDesc', { name: communityName, target: targetName })}
          </DialogDescription>
        </DialogHeader>
        <div className="py-2">
          <label className="text-xs text-muted-foreground mb-1.5 block">
            {t('community.transferConfirmPrompt', { name: communityName })}
          </label>
          <Input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={communityName}
            className="h-9"
          />
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            {t('community.cancel')}
          </Button>
          <Button
            variant="destructive"
            onClick={onConfirm}
            disabled={!isValid || loading}
          >
            {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
            {t('community.transferButton')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
