export interface DailyReadingStats {
  dateKey: string;
  secondsRead: number;
  pagesReadCount: number;
  streakDays: number;
  goalMinutes: number;
}

interface StoredReadingStats {
  dateKey: string;
  secondsRead: number;
  pageKeys: string[];
  streakDays?: number;
  lastStreakDateKey?: string;
  goalMinutes?: number;
}

export const READING_GOAL_PRESETS = [10, 15, 20, 30, 45, 60] as const;
const DEFAULT_GOAL_MINUTES = 15;
const STREAK_MIN_SECONDS = 60;

const READING_STATS_STORAGE_KEY = 'still-sheet-reading-stats-v1';
const MAX_STORED_PAGE_KEYS = 400;

function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTodayDateKey(): string {
  return formatLocalDateKey(new Date());
}

function getYesterdayDateKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return formatLocalDateKey(d);
}

function sanitizeGoalMinutes(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const rounded = Math.round(value);
    if (rounded >= 5 && rounded <= 240) return rounded;
  }
  return DEFAULT_GOAL_MINUTES;
}

function sanitizeStreakDays(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.floor(value));
  }
  return 0;
}

function toPublicStats(raw: StoredReadingStats): DailyReadingStats {
  return {
    dateKey: raw.dateKey,
    secondsRead: raw.secondsRead,
    pagesReadCount: raw.pageKeys.length,
    streakDays: sanitizeStreakDays(raw.streakDays),
    goalMinutes: sanitizeGoalMinutes(raw.goalMinutes),
  };
}

function readRawStats(): StoredReadingStats {
  const today = getTodayDateKey();
  const yesterday = getYesterdayDateKey();
  try {
    const raw = localStorage.getItem(READING_STATS_STORAGE_KEY);
    if (!raw) {
      return {
        dateKey: today,
        secondsRead: 0,
        pageKeys: [],
        streakDays: 0,
        goalMinutes: DEFAULT_GOAL_MINUTES,
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredReadingStats>;
    const goalMinutes = sanitizeGoalMinutes(parsed?.goalMinutes);
    const savedStreak = sanitizeStreakDays(parsed?.streakDays);
    const lastStreakDateKey =
      typeof parsed?.lastStreakDateKey === 'string' ? parsed.lastStreakDateKey : undefined;
    const streakStillValid =
      lastStreakDateKey === today || lastStreakDateKey === yesterday;
    const carriedStreak = streakStillValid ? savedStreak : 0;

    if (!parsed || parsed.dateKey !== today) {
      return {
        dateKey: today,
        secondsRead: 0,
        pageKeys: [],
        streakDays: carriedStreak,
        lastStreakDateKey: streakStillValid ? lastStreakDateKey : undefined,
        goalMinutes,
      };
    }

    return {
      dateKey: today,
      secondsRead:
        typeof parsed.secondsRead === 'number' && Number.isFinite(parsed.secondsRead)
          ? Math.max(0, Math.floor(parsed.secondsRead))
          : 0,
      pageKeys: Array.isArray(parsed.pageKeys)
        ? parsed.pageKeys.filter((k): k is string => typeof k === 'string')
        : [],
      streakDays: carriedStreak,
      lastStreakDateKey: streakStillValid ? lastStreakDateKey : undefined,
      goalMinutes,
    };
  } catch {
    return {
      dateKey: today,
      secondsRead: 0,
      pageKeys: [],
      streakDays: 0,
      goalMinutes: DEFAULT_GOAL_MINUTES,
    };
  }
}

function maybeAdvanceStreak(raw: StoredReadingStats): boolean {
  const qualified = raw.secondsRead >= STREAK_MIN_SECONDS || raw.pageKeys.length >= 1;
  if (!qualified) return false;
  if (raw.lastStreakDateKey === raw.dateKey) return false;
  const yesterday = getYesterdayDateKey();
  const baseStreak =
    raw.lastStreakDateKey === yesterday ? sanitizeStreakDays(raw.streakDays) : 0;
  raw.streakDays = baseStreak + 1;
  raw.lastStreakDateKey = raw.dateKey;
  return true;
}

function writeRawStats(stats: StoredReadingStats): void {
  try {
    localStorage.setItem(READING_STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDailyReadingStats(): DailyReadingStats {
  const raw = readRawStats();
  if (maybeAdvanceStreak(raw)) {
    writeRawStats(raw);
  }
  return toPublicStats(raw);
}

export function recordReadingSeconds(deltaSeconds: number): DailyReadingStats {
  const add = Math.max(0, Math.min(120, Math.floor(deltaSeconds)));
  const raw = readRawStats();
  let changed = false;
  if (add > 0) {
    raw.secondsRead += add;
    changed = true;
  }
  if (maybeAdvanceStreak(raw)) {
    changed = true;
  }
  if (changed) {
    writeRawStats(raw);
  }
  return toPublicStats(raw);
}

export function recordPageVisited(docName: string, pageNumber: number): DailyReadingStats {
  const raw = readRawStats();
  let changed = false;
  const safeName = docName.trim();
  if (safeName && pageNumber >= 1) {
    const key = `${safeName}#${pageNumber}`;
    if (!raw.pageKeys.includes(key)) {
      raw.pageKeys.push(key);
      if (raw.pageKeys.length > MAX_STORED_PAGE_KEYS) {
        raw.pageKeys = raw.pageKeys.slice(-MAX_STORED_PAGE_KEYS);
      }
      changed = true;
    }
  }
  if (maybeAdvanceStreak(raw)) {
    changed = true;
  }
  if (changed) {
    writeRawStats(raw);
  }
  return toPublicStats(raw);
}

export function cycleReadingGoalMinutes(current?: number): DailyReadingStats {
  const raw = readRawStats();
  const base = sanitizeGoalMinutes(current ?? raw.goalMinutes);
  const idx = READING_GOAL_PRESETS.indexOf(base as (typeof READING_GOAL_PRESETS)[number]);
  const next =
    idx >= 0
      ? READING_GOAL_PRESETS[(idx + 1) % READING_GOAL_PRESETS.length]
      : READING_GOAL_PRESETS[0];
  raw.goalMinutes = next;
  writeRawStats(raw);
  return toPublicStats(raw);
}

export function formatReadingDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
}
