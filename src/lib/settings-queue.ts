import type { UserSettings } from './types/settings';

type Patch = Partial<UserSettings>;
const nested = ['notifications', 'units', 'privacy', 'security', 'accessibility', 'map_storage', 'theme_accent'] as const;

// Controls often send an entire section. Only retain the keys the user changed.
export function changedSettings(previous: Patch, updates: Patch): Patch {
  const patch = { ...updates };
  for (const key of nested) {
    const section = updates[key];
    if (!section || !previous[key]) continue;
    const before = previous[key] as Record<string, unknown>;
    const changes = Object.entries(section).filter(([name, value]) => before[name] !== value);
    if (changes.length) Object.assign(patch, { [key]: Object.fromEntries(changes) });
    else delete patch[key];
  }
  return patch;
}

export function mergeSettings(base: UserSettings, patch: Patch): UserSettings {
  const result = { ...base, ...patch };
  for (const key of nested) {
    if (patch[key]) Object.assign(result, { [key]: { ...base[key], ...patch[key] } });
  }
  return result;
}
