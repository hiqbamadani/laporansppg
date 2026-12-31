import type { Timestamp } from 'firebase/firestore';

export type TransferEntryType = 'transfer' | 'adjustment_add' | 'adjustment_sub';

export type NavTab =
  | 'overview'
  | 'daily'
  | 'transfers'
  | 'bgn_funds'
  | 'settings'
  | 'koperasi_overview'
  | 'koperasi_income'
  | 'koperasi_ops'
  | 'koperasi_transfers'
  | 'koperasi_settings';

export type KoperasiCalcType = 'percent' | 'fixed';

export type MaintenanceCategory = 'sarpras' | 'gedung';

export const LIMITS = {
  ID_MAX: 128,
  NAME_MAX: 80,
  KITCHEN_NAME_MAX: 60,
  ROLE_MAX: 60,
  BANK_MAX: 60,
  ACCOUNT_MAX: 60,
  HOLDER_MAX: 100,
  NOTE_MAX: 240,
  DAILY_NOTE_MAX: 200,
  MAINTENANCE_DESC_MAX: 160,
  MAINTENANCE_UNIT_MAX: 40,
  BGN_DESC_MAX: 160,
  RATE_MAX: 1_000_000,
  PM_MAX: 1_000_000,
  AMOUNT_MAX: 100_000_000_000,
} as const;

export const REGEX = {
  ID: /^[a-zA-Z0-9_-]+$/,
  MONTH_KEY: /^[0-9]{4}-[0-9]{2}$/,
  DATE: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  COLOR: /^#[0-9a-fA-F]{6}$/,
} as const;

export interface UserProfile {
  ownerId: string;
  displayName: string;
  defaultRatePerPm: number;
  initialized: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Kitchen {
  id: string;
  ownerId: string;
  name: string;
  colorHex: string;
  ratePerPm: number;
  sortOrder: number;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Recipient {
  id: string;
  ownerId: string;
  name: string;
  roleLabel: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  notes: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Allocation {
  id: string;
  ownerId: string;
  monthKey: string;
  kitchenId: string;
  recipientId: string;
  recipientName: string;
  percentage: number;
  sortOrder: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DailyEntry {
  id: string;
  ownerId: string;
  monthKey: string;
  date: string;
  kitchenId: string;
  pmCount: number;
  ratePerPm: number;
  totalAmount: number;
  note: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TransferLog {
  id: string;
  ownerId: string;
  monthKey: string;
  transferDate: string;
  recipientId: string;
  recipientName: string;
  kitchenScope: string; // 'all' or kitchenId
  entryType: TransferEntryType;
  amount: number;
  destinationBank: string;
  destinationAccount: string;
  destinationName: string;
  note: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface KoperasiIncome {
  id: string;
  ownerId: string;
  monthKey: string;
  date: string;
  kitchenId: string;
  amount: number;
  note: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface KoperasiOps {
  id: string;
  ownerId: string;
  monthKey: string;
  kitchenId: string;
  itemKey: string;
  name: string;
  calcType: KoperasiCalcType;
  value: number; // percentage (0-100) if 'percent', or Rupiah amount if 'fixed'
  note: string;
  sortOrder: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface KoperasiMaintenance {
  id: string;
  ownerId: string;
  monthKey: string;
  date: string; // YYYY-MM-DD or ''
  kitchenId: string;
  category: MaintenanceCategory;
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  total: number;
  sortOrder: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BgnFund {
  id: string;
  ownerId: string;
  monthKey: string;
  date: string; // YYYY-MM-DD
  kitchenId: string;
  description: string;
  amount: number;
  note: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RecipientSummary {
  recipient: Recipient;
  byKitchen: Record<
    string,
    {
      percentage: number;
      share: number;
      adjustmentAdd: number;
      adjustmentSub: number;
      transferred: number;
      remaining: number;
    }
  >;
  baseEntitlement: number;
  adjustmentAdd: number;
  adjustmentSub: number;
  netEntitlement: number;
  transferred: number;
  remaining: number;
  transferCount: number;
  carryover?: number;
  carryoverSourceMonth?: string;
  status: 'lunas' | 'sebagian' | 'belum' | 'lebih' | 'kosong';
}

export function sanitizeId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || `item_${Date.now()}`).slice(0, LIMITS.ID_MAX);
}

export function clampStr(val: string, max: number): string {
  return val.trim().slice(0, max);
}
