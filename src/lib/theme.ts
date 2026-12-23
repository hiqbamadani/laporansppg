import type { Kitchen } from '../types/sppg';

export interface KitchenTheme {
  chart: string;
  text: string;
  softBg: string;
  border: string;
  headerBg: string;
  cellTint: string;
}

const KITCHEN_THEMES: Record<string, KitchenTheme> = {
  pagu: {
    chart: '#0D9488',
    text: '#0F766E',
    softBg: '#F0FDFA',
    border: '#99F6E4',
    headerBg: '#CCFBF1',
    cellTint: '#F5FFFD',
  },
  ngasem: {
    chart: '#2563EB',
    text: '#1D4ED8',
    softBg: '#EFF6FF',
    border: '#BFDBFE',
    headerBg: '#DBEAFE',
    cellTint: '#F6FAFF',
  },
  tugurejo: {
    chart: '#F97316',
    text: '#C2410C',
    softBg: '#FFF7ED',
    border: '#FED7AA',
    headerBg: '#FFEDD5',
    cellTint: '#FFFAF5',
  },
};

const FALLBACK_THEMES: KitchenTheme[] = [
  {
    chart: '#7C3AED',
    text: '#6D28D9',
    softBg: '#F5F3FF',
    border: '#DDD6FE',
    headerBg: '#EDE9FE',
    cellTint: '#FAF9FF',
  },
  {
    chart: '#E11D48',
    text: '#BE123C',
    softBg: '#FFF1F2',
    border: '#FECDD3',
    headerBg: '#FFE4E6',
    cellTint: '#FFF8F9',
  },
  {
    chart: '#0891B2',
    text: '#0E7490',
    softBg: '#ECFEFF',
    border: '#A5F3FC',
    headerBg: '#CFFAFE',
    cellTint: '#F4FDFF',
  },
];

export function getKitchenTheme(kitchen: Pick<Kitchen, 'id' | 'name'>, index = 0): KitchenTheme {
  const key = kitchen.id.toLowerCase();
  const byName = kitchen.name.trim().toLowerCase();
  if (KITCHEN_THEMES[key]) return KITCHEN_THEMES[key];
  if (KITCHEN_THEMES[byName]) return KITCHEN_THEMES[byName];
  return FALLBACK_THEMES[index % FALLBACK_THEMES.length];
}

export const CHART_STATUS_COLORS = {
  paid: '#10B981', // Emerald
  remaining: '#F59E0B', // Warm Amber
  remainingSoft: '#FCD34D', // Soft Gold for horizontal bars
} as const;

export const SPLIT_SEGMENT_PALETTE = [
  '#0D9488', // Teal
  '#2563EB', // Royal Blue
  '#F97316', // Orange
  '#8B5CF6', // Violet
  '#E11D48', // Rose
  '#06B6D4', // Cyan
  '#D97706', // Amber
  '#10B981', // Emerald
  '#6366F1', // Indigo
  '#EC4899', // Pink
] as const;
