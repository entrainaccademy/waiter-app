// NexPOS Waiter Portal look (matches the web /waiter portal: slate neutrals + orange accent).
// Status is always conveyed by text as well as colour.
export const colors = {
  bg: '#F8FAFC', // slate-50
  surface: '#FFFFFF',
  border: '#E2E8F0', // slate-200
  text: '#0F172A', // slate-900
  textMuted: '#64748B', // slate-500
  primary: '#F97316', // orange-500
  primaryDark: '#C2410C', // orange-700
  primarySoft: '#FFF7ED', // orange-50
  primaryBorder: '#FED7AA', // orange-200
  danger: '#E11D48', // rose-600
  dangerSoft: '#FFF1F2',
  warn: '#B45309', // amber-700
  warnSoft: '#FEF3C7',
  success: '#047857', // emerald-700
  successSoft: '#D1FAE5',
  info: '#475569', // slate-600 (pending / confirmed)
  infoSoft: '#F1F5F9',
  billed: '#1D4ED8', // blue-700
  billedSoft: '#EFF6FF',
  neutral: '#475569',
  neutralSoft: '#F1F5F9',
  reserved: '#6B5B00',
  reservedSoft: '#F7F0C8',
  slate100: '#F1F5F9',
  slate300: '#CBD5E1',
  slate400: '#94A3B8',
  slate700: '#334155',
  emerald: '#059669',
  blue: '#2563EB',
};

export const toneColors = {
  success: { fg: colors.success, bg: colors.successSoft },
  warn: { fg: colors.warn, bg: colors.warnSoft },
  info: { fg: colors.info, bg: colors.infoSoft },
  danger: { fg: colors.danger, bg: colors.dangerSoft },
  billed: { fg: colors.billed, bg: colors.billedSoft },
  neutral: { fg: colors.neutral, bg: colors.neutralSoft },
  reserved: { fg: colors.reserved, bg: colors.reservedSoft },
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const radius = { sm: 4, md: 6, lg: 10 };
export const TOUCH = 48; // minimum touch target (dp)

export const font = {
  title: { fontSize: 22, fontWeight: '800', color: colors.text },
  h2: { fontSize: 18, fontWeight: '700', color: colors.text },
  body: { fontSize: 16, color: colors.text },
  small: { fontSize: 14, color: colors.textMuted },
  label: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
};
