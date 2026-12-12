import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, font, radius, space, toneColors, TOUCH } from '../theme/index.js';
import { orderStatusMeta } from '../domain/orders.js';

export function Button({ title, onPress, disabled, loading, variant = 'primary', style }) {
  const isPrimary = variant === 'primary';
  const isDanger = variant === 'danger';
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off }}
      onPress={off ? undefined : onPress}
      style={({ pressed }) => [
        styles.btn,
        isPrimary && styles.btnPrimary,
        isDanger && styles.btnDanger,
        !isPrimary && !isDanger && styles.btnGhost,
        off && styles.btnOff,
        pressed && !off && { opacity: 0.85 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={isPrimary || isDanger ? '#fff' : colors.primary} />
      ) : (
        <Text style={[styles.btnText, !isPrimary && !isDanger && { color: colors.primary }]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Badge({ label, tone = 'neutral' }) {
  const c = toneColors[tone] || toneColors.neutral;
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }]}>
      <Text style={[styles.badgeText, { color: c.fg }]}>{label}</Text>
    </View>
  );
}

export function StatusBadge({ status }) {
  const m = orderStatusMeta(status);
  return <Badge label={m.label} tone={m.tone} />;
}

export function Card({ children, style }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Centered({ children }) {
  return <View style={styles.centered}>{children}</View>;
}

export function EmptyState({ title, message, actionTitle, onAction }) {
  return (
    <Centered>
      <Text style={[font.h2, { textAlign: 'center' }]}>{title}</Text>
      {message ? <Text style={[font.small, { textAlign: 'center', marginTop: space.sm }]}>{message}</Text> : null}
      {actionTitle ? <Button title={actionTitle} onPress={onAction} variant="ghost" style={{ marginTop: space.lg, minWidth: 160 }} /> : null}
    </Centered>
  );
}

export function ErrorState({ message, onRetry }) {
  return <EmptyState title="Something went wrong" message={message} actionTitle={onRetry ? 'Retry' : undefined} onAction={onRetry} />;
}

export function Skeleton({ height = 72, style }) {
  return <View style={[{ height, backgroundColor: colors.neutralSoft, borderRadius: radius.md }, style]} />;
}

export function Notice({ tone = 'warn', children }) {
  const c = toneColors[tone] || toneColors.warn;
  return (
    <View style={[styles.notice, { backgroundColor: c.bg, borderColor: c.fg }]}>
      <Text style={{ color: c.fg, fontSize: 14, lineHeight: 20 }}>{children}</Text>
    </View>
  );
}

export function Row({ left, right, style }) {
  return (
    <View style={[{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, style]}>
      <Text style={font.small}>{left}</Text>
      <Text style={[font.body, { fontWeight: '600' }]}>{right}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { minHeight: TOUCH, borderRadius: radius.md, paddingHorizontal: space.lg, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: colors.primary },
  btnDanger: { backgroundColor: colors.danger },
  btnGhost: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary },
  btnOff: { opacity: 0.45 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, alignSelf: 'flex-start' },
  badgeText: { fontSize: 13, fontWeight: '600' },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  notice: { borderWidth: 1, borderRadius: radius.md, padding: space.md },
});
