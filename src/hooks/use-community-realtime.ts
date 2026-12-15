'use client';

import { useEffect, useRef, useCallback, useState } from 'react';
import { getClient } from '@/lib/supabase/client';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { CommunityMessage } from '@/lib/community/types';

// ═══════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════

interface PresenceState {
  [key: string]: {
    user_id: string;
    online_at: string;
  }[];
}

interface UseCommunityRealtimeOptions {
  communityId: string | null;
  userId: string | null;
  onNewMessage?: (message: CommunityMessage) => void;
  onMessageUpdate?: (message: CommunityMessage) => void;
  onRankUpdate?: () => void;
  enabled?: boolean;
}

interface UseCommunityRealtimeResult {
  /** Map of online user IDs to their online_at timestamp */
  onlineMembers: Map<string, string>;
  /** Whether the realtime connection is active */
  isConnected: boolean;
}

// ═══════════════════════════════════════════════════════════════
// Hook Implementation
// ═══════════════════════════════════════════════════════════════

/**
 * Focused hook for community real-time subscriptions.
 *
 * Manages three Supabase Realtime channels:
 * 1. `community_chat:${communityId}` — postgres_changes for INSERT/UPDATE on community_messages
 * 2. `community_ranks:${communityId}` — broadcast channel for rank_update events
 * 3. `community_presence:${communityId}` — presence channel tracking online members
 *
 * All channels are cleaned up when communityId changes or on unmount.
 */
export function useCommunityRealtime({
  communityId,
  userId,
  onNewMessage,
  onMessageUpdate,
  onRankUpdate,
  enabled = true,
}: UseCommunityRealtimeOptions): UseCommunityRealtimeResult {
  const [onlineMembers, setOnlineMembers] = useState<Map<string, string>>(new Map());
  const [attempt, setAttempt] = useState(0);
  const [isConnected, setIsConnected] = useState(false);

  // Refs for stable callback access
  const onNewMessageRef = useRef(onNewMessage);
  const onMessageUpdateRef = useRef(onMessageUpdate);
  const onRankUpdateRef = useRef(onRankUpdate);

  useEffect(() => { onNewMessageRef.current = onNewMessage; }, [onNewMessage]);
  useEffect(() => { onMessageUpdateRef.current = onMessageUpdate; }, [onMessageUpdate]);
  useEffect(() => { onRankUpdateRef.current = onRankUpdate; }, [onRankUpdate]);

  // Track subscriptions to prevent duplicates
  const subscriptionRef = useRef<string | null>(null);
  const channelsRef = useRef<RealtimeChannel[]>([]);

  // Improvement 1: Reconnection timer ref
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Improvement 2: Ref mirror of isConnected to avoid stale state in guard checks
  const isConnectedRef = useRef(false);

  // Improvement 3: Presence sync debounce timer ref
  const presenceSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync presence state from Supabase Presence
  const syncPresence = useCallback((presenceState: PresenceState) => {
    const memberMap = new Map<string, string>();
    for (const [, presences] of Object.entries(presenceState)) {
      for (const presence of presences) {
        if (presence.user_id) {
          memberMap.set(presence.user_id, presence.online_at);
        }
      }
    }
    setOnlineMembers(memberMap);
  }, []);

  useEffect(() => {
    let disposed = false;
    // Skip if no community or disabled
    if (!communityId || !enabled || !userId) {
      // Cleanup any existing subscriptions
      if (channelsRef.current.length > 0) {
        const supabase = getClient();
        if (!supabase) return;
        for (const ch of channelsRef.current) {
          try {
            supabase.removeChannel(ch);
          } catch {
            // Ignore cleanup errors
          }
        }
        channelsRef.current = [];
        subscriptionRef.current = null;
        isConnectedRef.current = false;
        setIsConnected(false);
        setOnlineMembers(new Map());
      }
      return;
    }

    // Improvement 2: Prevent duplicate subscriptions for the same community
    // Only skip if we're already connected (not in error state)
    if (subscriptionRef.current === communityId && isConnectedRef.current) {
      return;
    }

    // Cleanup previous subscriptions
    if (channelsRef.current.length > 0) {
      const prevSupabase = getClient();
      if (!prevSupabase) return;
      for (const ch of channelsRef.current) {
        try {
          prevSupabase.removeChannel(ch);
        } catch {
          // Ignore cleanup errors
        }
      }
      channelsRef.current = [];
    }

    const supabase = getClient();
    if (!supabase) return;

    // ─── 1. Community Messages Channel (postgres_changes) ─────────
    const chatChannel = supabase
      .channel(`community_chat:${communityId}`)
      .on(
        'postgres_changes' as any,
        {
          event: 'INSERT',
          schema: 'public',
          table: 'community_messages',
          filter: `community_id=eq.${communityId}`,
        },
        (payload: any) => {
          if (disposed) return;
          const message = payload.new as CommunityMessage;
          onNewMessageRef.current?.(message);
        }
      )
      .on(
        'postgres_changes' as any,
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'community_messages',
          filter: `community_id=eq.${communityId}`,
        },
        (payload: any) => {
          if (disposed) return;
          const message = payload.new as CommunityMessage;
          onMessageUpdateRef.current?.(message);
        }
      )
      // Improvement 1: Reconnection logic on CHANNEL_ERROR / TIMED_OUT
      .subscribe((status: string, err?: any) => {
        if (disposed) return;
        if (status === 'SUBSCRIBED') {
          if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
          isConnectedRef.current = true;
          setIsConnected(true);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          isConnectedRef.current = false;
          setIsConnected(false);
          // Attempt reconnection after delay
          if (!reconnectTimerRef.current) {
            reconnectTimerRef.current = setTimeout(() => {
              reconnectTimerRef.current = null;
              if (!disposed && !isConnectedRef.current) setAttempt(previous => previous + 1);
            }, 5000);
          }
        }
      });

    // ─── 2. Rank Updates Channel (broadcast) ──────────────────────
    const rankChannel = supabase
      .channel(`community_ranks:${communityId}`)
      .on(
        'broadcast' as any,
        { event: 'rank_update' },
        () => {
          if (!disposed) onRankUpdateRef.current?.();
        }
      )
      .subscribe();

    // ─── 3. Presence Channel (online status) ─────────────────────
    const presenceChannel = supabase
      .channel(`community_presence:${communityId}`, {
        config: {
          presence: {
            key: userId,
          },
        },
      })
      // Improvement 3: Debounce presence sync — only sync at most once per 500ms
      .on('presence', { event: 'sync' }, () => {
        if (disposed || presenceSyncTimerRef.current) return;
        presenceSyncTimerRef.current = setTimeout(() => {
          presenceSyncTimerRef.current = null;
          const state = presenceChannel.presenceState() as PresenceState;
          syncPresence(state);
        }, 500);
      })
      .on('presence', { event: 'join' }, () => {
        // Individual join — update is handled by sync event above
      })
      .on('presence', { event: 'leave' }, () => {
        // Individual leave — update is handled by sync event above
      })
      .subscribe(async (status: string) => {
        if (disposed) return;
        if (status === 'SUBSCRIBED') {
          // Track our presence once subscribed
          await presenceChannel.track({
            user_id: userId,
            online_at: new Date().toISOString(),
          });
        }
      });

    channelsRef.current = [chatChannel, rankChannel, presenceChannel];
    subscriptionRef.current = communityId;

    // ─── Cleanup ──────────────────────────────────────────────────
    return () => {
      disposed = true;
      // Improvement 1: Clean up reconnect timer
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      // Improvement 3: Clean up presence sync debounce timer
      if (presenceSyncTimerRef.current) {
        clearTimeout(presenceSyncTimerRef.current);
        presenceSyncTimerRef.current = null;
      }
      for (const ch of channelsRef.current) {
        try {
          supabase.removeChannel(ch);
        } catch {
          // Ignore cleanup errors
        }
      }
      channelsRef.current = [];
      subscriptionRef.current = null;
      isConnectedRef.current = false;
      // Defer setState to avoid cascading renders
      setIsConnected(false);
      setOnlineMembers(new Map());
    };
  }, [communityId, userId, enabled, syncPresence, attempt]);

  return {
    onlineMembers,
    isConnected,
  };
}
