import { useState, useCallback, useEffect, useRef } from 'react';
import { UserSettings, DEFAULT_SETTINGS } from '@/lib/types/settings';
import { useSupabaseAuth } from '@/lib/supabase/auth-context';
import { useToast } from '@/hooks/use-toast';
import { changedSettings, mergeSettings } from '@/lib/settings-queue';
import { apiFetch } from '@/lib/mobile-api';

// ═══════════════════════════════════════════════════════════════
// SETTINGS CACHING LAYER
// In-memory cache with 30-second TTL + localStorage for instant load
// ═══════════════════════════════════════════════════════════════

const CACHE_TTL_MS = 30 * 1000; // 30 seconds
const LOCAL_STORAGE_KEY = 'progress-companion-settings-cache';

interface CachedSettings {
  settings: UserSettings;
  timestamp: number;
  userId: string;
}

// In-memory cache (shared across hook instances)
let memoryCache: CachedSettings | null = null;

function getMemoryCache(userId: string): UserSettings | null {
  if (!memoryCache) return null;
  if (memoryCache.userId !== userId) {
    memoryCache = null;
    return null;
  }
  const age = Date.now() - memoryCache.timestamp;
  if (age > CACHE_TTL_MS) {
    memoryCache = null;
    return null;
  }
  return memoryCache.settings;
}

function setMemoryCache(userId: string, settings: UserSettings): void {
  memoryCache = {
    settings,
    timestamp: Date.now(),
    userId,
  };
}

function getLocalStorageCache(userId: string): UserSettings | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const cached: CachedSettings = JSON.parse(raw);
    if (cached.userId !== userId) return null;
    // LocalStorage cache doesn't expire - it's for instant load
    // The memory cache handles freshness
    return cached.settings;
  } catch {
    return null;
  }
}

function setLocalStorageCache(userId: string, settings: UserSettings): void {
  if (typeof window === 'undefined') return;
  try {
    const cached: CachedSettings = {
      settings,
      timestamp: Date.now(),
      userId,
    };
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(cached));
  } catch {
    // Ignore localStorage errors (quota, private mode, etc.)
  }
}

type Patch = Partial<UserSettings>;
type View = { settings: UserSettings | null; loading: boolean; refreshing: boolean };

function createStore(owner: string) {
  const listeners = new Set<(view: View) => void>();
  const pending: Patch[] = [];
  let confirmed = getMemoryCache(owner) ?? getLocalStorageCache(owner);
  let reading: Promise<void> | null = null;
  let writes = Promise.resolve();
  let changed = 0;
  let remoteChange = false;
  const defaults = { ...DEFAULT_SETTINGS, user_id: owner } as UserSettings;

  function publish() {
    const settings = pending.length ? pending.reduce<UserSettings>(mergeSettings, confirmed ?? defaults) : confirmed;
    for (const listener of listeners) {
      listener({ settings, loading: !!reading && !settings, refreshing: !!reading && !!settings });
    }
  }

  function accept(data: UserSettings) {
    if (data.user_id !== owner) throw new Error('Settings account changed');
    confirmed = data;
    setMemoryCache(owner, data);
    setLocalStorageCache(owner, data);
  }

  function refresh(force = false) {
    if (pending.length) {
      remoteChange = true;
      return writes;
    }
    if (reading && !force) return reading;
    if (!force && getMemoryCache(owner)) {
      publish();
      return Promise.resolve();
    }
    const version = ++changed;
    const task = Promise.resolve().then(async () => {
      const res = await apiFetch('/api/settings', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load settings');
      const data = await res.json();
      if (version === changed && listeners.size) {
        if (data.user_id !== owner) throw new Error('Settings account changed');
        confirmed = data;
        setMemoryCache(owner, data);
        if (JSON.stringify(getLocalStorageCache(owner)) !== JSON.stringify(data)) setLocalStorageCache(owner, data);
      }
    }).catch(() => {
      if (version === changed && !confirmed && listeners.size) throw new Error('Settings unavailable');
    }).finally(() => {
      if (reading === task) {
        reading = null;
        publish();
      }
    });
    reading = task;
    publish();
    return task;
  }

  function save(patch: Patch, complete: (saved: boolean) => void) {
    changed++;
    pending.push(patch);
    publish();
    writes = writes.then(async () => {
      let saved = false;
      try {
        const res = await apiFetch('/api/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'X-Settings-Owner': owner },
          body: JSON.stringify(patch),
        });
        if (!res.ok) throw new Error('Save failed');
        const data = await res.json();

        accept(data);
        saved = true;
        window.dispatchEvent(new CustomEvent('progress-companion:settings-saved', { detail: data }));
      } catch {
        // Remove only this patch. Later edits remain visible.
      } finally {
        pending.shift();
        publish();
        if (!pending.length && remoteChange && listeners.size) {
          remoteChange = false;
          void refresh(true).catch(() => {});
        }
        if (!pending.length && !listeners.size) stores.delete(owner);
        complete(saved);
      }
    });
    return writes;
  }

  function receive(data: UserSettings) {
    changed++;
    confirmed = data;
    setMemoryCache(owner, data);
    publish();
  }

  const store = { listeners, refresh, save, publish, receive, busy: () => pending.length > 0 };
  return store;
}

const stores = new Map<string, ReturnType<typeof createStore>>();

export function useSettings() {
  const { user } = useSupabaseAuth();
  const owner = user?.id;
  const { toast } = useToast();
  const toastRef = useRef(toast);
  const current = useRef<ReturnType<typeof createStore> | null>(null);
  const [view, setView] = useState<View>({ settings: null, loading: false, refreshing: false });
  const settings = owner && view.settings?.user_id === owner ? view.settings : null;

  useEffect(() => { toastRef.current = toast; }, [toast]);
  useEffect(() => {
    if (!owner) {
      setView({ settings: null, loading: false, refreshing: false });
      return;
    }
    const store = stores.get(owner) ?? createStore(owner);
    stores.set(owner, store);
    current.current = store;
    store.listeners.add(setView);
    store.publish();
    void store.refresh().catch(() => {
      if (current.current === store) toastRef.current({ title: 'Error loading settings', variant: 'destructive' });
    });
    const onStorage = (event: StorageEvent) => {
      if (event.key !== LOCAL_STORAGE_KEY || !event.newValue) return;
      try {
        const next: CachedSettings = JSON.parse(event.newValue);
        if (next.userId !== owner || next.settings.user_id !== owner) return;
        if (store.busy()) {
          void store.refresh();
          return;
        }
        // Read the authoritative response without writing it back across tabs.
        store.receive(next.settings);
      } catch { /* Ignore malformed storage entries. */ }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      current.current = null;
      window.removeEventListener('storage', onStorage);
      store.listeners.delete(setView);
      if (!store.listeners.size && !store.busy()) stores.delete(owner);
    };
  }, [owner]);

  const updateSettings = useCallback(async (updates: Patch, onSaved?: () => void) => {
    const store = current.current;
    if (!owner || !store || stores.get(owner) !== store) return;
    const patch = changedSettings(settings ?? DEFAULT_SETTINGS, updates);
    if (!Object.keys(patch).length) return;
    await store.save(patch, saved => {
      if (current.current !== store) return;
      if (saved) {
        onSaved?.();
        toastRef.current({ title: 'Settings saved' });
      } else {
        toastRef.current({ title: 'Error saving settings', description: 'Could not save your changes. Please try again.', variant: 'destructive' });
      }
    });
  }, [owner, settings]);

  const refresh = useCallback(async () => {
    try { await current.current?.refresh(true); } catch {
      toastRef.current({ title: 'Error loading settings', variant: 'destructive' });
    }
  }, []);
  return { settings, isLoading: view.loading, isRefreshing: view.refreshing, updateSettings, refresh };
}
