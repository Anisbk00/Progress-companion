'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useSupabaseAuth } from '@/lib/supabase/auth-context';
import { resolveAvatarUrl } from '@/lib/supabase/avatar';
import { apiFetch } from '@/lib/mobile-api';
import { contextRegistry, markActionTaken, incrementDataVersion } from './context-registry';
import { toast } from '@/hooks/use-toast';
import { mergeChat } from '@/lib/community/chat';
import { useCommunityRealtime } from '@/hooks/use-community-realtime';
import { syncManager } from '@/lib/unified-data-service/sync-manager';
import type { TableName } from '@/lib/unified-data-service/types';
import { resolveCommunityConflict, isCommunityTable } from '@/lib/unified-data-service/conflict-resolver';
import { isOnline, subscribeToNetworkChanges } from '@/lib/unified-data-service/types';
import type {
  Community,
  CommunityMember,
  CommunityMessage,
  CommunityRemark,
  CommunityRankSnapshot,
  CommunityInviteCode,
  CommunityMemberPrivacy,
  CommunityMemberStats,
  CommunityListResponse,
  CommunityMemberListResponse,
  CommunityMessageListResponse,
  CommunityRankingListResponse,
  CommunityCreateInput,
  CommunityUpdateInput,
  CommunityMessageCreateInput,
  CommunityRemarkCreateInput,
  CommunityPrivacyUpdateInput,
  InviteCreateInput,
} from '@/lib/community/types';

// ═══════════════════════════════════════════════════════════════
// Community with membership info
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// Global Community Ranking
// ═══════════════════════════════════════════════════════════════

export interface GlobalCommunityRanking {
  community_id: string;
  rank: number;
  name: string;
  description?: string;
  avatar_url?: string | null;
  member_count: number;
  composite_score: number;
  rank_tier: string;
  is_member: boolean;
  is_private: boolean;
}

// ═══════════════════════════════════════════════════════════════
// Community with membership info
// ═══════════════════════════════════════════════════════════════

export interface CommunityWithMembership extends Community {
  member_count: number;
  member_role: string;
}

// ═══════════════════════════════════════════════════════════════
// Loading State
// ═══════════════════════════════════════════════════════════════

interface BoardCommunityStats {
  id: string;
  name: string;
  avatar_url: string | null;
  description: string | null;
  member_count: number;
  community_score: number;
  rank_tier: string;
  score_delta: number | null;
  avg_workout_score: number;
  avg_nutrition_score: number;
  avg_progress_score: number;
  avg_engagement_score: number;
}

interface BoardSignal {
  type: 'positive' | 'warning' | 'neutral';
  icon: string;
  message: string;
}

interface CommunityLoadingState {
  communities: boolean;
  members: boolean;
  messages: boolean;
  rankings: boolean;
  board: boolean;
}

// ═══════════════════════════════════════════════════════════════
// Context Type
// ═══════════════════════════════════════════════════════════════

interface CommunityContextType {
  // State
  communities: CommunityWithMembership[];
  activeCommunity: CommunityWithMembership | null;
  members: CommunityMember[];
  messages: CommunityMessage[];
  remarks: CommunityRemark[];
  rankings: CommunityRankSnapshot[];
  inviteCodes: CommunityInviteCode[];
  privacySettings: CommunityMemberPrivacy | null;
  loading: CommunityLoadingState;
  // Board data
  boardStats: BoardCommunityStats | null;
  boardSignals: BoardSignal[];

  // Global rankings
  globalRankings: GlobalCommunityRanking[] | null;
  globalRankingsLoading: boolean;
  globalRankingsPeriod: 'weekly' | 'monthly';
  userCommunityRanks: Array<{ community_id: string; rank: number; name: string }>;

  // Online members from presence
  onlineMembers: Map<string, string>;
  realtimeConnected: boolean;

  // Actions
  fetchCommunities: () => Promise<void>;
  fetchPrivacySettings: (communityId: string) => Promise<void>;
  hasMoreMessages: boolean;
  selectCommunity: (id: string | null) => Promise<void>;
  createCommunity: (data: CommunityCreateInput) => Promise<Community | null>;
  updateCommunity: (id: string, data: CommunityUpdateInput) => Promise<void>;
  deleteCommunity: (id: string) => Promise<void>;
  joinCommunity: (code: string) => Promise<Community | null>;
  leaveCommunity: (id: string) => Promise<void>;
  kickMember: (communityId: string, userId: string) => Promise<void>;
  updateMemberRole: (communityId: string, userId: string, role: 'admin' | 'member') => Promise<void>;
  createInviteCode: (communityId: string, options?: InviteCreateInput) => Promise<CommunityInviteCode | null>;
  revokeInviteCode: (communityId: string, codeId: string) => Promise<void>;
  sendMessage: (communityId: string, content: string, options?: Partial<CommunityMessageCreateInput>) => Promise<void>;
  editMessage: (communityId: string, msgId: string, content: string) => Promise<void>;
  deleteMessage: (communityId: string, msgId: string) => Promise<void>;
  createRemark: (communityId: string, data: CommunityRemarkCreateInput) => Promise<void>;
  deleteRemark: (communityId: string, remarkId: string) => Promise<void>;
  getMemberStats: (communityId: string, userId: string) => Promise<CommunityMemberStats | null>;
  updatePrivacy: (communityId: string, data: CommunityPrivacyUpdateInput) => Promise<void>;
  fetchMoreMessages: () => Promise<void>;
  refreshRankings: (communityId: string) => Promise<void>;
  fetchBoardData: (communityId: string, period?: 'weekly' | 'monthly') => Promise<void>;
  transferOwnership: (communityId: string, targetUserId: string) => Promise<void>;
  fetchGlobalRankings: (period?: 'weekly' | 'monthly') => Promise<void>;

  // Offline sync
  offlineQueueSize: number;
  isSyncing: boolean;
  enqueueCommunitySync: (operation: 'INSERT' | 'UPDATE' | 'DELETE', tableName: TableName, recordId: string, payload: Record<string, unknown>, options?: { priority?: number }) => Promise<void>;
  resolveCommunityConflict: typeof resolveCommunityConflict;
}

// ═══════════════════════════════════════════════════════════════
// Context
// ═══════════════════════════════════════════════════════════════

const CommunityContext = createContext<CommunityContextType | null>(null);

// ═══════════════════════════════════════════════════════════════
// Provider
// ═══════════════════════════════════════════════════════════════

const MESSAGES_PAGE_SIZE = 50;

// ═══════════════════════════════════════════════════════════════
// Profile cache — avoids N+1 fetches for sender names/avatars
// ═══════════════════════════════════════════════════════════════

const profileCache = new Map<string, { name: string | undefined; avatar_url: string | undefined }>();
const pendingProfileFetches = new Set<string>();

async function fetchSenderProfile(senderId: string): Promise<{ name: string | undefined; avatar_url: string | undefined } | undefined> {
  // Return cached if available
  const cached = profileCache.get(senderId);
  if (cached) return cached;

  // Prevent duplicate in-flight fetches for the same sender
  if (pendingProfileFetches.has(senderId)) {
    // Wait up to 2s for the other fetch to resolve
    for (let i = 0; i < 40; i++) {
      await new Promise(r => setTimeout(r, 50));
      const retryCached = profileCache.get(senderId);
      if (retryCached) return retryCached;
    }
    return undefined;
  }

  pendingProfileFetches.add(senderId);
  try {
    const response = await apiFetch(`/api/profiles/${senderId}`);
    if (!response.ok) return undefined;
    const data = await response.json();
    const profile = { name: data.name ?? undefined, avatar_url: resolveAvatarUrl(data.avatar_url) ?? undefined };
    profileCache.set(senderId, profile);
    return profile;
  } catch {
    return undefined;
  } finally {
    pendingProfileFetches.delete(senderId);
  }
}

/**
 * Normalizes a message from any source (API, realtime, optimistic) to have
 * flat sender_name and sender_avatar fields at the top level.
 */
function normalizeMessage(m: any): CommunityMessage {
  const rawAvatar = m.sender_avatar || m.sender?.avatar_url;
  return {
    ...m,
    sender_name: m.sender_name || m.sender?.name || undefined,
    sender_avatar: resolveAvatarUrl(rawAvatar) ?? undefined,
  };
}

export function CommunityProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading: authLoading, user: authUser } = useSupabaseAuth();

  // ─── State ──────────────────────────────────────────────────
  const [communities, setCommunities] = useState<CommunityWithMembership[]>([]);
  const [activeCommunity, setActiveCommunity] = useState<CommunityWithMembership | null>(null);
  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [remarks, setRemarks] = useState<CommunityRemark[]>([]);
  const [rankings, setRankings] = useState<CommunityRankSnapshot[]>([]);
  const [inviteCodes, setInviteCodes] = useState<CommunityInviteCode[]>([]);
  const [privacySettings, setPrivacySettings] = useState<CommunityMemberPrivacy | null>(null);
  const [boardStats, setBoardStats] = useState<BoardCommunityStats | null>(null);
  const [boardSignals, setBoardSignals] = useState<BoardSignal[]>([]);

  // Global rankings state
  const [globalRankings, setGlobalRankings] = useState<GlobalCommunityRanking[] | null>(null);
  const [globalRankingsLoading, setGlobalRankingsLoading] = useState(false);
  const [globalRankingsPeriod, setGlobalRankingsPeriod] = useState<'weekly' | 'monthly'>('weekly');
  const [userCommunityRanks, setUserCommunityRanks] = useState<Array<{ community_id: string; rank: number; name: string }>>([]);
  const [loading, setLoading] = useState<CommunityLoadingState>({
    communities: true,
    members: false,
    messages: false,
    rankings: false,
    board: false,
  });

  // Offline sync state
  const [offlineQueueSize, setOfflineQueueSize] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  // Pagination cursor for messages (oldest message timestamp)
  const messagesCursorRef = useRef<string | null>(null);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const paging = useRef(false);
  const boardPeriod = useRef<'weekly' | 'monthly'>('weekly');
  const requests = useRef(new Map<string, symbol>());
  const selection = useRef(0);

  // Refs
  const userIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (isAuthenticated && authUser?.id) {
      userIdRef.current = authUser.id;
    } else {
      userIdRef.current = null;
    }
  }, [isAuthenticated, authUser?.id]);

  const isMounted = useRef(true);
  useEffect(() => { isMounted.current = true; return () => { isMounted.current = false; }; }, []);

  const activeCommunityRef = useRef<CommunityWithMembership | null>(null);

  // Invalidate a response on account change, re-entry or a newer request for the same data.
  const beginRead = useCallback((key: string, room?: string) => {
    const owner = userIdRef.current;
    const generation = selection.current;
    const token = Symbol();
    if (room && room !== activeCommunityRef.current?.id) return () => false;
    requests.current.set(key, token);
    return () => isMounted.current && !!owner && userIdRef.current === owner &&
      requests.current.get(key) === token && (!room ||
        (generation === selection.current && activeCommunityRef.current?.id === room));
  }, []);

  const boardStatsRef = useRef<BoardCommunityStats | null>(null);
  useEffect(() => { boardStatsRef.current = boardStats; }, [boardStats]);

  // ─── Real-time ──────────────────────────────────────────────
  const handleNewMessage = useCallback((message: CommunityMessage) => {
    if (!isMounted.current) return;
    // Only append if it belongs to the active community
    if (activeCommunityRef.current && message.community_id === activeCommunityRef.current.id) {
      // Normalize: extract sender profile from nested sender object or cache
      const normalized = normalizeMessage(message);

      setMessages(prev => mergeChat(message.community_id, [...prev, normalized]));

      // If still missing sender info (realtime payload has no sender object),
      // fetch the profile and update the message
      if (!normalized.sender_name) {
        fetchSenderProfile(message.sender_id).then(profile => {
          if (profile && isMounted.current) {
            setMessages(prev =>
              prev.map(m =>
                m.id === message.id
                  ? { ...m, sender_name: profile.name, sender_avatar: profile.avatar_url }
                  : m
              )
            );
          }
        });
      }
    }
  }, []);

  const handleMessageUpdate = useCallback((message: CommunityMessage) => {
    if (!isMounted.current) return;
    if (activeCommunityRef.current && message.community_id === activeCommunityRef.current.id) {
      const normalized = normalizeMessage(message);
      setMessages(prev =>
        prev.map(m => m.id === normalized.id ? { ...m, ...normalized } : m)
      );
    }
  }, []);

  // Internal refresh for realtime-triggered updates (doesn't set loading)
  const refreshRankingsInternal = useCallback(async (communityId: string) => {
    if (activeCommunityRef.current?.id !== communityId) return;
    if (requests.current.has('boardPending')) return;
    const current = beginRead('board', communityId);
    try {
      const response = await apiFetch(`/api/communities/${communityId}/board?period=${boardPeriod.current}`);
      if (!response.ok) return;
      const data = await response.json();
      if (current()) {
        if (data.community) setBoardStats({
          ...data.community,
          avatar_url: resolveAvatarUrl(data.community.avatar_url) ?? null,
        });
        if (data.signals) setBoardSignals(data.signals);
        if (data.rankings) setRankings(data.rankings.map((r: any) => ({
          ...r,
          user_avatar: resolveAvatarUrl(r.user_avatar) ?? null,
        })));

      }
    } catch (err) {
    }
  }, []);

  const handleRankUpdate = useCallback(() => {
    if (!isMounted.current) return;
    if (activeCommunityRef.current) {
      // Refresh rankings when a rank_update broadcast is received
      refreshRankingsInternal(activeCommunityRef.current.id);
    }
  }, [refreshRankingsInternal]);

  const {
    onlineMembers,
    isConnected: realtimeConnected,
  } = useCommunityRealtime({
    communityId: activeCommunity?.id ?? null,
    userId: authUser?.id ?? null,
    onNewMessage: handleNewMessage,
    onMessageUpdate: handleMessageUpdate,
    onRankUpdate: handleRankUpdate,
    enabled: isAuthenticated && !!activeCommunity,
  });

  // ─── Stop loading for unauthenticated users ─────────────────
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      setLoading(_prev => ({
        communities: false,
        members: false,
        messages: false,
        rankings: false,
        board: false,
      }));
    }
  }, [authLoading, isAuthenticated]);

  const previousAccount = useRef<string | null>(null);
  useEffect(() => {
    if (authLoading) return;
    const account = isAuthenticated ? authUser?.id : null;
    if (!account || (previousAccount.current && previousAccount.current !== account)) {
      selection.current++;
      activeCommunityRef.current = null;
      requests.current.clear();
      profileCache.clear();
      setCommunities([]);
      setActiveCommunity(null);
      setMembers([]);
      setMessages([]);
      setRemarks([]);
      setRankings([]);
      setInviteCodes([]);
      setPrivacySettings(null);
      setBoardStats(null);
      setBoardSignals([]);
      setGlobalRankings(null);
      setGlobalRankingsLoading(false);
      setGlobalRankingsPeriod('weekly');
      setUserCommunityRanks([]);
      messagesCursorRef.current = null;
      paging.current = false;
      setHasMoreMessages(false);
    }
    previousAccount.current = account ?? null;
  }, [isAuthenticated, authLoading, authUser?.id]);

  // ═══════════════════════════════════════════════════════════════
  // Board auto-refresh: poll every 30s when a community is active
  // ═══════════════════════════════════════════════════════════════
  const boardPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const boardPollStartedRef = useRef(false);

  useEffect(() => {
    // Clean up previous interval on community switch
    if (boardPollRef.current) {
      clearInterval(boardPollRef.current);
      boardPollRef.current = null;
      boardPollStartedRef.current = false;
    }

    if (!isAuthenticated || !activeCommunity) return;

    // Start polling once we have initial board data
    if (boardStats && !boardPollStartedRef.current) {
      boardPollStartedRef.current = true;
      boardPollRef.current = setInterval(() => {
        if (!document.hidden && isMounted.current && activeCommunityRef.current) {
          refreshRankingsInternal(activeCommunityRef.current.id);
        }
      }, 30_000);
    }

    return () => {
      if (boardPollRef.current) {
        clearInterval(boardPollRef.current);
        boardPollRef.current = null;
      }
      boardPollStartedRef.current = false;
    };
  }, [isAuthenticated, activeCommunity?.id, boardStats]);

  // ═══════════════════════════════════════════════════════════════
  // Fetch Functions
  // ═══════════════════════════════════════════════════════════════

  const fetchCommunities = useCallback(async () => {
    if (!userIdRef.current) {
      setLoading(prev => ({ ...prev, communities: false }));
      return;
    }
    const current = beginRead('fetchCommunities');
    try {
      setLoading(prev => ({ ...prev, communities: true }));
      const all = new Map<string, CommunityListResponse['communities'][number]>();
      for (let page = 1; current(); page++) {
        const response = await apiFetch(`/api/communities?limit=100&page=${page}`);
        if (!response.ok) throw new Error(`Failed to fetch communities: ${response.status}`);
        const data: CommunityListResponse = await response.json();
        const previousSize = all.size;
        for (const community of data.communities ?? []) all.set(community.id, community);
        if (!data.pagination?.hasMore || previousSize === all.size) break;
      }
      if (current()) {
        const resolved = Array.from(all.values()).map((c: any) => ({
          ...c,
          avatar_url: resolveAvatarUrl(c.avatar_url) ?? null,
        }));
        setCommunities(resolved as CommunityWithMembership[]);
        const active = activeCommunityRef.current;
        if (active) {
          const updated = resolved.find(c => c.id === active.id);
          if (updated) {
            activeCommunityRef.current = updated;
            setActiveCommunity(updated);
          } else {
            // Membership was removed while this panel was open.
            activeCommunityRef.current = null;
            selection.current++;
            setActiveCommunity(null);
            setMessages([]);
            setMembers([]);
            setPrivacySettings(null);
            setInviteCodes([]);
            setBoardStats(null);
            setBoardSignals([]);
            setRankings([]);
            setRemarks([]);
          }
        }
      }
    } catch (err) {
    } finally {
      if (current()) {
        setLoading(prev => ({ ...prev, communities: false }));
      }
    }
  }, []);

  const fetchMembers = useCallback(async (communityId: string) => {
    if (activeCommunityRef.current?.id !== communityId) return;
    const current = beginRead('fetchMembers', communityId);
    try {
      setLoading(prev => ({ ...prev, members: true }));
      const all = new Map<string, CommunityMember>();
      for (let offset = 0; current();) {
        const response = await apiFetch(`/api/communities/${communityId}/members?status=active&limit=100&offset=${offset}`);
        if (!response.ok) throw new Error(`Failed to fetch members: ${response.status}`);
        const data: CommunityMemberListResponse = await response.json();
        const previousSize = all.size;
        for (const member of data.members ?? []) all.set(member.user_id, member);
        if (!data.pagination?.hasMore || all.size === previousSize) break;
        offset += data.members.length;
      }
      if (current()) {
        const rawMembers = Array.from(all.values());
        const mapped = rawMembers.map((m: any) => {
          const rawAvatar = m.user_avatar || m.profiles?.avatar_url;
          return {
            ...m,
            community_id: communityId,
            user_name: m.user_name || m.profiles?.name || null,
            user_avatar: resolveAvatarUrl(rawAvatar) ?? null,
          };
        });
        // Pre-populate profile cache from member data
        for (const m of rawMembers) {
          const uid = m.user_id;
          if (uid && !profileCache.has(uid)) {
            const profiles = (m as any).profiles;
            const rawAvatar = m.user_avatar || profiles?.avatar_url;
            profileCache.set(uid, {
              name: m.user_name || profiles?.name || undefined,
              avatar_url: resolveAvatarUrl(rawAvatar) ?? undefined,
            });
          }
        }
        setMembers(mapped);
      }
    } catch (err) {
    } finally {
      if (current()) {
        setLoading(prev => ({ ...prev, members: false }));
      }
    }
  }, []);

  const fetchMessages = useCallback(async (communityId: string) => {
    if (activeCommunityRef.current?.id !== communityId) return;
    const current = beginRead('fetchMessages', communityId);
    try {
      setLoading(prev => ({ ...prev, messages: true }));
      const response = await apiFetch(
        `/api/communities/${communityId}/messages?limit=${MESSAGES_PAGE_SIZE}`
      );
      if (!response.ok) {
        throw new Error(`Failed to fetch messages: ${response.status}`);
      }
      const data: CommunityMessageListResponse = await response.json();
      if (current()) {
        // Map API response: normalize sender profile data to flat fields
        const rawMessages = data.messages ?? [];
        const mapped = rawMessages.map(normalizeMessage);
        // Pre-populate profile cache from sender data
        for (const m of rawMessages) {
          const sid = m.sender_id;
          if (sid && !profileCache.has(sid)) {
            const sender = (m as any).sender;
            const rawAvatar = m.sender_avatar || sender?.avatar_url;
            profileCache.set(sid, {
              name: m.sender_name || sender?.name || undefined,
              avatar_url: resolveAvatarUrl(rawAvatar) ?? undefined,
            });
          }
        }
        setMessages(prev => mergeChat(communityId, [...prev, ...mapped]));
        // Set cursor to the oldest message for pagination
        if ((data.messages ?? []).length > 0) {
          const oldest = data.messages[data.messages.length - 1];
          messagesCursorRef.current = oldest.created_at;
        } else {
          messagesCursorRef.current = null;
        }
        setHasMoreMessages(!!data.hasMore && !!data.messages?.length);
      }
    } catch (err) {
    } finally {
      if (current()) {
        setLoading(prev => ({ ...prev, messages: false }));
      }
    }
  }, []);

  const fetchRemarks = useCallback(async (communityId: string) => {
    if (activeCommunityRef.current?.id !== communityId) return;
    const current = beginRead('fetchRemarks', communityId);
    try {
      const response = await apiFetch(`/api/communities/${communityId}/remarks`);
      if (!response.ok) {
        throw new Error(`Failed to fetch remarks: ${response.status}`);
      }
      const data = await response.json();
      if (current()) {
        setRemarks(data.remarks ?? []);
      }
    } catch (err) {
    }
  }, []);

  const fetchRankings = useCallback(async (communityId: string, period?: 'weekly' | 'monthly') => {
    if (activeCommunityRef.current?.id !== communityId) return;
    const current = beginRead('fetchRankings', communityId);
    try {
      setLoading(prev => ({ ...prev, rankings: true }));
      const url = period
        ? `/api/communities/${communityId}/rankings?period=${period}`
        : `/api/communities/${communityId}/rankings`;
      const response = await apiFetch(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch rankings: ${response.status}`);
      }
      const data: CommunityRankingListResponse = await response.json();
      if (current()) {
        setRankings((data.rankings ?? []).map((r: any) => ({
          ...r,
          user_avatar: resolveAvatarUrl(r.user_avatar) ?? null,
        })));
      }
    } catch (err) {
    } finally {
      if (current()) {
        setLoading(prev => ({ ...prev, rankings: false }));
      }
    }
  }, []);

  const fetchBoardData = useCallback(async (communityId: string, period?: 'weekly' | 'monthly') => {
    if (activeCommunityRef.current?.id !== communityId) return;
    boardPeriod.current = period ?? 'weekly';
    const current = beginRead('board', communityId);
    requests.current.set('boardPending', Symbol());
    try {
      setLoading(prev => ({ ...prev, board: true }));
      const url = period
        ? `/api/communities/${communityId}/board?period=${period}`
        : `/api/communities/${communityId}/board`;
      const response = await apiFetch(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch board data: ${response.status}`);
      }
      const data = await response.json();
      if (current()) {
        setBoardStats(data.community
          ? {
              ...data.community,
              avatar_url: resolveAvatarUrl(data.community.avatar_url) ?? null,
            }
          : null);
        setBoardSignals(data.signals ?? []);
        setRankings((data.rankings ?? []).map((r: any) => ({
          ...r,
          user_avatar: resolveAvatarUrl(r.user_avatar) ?? null,
        })));
      }
    } catch (err) {
    } finally {
      if (current()) {
        requests.current.delete('boardPending');
        setLoading(prev => ({ ...prev, board: false }));
      }
    }
  }, []);

  const fetchInviteCodes = useCallback(async (communityId: string) => {
    if (activeCommunityRef.current?.id !== communityId) return;
    const current = beginRead('fetchInviteCodes', communityId);
    try {
      const response = await apiFetch(`/api/communities/${communityId}/invites`);
      if (!response.ok) return;
      const data = await response.json();
      if (current()) {
        setInviteCodes(data.codes ?? []);
      }
    } catch (err) {
    }
  }, []);

  const fetchPrivacySettings = useCallback(async (communityId: string) => {
    if (activeCommunityRef.current?.id !== communityId) return;
    const current = beginRead('fetchPrivacySettings', communityId);
    try {
      const response = await apiFetch(`/api/communities/${communityId}/privacy`);
      if (!response.ok) return;
      const data = await response.json();
      if (current()) {
        setPrivacySettings(data.privacy ?? null);
      }
    } catch (err) {
    }
  }, []);

  const fetchGlobalRankings = useCallback(async (period?: 'weekly' | 'monthly') => {
    if (!userIdRef.current) return;
    const current = beginRead('fetchGlobalRankings');
    try {
      const selectedPeriod = period ?? 'weekly';
      setGlobalRankingsLoading(true);
      const url = `/api/communities/global-ranking?period=${selectedPeriod}&limit=100`;
      const response = await apiFetch(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch global rankings: ${response.status}`);
      }
      const data = await response.json();
      if (current()) {
        setGlobalRankings(data.rankings ?? []);
        setGlobalRankingsPeriod(selectedPeriod);
        setUserCommunityRanks(data.user_community_ranks ?? []);
      }
    } catch (err) {
    } finally {
      if (current()) {
        setGlobalRankingsLoading(false);
      }
    }
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // Offline Sync Support
  // ═══════════════════════════════════════════════════════════════

  /**
   * Enqueue a community operation for offline sync.
   * When online, the operation is also sent to the server immediately.
   * When offline, it's queued and processed when connectivity is restored.
   */
  const enqueueCommunitySync = useCallback(async (
    operation: 'INSERT' | 'UPDATE' | 'DELETE',
    tableName: TableName,
    recordId: string,
    payload: Record<string, unknown>,
    options?: { priority?: number }
  ) => {
    try {
      // Validate that the table is a community table
      if (!isCommunityTable(tableName)) {
      }

      await syncManager.enqueue(operation, tableName, recordId, payload, options);

      // Update queue size display
      const stats = await syncManager.getStats();
      setOfflineQueueSize(stats.pending + stats.failed);

      // If online, process the queue immediately
      if (isOnline()) {
        // The sync manager will handle processing
        setIsSyncing(true);
        // Trigger sync via the unified data service
        const { unifiedDataService } = await import('@/lib/unified-data-service/service');
        await unifiedDataService.processSyncQueue();
        setIsSyncing(false);

        // Update queue size after sync
        const newStats = await syncManager.getStats();
        setOfflineQueueSize(newStats.pending + newStats.failed);
      }
    } catch (err) {
    }
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // Action Functions
  // ═══════════════════════════════════════════════════════════════

  const selectCommunity = useCallback(async (id: string | null) => {
    const community = communities.find(c => c.id === id) ?? null;
    if (id && !community) return;
    selection.current++;
    boardPeriod.current = 'weekly';
    requests.current.delete('boardPending');
    setMembers([]);
    setLoading(prev => ({ ...prev, members: false, messages: false, rankings: false, board: false }));
    setActiveCommunity(community);
    activeCommunityRef.current = community;
    setMessages([]);
    setRemarks([]);
    setRankings([]);
    setInviteCodes([]);
    setPrivacySettings(null);
    setBoardStats(null);
    setBoardSignals([]);
    messagesCursorRef.current = null;
    paging.current = false;
    setHasMoreMessages(false);

    if (!id) return;
    // Fetch all community data in parallel
    await Promise.all([
      fetchMembers(id),
      fetchMessages(id),
      fetchRemarks(id),
      fetchBoardData(id),
      fetchInviteCodes(id),
      fetchPrivacySettings(id),
    ]);

    markActionTaken('community:select');
  }, [communities, fetchMembers, fetchMessages, fetchRemarks, fetchBoardData, fetchInviteCodes, fetchPrivacySettings]);

  const createCommunity = useCallback(async (data: CommunityCreateInput): Promise<Community | null> => {
    if (!userIdRef.current) return null;
    try {
      const response = await apiFetch('/api/communities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to create community: ${response.status}`);
      }
      const result = await response.json();
      await fetchCommunities();
      incrementDataVersion();
      markActionTaken('community:create');
      toast({ title: 'Community created!', description: `"${data.name}" is ready. Share the invite code to add members.` });
      return result.community ?? null;
    } catch (err) {
      toast({ title: 'Error creating community', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      return null;
    }
  }, [fetchCommunities]);

  const updateCommunity = useCallback(async (id: string, data: CommunityUpdateInput) => {
    try {
      const response = await apiFetch(`/api/communities/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to update community: ${response.status}`);
      }
      await fetchCommunities();
      incrementDataVersion();
      markActionTaken('community:update');
      toast({ title: 'Community updated' });
    } catch (err) {
      toast({ title: 'Error updating community', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      throw err;
    }
  }, [fetchCommunities]);

  const transferOwnership = useCallback(async (communityId: string, targetUserId: string) => {
    try {
      const response = await apiFetch(`/api/communities/${communityId}/transfer-ownership`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId }),
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to transfer ownership');
      }
      // Refresh communities to pick up new ownership
      await fetchCommunities();
    } catch (err) {
      throw err;
    }
  }, [fetchCommunities]);

  const deleteCommunity = useCallback(async (id: string) => {
    try {
      const response = await apiFetch(`/api/communities/${id}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to delete community: ${response.status}`);
      }
      // If this was the active community, deselect
      if (activeCommunityRef.current?.id === id) {
        setActiveCommunity(null);
        activeCommunityRef.current = null;
        setMembers([]);
        setMessages([]);
        setRemarks([]);
        setRankings([]);
        setInviteCodes([]);
        setPrivacySettings(null);
        setBoardStats(null);
        setBoardSignals([]);
      }
      await fetchCommunities();
      incrementDataVersion();
      markActionTaken('community:delete');
    } catch (err) {
      toast({ title: 'Error deleting community', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      throw err; // Re-throw so component layer knows the operation failed
    }
  }, [fetchCommunities]);

  const joinCommunity = useCallback(async (code: string): Promise<Community | null> => {
    try {
      const response = await apiFetch('/api/communities/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to join community: ${response.status}`);
      }
      const result = await response.json();
      await fetchCommunities();
      incrementDataVersion();
      markActionTaken('community:join');
      toast({ title: 'Joined community!', description: `Welcome to "${result.community?.name ?? 'the community'}"!` });
      return result.community ?? null;
    } catch (err) {
      toast({ title: 'Error joining community', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      return null;
    }
  }, [fetchCommunities]);

  const leaveCommunity = useCallback(async (id: string) => {
    if (!userIdRef.current) return;
    try {
      const response = await apiFetch(`/api/communities/${id}/members/${userIdRef.current}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to leave community: ${response.status}`);
      }
      // If this was the active community, deselect
      if (activeCommunityRef.current?.id === id) {
        setActiveCommunity(null);
        activeCommunityRef.current = null;
        setMembers([]);
        setMessages([]);
        setRemarks([]);
        setRankings([]);
        setInviteCodes([]);
        setPrivacySettings(null);
        setBoardStats(null);
        setBoardSignals([]);
      }
      await fetchCommunities();
      incrementDataVersion();
      markActionTaken('community:leave');
    } catch (err) {
      toast({ title: 'Error leaving community', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      throw err; // Re-throw so component layer knows the operation failed
    }
  }, [fetchCommunities]);

  const kickMember = useCallback(async (communityId: string, userId: string) => {
    try {
      const response = await apiFetch(`/api/communities/${communityId}/members/${userId}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to kick member: ${response.status}`);
      }
      await fetchMembers(communityId);
      markActionTaken('community:kick');
    } catch (err) {
      toast({ title: 'Error removing member', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      throw err;
    }
  }, [fetchMembers]);

  const updateMemberRole = useCallback(async (communityId: string, userId: string, role: 'admin' | 'member') => {
    try {
      const response = await apiFetch(`/api/communities/${communityId}/members/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to update member role: ${response.status}`);
      }
      await fetchMembers(communityId);
      markActionTaken('community:update_role');
    } catch (err) {
      toast({ title: 'Error updating role', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      throw err;
    }
  }, [fetchMembers]);

  const createInviteCode = useCallback(async (communityId: string, options?: InviteCreateInput): Promise<CommunityInviteCode | null> => {
    try {
      const response = await apiFetch(`/api/communities/${communityId}/invites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options ?? {}),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to create invite code: ${response.status}`);
      }
      const result = await response.json();
      await fetchInviteCodes(communityId);
      markActionTaken('community:create_invite');
      return result.code ?? null;
    } catch (err) {
      toast({ title: 'Error creating invite code', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      return null;
    }
  }, [fetchInviteCodes]);

  const revokeInviteCode = useCallback(async (communityId: string, codeId: string) => {
    try {
      const response = await apiFetch(`/api/communities/${communityId}/invites/${codeId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'revoked' }),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to revoke invite code: ${response.status}`);
      }
      await fetchInviteCodes(communityId);
      markActionTaken('community:revoke_invite');
    } catch (err) {
      toast({ title: 'Error revoking invite code', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      throw err;
    }
  }, [fetchInviteCodes]);

  const sendMessage = useCallback(async (communityId: string, content: string, options?: Partial<CommunityMessageCreateInput>) => {
    if (communityId !== activeCommunityRef.current?.id) throw new Error('Community changed');
    const generation = selection.current;
    const clientId = options?.clientId ?? crypto.randomUUID();
    const tempId = `temp-${clientId}`;
    try {
      // Optimistic: append a temporary message
      // Look up cached profile for the current user to show name/avatar immediately
      const cachedProfile = userIdRef.current ? profileCache.get(userIdRef.current) : null;
      const optimisticMessage: CommunityMessage = {
        id: tempId,
        community_id: communityId,
        sender_id: userIdRef.current ?? '',
        content,
        message_type: options?.messageType ?? 'text',
        reply_to_id: options?.replyToId ?? null,
        edited_at: null,
        deleted_at: null,
        client_id: clientId,
        device_id: null,
        client_timestamp: new Date().toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        sender_name: cachedProfile?.name,
        sender_avatar: cachedProfile?.avatar_url,
      };

      setMessages(prev => mergeChat(communityId, [...prev, optimisticMessage]));

      const response = await apiFetch(`/api/communities/${communityId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content,
          messageType: options?.messageType ?? 'text',
          replyToId: options?.replyToId,
          clientId,
        }),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to send message: ${response.status}`);
      }
      const result = await response.json();

      if (generation !== selection.current || activeCommunityRef.current?.id !== communityId) return;
      if (result.message) {
        const normalized = normalizeMessage(result.message);
        setMessages(prev => mergeChat(communityId, [...prev.filter(m => m.id !== tempId), normalized]));
      } else {
        setMessages(prev => prev.filter(m => m.id !== tempId));
        await fetchMessages(communityId);
      }

      markActionTaken('community:send_message');
    } catch (err) {
      if (generation !== selection.current) throw err;
      // Remove optimistic message on failure
      setMessages(prev => prev.filter(m => m.id !== tempId));
      toast({ title: 'Error sending message', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      throw err;
    }
  }, [fetchMessages]);

  const editMessage = useCallback(async (communityId: string, msgId: string, content: string) => {
    try {
      const response = await apiFetch(`/api/communities/${communityId}/messages/${msgId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to edit message: ${response.status}`);
      }
      // Optimistic update in state (real-time will also fire UPDATE)
      setMessages(prev =>
        prev.map(m => m.id === msgId ? { ...m, content, edited_at: new Date().toISOString() } : m)
      );
      markActionTaken('community:edit_message');
    } catch (err) {
      toast({ title: 'Error editing message', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      throw err;
    }
  }, []);

  const deleteMessage = useCallback(async (communityId: string, msgId: string) => {
    try {
      const response = await apiFetch(`/api/communities/${communityId}/messages/${msgId}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to delete message: ${response.status}`);
      }
      // Remove from state (real-time will also fire UPDATE with deleted_at)
      setMessages(prev => prev.filter(m => m.id !== msgId));
      markActionTaken('community:delete_message');
    } catch (err) {
      toast({ title: 'Error deleting message', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      throw err;
    }
  }, []);

  const createRemark = useCallback(async (communityId: string, data: CommunityRemarkCreateInput) => {
    try {
      const response = await apiFetch(`/api/communities/${communityId}/remarks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to create remark: ${response.status}`);
      }
      await fetchRemarks(communityId);
      markActionTaken('community:create_remark');
      toast({ title: 'Remark posted' });
    } catch (err) {
      toast({ title: 'Error posting remark', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
    }
  }, [fetchRemarks]);

  const deleteRemark = useCallback(async (communityId: string, remarkId: string) => {
    try {
      const response = await apiFetch(`/api/communities/${communityId}/remarks/${remarkId}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to delete remark: ${response.status}`);
      }
      await fetchRemarks(communityId);
      markActionTaken('community:delete_remark');
    } catch (err) {
      toast({ title: 'Error deleting remark', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
    }
  }, [fetchRemarks]);

  const getMemberStats = useCallback(async (communityId: string, userId: string): Promise<CommunityMemberStats | null> => {
    try {
      const response = await apiFetch(`/api/communities/${communityId}/members/${userId}/stats`);
      if (!response.ok) return null;
      const data = await response.json();
      return data.stats ?? null;
    } catch (err) {
      return null;
    }
  }, []);

  const updatePrivacy = useCallback(async (communityId: string, data: CommunityPrivacyUpdateInput) => {
    const generation = selection.current;
    try {
      const response = await apiFetch(`/api/communities/${communityId}/privacy`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to update privacy: ${response.status}`);
      }
      const result = await response.json();
      if (!result.privacy) throw new Error('Missing privacy settings');
      if (activeCommunityRef.current?.id === communityId && generation === selection.current) {
        requests.current.delete('fetchPrivacySettings');
        setPrivacySettings(result.privacy);
      }
      markActionTaken('community:update_privacy');
      toast({ title: 'Privacy settings updated' });
    } catch (err) {
      toast({ title: 'Error updating privacy', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      throw err;
    }
  }, [fetchPrivacySettings]);

  const fetchMoreMessages = useCallback(async () => {
    const communityId = activeCommunityRef.current?.id;
    const generation = selection.current;
    if (!communityId || paging.current || !hasMoreMessages || !messagesCursorRef.current) return;
    paging.current = true;
    try {
      const response = await apiFetch(
        `/api/communities/${communityId}/messages?limit=${MESSAGES_PAGE_SIZE}&before=${encodeURIComponent(messagesCursorRef.current)}`
      );
      if (!response.ok) throw new Error('Chat history unavailable');
      const data: CommunityMessageListResponse = await response.json();
      if (isMounted.current && generation === selection.current && communityId === activeCommunityRef.current?.id) {
        // Prepend older messages (normalize to flat sender fields)
        const older = (data.messages ?? []).map(normalizeMessage);
        setMessages(prev => mergeChat(communityId, [...prev, ...older]));
        if ((data.messages ?? []).length > 0) {
          const oldest = data.messages[data.messages.length - 1];
          messagesCursorRef.current = oldest.created_at;
        }
        setHasMoreMessages(!!data.hasMore && !!data.messages?.length);
      }
    } catch (err) {
      toast({ title: 'Could not load older messages', variant: 'destructive' });
    } finally {
      if (generation === selection.current) paging.current = false;
    }
  }, [hasMoreMessages]);

  const refreshRankings = useCallback(async (communityId: string) => {
    await fetchRankings(communityId);
  }, [fetchRankings]);

  // ─── Offline sync: process queue when coming back online ────────
  useEffect(() => {
    const unsubscribe = subscribeToNetworkChanges(async (online) => {
      if (online && userIdRef.current) {
        try {
          setIsSyncing(true);
          const { unifiedDataService } = await import('@/lib/unified-data-service/service');
          await unifiedDataService.processSyncQueue();
          setIsSyncing(false);

          const stats = await syncManager.getStats();
          setOfflineQueueSize(stats.pending + stats.failed);

          // Refresh community data after sync
          if (activeCommunityRef.current) {
            await fetchCommunities();
          }
        } catch (err) {
          setIsSyncing(false);
        }
      }
    });

    return unsubscribe;
  }, [fetchCommunities]);

  // ─── Check offline queue size on mount ──────────────────────────
  useEffect(() => {
    const checkQueue = async () => {
      try {
        const stats = await syncManager.getStats();
        setOfflineQueueSize(stats.pending + stats.failed);
      } catch {
        // IndexedDB may not be available
      }
    };
    checkQueue();
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // Registration & Initialization
  // ═══════════════════════════════════════════════════════════════

  // Register fetch functions with contextRegistry
  useEffect(() => {
    contextRegistry.fetchCommunities = fetchCommunities;
  }, [fetchCommunities]);

  // Initial data fetch when authenticated
  useEffect(() => {
    if (authLoading) return;
    if (isAuthenticated && userIdRef.current) {
      fetchCommunities();
      fetchGlobalRankings('weekly');
    }
  }, [isAuthenticated, authLoading, authUser?.id, fetchCommunities, fetchGlobalRankings]);

  // Loading timeout safety net
  useEffect(() => {
    const LOADING_TIMEOUT_MS = 10_000;
    const timer = setTimeout(() => {
      if (!isMounted.current) return;
      setLoading(prev => {
        const next = { ...prev };
        if (next.communities) {
          next.communities = false;
        }
        if (next.members) next.members = false;
        if (next.messages) next.messages = false;
        if (next.rankings) next.rankings = false;
        return next;
      });
    }, LOADING_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // Context Value
  // ═══════════════════════════════════════════════════════════════

  const value: CommunityContextType = useMemo<CommunityContextType>(() => ({
    // State
    communities,
    activeCommunity,
    members,
    messages,
    remarks,
    rankings,
    inviteCodes,
    privacySettings,
    loading,

    // Board data
    boardStats,
    boardSignals,

    // Global rankings
    globalRankings,
    globalRankingsLoading,
    globalRankingsPeriod,
    userCommunityRanks,

    // Realtime
    onlineMembers,
    realtimeConnected,

    // Actions
    fetchCommunities,
    hasMoreMessages,
    fetchPrivacySettings,
    selectCommunity,
    createCommunity,
    updateCommunity,
    deleteCommunity,
    joinCommunity,
    leaveCommunity,
    kickMember,
    updateMemberRole,
    createInviteCode,
    revokeInviteCode,
    sendMessage,
    editMessage,
    deleteMessage,
    createRemark,
    deleteRemark,
    getMemberStats,
    updatePrivacy,
    fetchMoreMessages,
    refreshRankings,
    fetchBoardData,
    transferOwnership,
    fetchGlobalRankings,

    // Offline sync
    offlineQueueSize,
    isSyncing,
    enqueueCommunitySync,
    resolveCommunityConflict,
  }), [
    communities, activeCommunity, members, messages, remarks,
    rankings, inviteCodes, privacySettings, loading, hasMoreMessages, boardStats, boardSignals, fetchBoardData,
    onlineMembers, realtimeConnected,
    fetchCommunities, selectCommunity, createCommunity,
    updateCommunity, deleteCommunity, joinCommunity,
    leaveCommunity, kickMember, updateMemberRole,
    createInviteCode, revokeInviteCode, sendMessage,
    editMessage, deleteMessage, createRemark, deleteRemark,
    getMemberStats, updatePrivacy, fetchMoreMessages,
    refreshRankings, transferOwnership, fetchGlobalRankings,
    globalRankings, globalRankingsLoading, globalRankingsPeriod,
    userCommunityRanks,
    offlineQueueSize, isSyncing, enqueueCommunitySync,
  ]);

  return (
    <CommunityContext.Provider value={value}>
      {children}
    </CommunityContext.Provider>
  );
}

// ═══════════════════════════════════════════════════════════════
// Hook
// ═══════════════════════════════════════════════════════════════

export function useCommunity() {
  const context = useContext(CommunityContext);
  if (!context) {
    throw new Error('useCommunity must be used within a CommunityProvider');
  }
  return context;
}
