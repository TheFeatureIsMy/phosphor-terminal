import { useCallback, useEffect, useState } from "react";

const STAR_KEY = "alphaloop-starred-strategies-v1";
const RECENT_KEY = "alphaloop-recent-strategies-v1";
const SYNC_EVENT = "alphaloop:strategy-prefs-sync";

function readIds(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeIds(key: string, ids: string[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(ids));
    window.dispatchEvent(new Event(SYNC_EVENT));
  } catch {
    // Ignore quota errors
  }
}

export function useStrategyPrefs() {
  const [starredIds, setStarredIds] = useState<string[]>(() => readIds(STAR_KEY));
  const [recentIds, setRecentIds] = useState<string[]>(() => readIds(RECENT_KEY));

  useEffect(() => {
    const onSync = () => {
      setStarredIds(readIds(STAR_KEY));
      setRecentIds(readIds(RECENT_KEY));
    };
    window.addEventListener(SYNC_EVENT, onSync);
    window.addEventListener("storage", onSync);
    return () => {
      window.removeEventListener(SYNC_EVENT, onSync);
      window.removeEventListener("storage", onSync);
    };
  }, []);

  const isStarred = useCallback((id: string) => starredIds.includes(id), [starredIds]);

  const toggleStar = useCallback((id: string) => {
    const cur = readIds(STAR_KEY);
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur];
    setStarredIds(next);
    writeIds(STAR_KEY, next);
  }, []);

  const recordRecent = useCallback((id: string) => {
    if (!id) return;
    const cur = readIds(RECENT_KEY);
    const next = [id, ...cur.filter((x) => x !== id)].slice(0, 8);
    setRecentIds(next);
    writeIds(RECENT_KEY, next);
  }, []);

  return { starredIds, recentIds, isStarred, toggleStar, recordRecent };
}
