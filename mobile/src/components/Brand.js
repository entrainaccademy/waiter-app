import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Ellipse, Path } from 'react-native-svg';
import { colors } from '../theme/index.js';

// "NexPOS" wordmark exactly as the web portal: slate "Nex" + orange "POS".
export function Logo({ size = 22 }) {
  return (
    <Text style={{ fontSize: size, fontWeight: '900', letterSpacing: -0.5, color: colors.text }}>
      Nex<Text style={{ color: colors.primary }}>POS</Text>
    </Text>
  );
}

// Bistro table with two chairs - same SVG paths and palette as the web TableIcon.
export function TableIcon({ status = 'available', selected = false, width = 36, height = 24 }) {
  const p = selected
    ? { top: '#f97316', rim: '#c2410c', leg: '#c2410c', chair: '#ea580c' }
    : status === 'occupied'
    ? { top: '#fb923c', rim: '#c2410c', leg: '#c2410c', chair: '#f97316' }
    : status === 'billed'
    ? { top: '#3b82f6', rim: '#1d4ed8', leg: '#1d4ed8', chair: '#2563eb' }
    : { top: '#64748b', rim: '#475569', leg: '#475569', chair: '#64748b' };
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height} viewBox="0 0 64 40" fill="none">
        <Path d="M9 14l1.5 11h7l-.5 9M10.5 25l-.5 9M18 25l1 7" stroke={p.chair} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M9.5 23.5h8.5v3h-8.5z" fill={p.chair} />
        <Path d="M55 14l-1.5 11h-7l.5 9M53.5 25l.5 9M46 25l-1 7" stroke={p.chair} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M46 23.5h8.5v3H46z" fill={p.chair} />
        <Path d="M22 19v13M32 20v14M42 19v13" stroke={p.leg} strokeWidth={2.4} strokeLinecap="round" />
        <Ellipse cx={32} cy={15.5} rx={16} ry={5.8} fill={p.rim} />
        <Ellipse cx={32} cy={14.5} rx={15.5} ry={5.2} fill={p.top} />
      </Svg>
    </View>
  );
}

// Bottom-bar icons (outline, 24px viewBox, heroicons-style like the web portal).
const TAB_PATHS = {
  Home: ['M3 12l9-9 9 9', 'M5 10v10a1 1 0 001 1h4v-6h4v6h4a1 1 0 001-1V10'],
  Tables: ['M4 7h16', 'M6 7v12', 'M18 7v12', 'M3 7l1.5-3h15L21 7', 'M9 19v-5h6v5'],
  Orders: ['M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2', 'M9 5a2 2 0 012-2h2a2 2 0 012 2v0a2 2 0 01-2 2h-2a2 2 0 01-2-2z', 'M9 12h6', 'M9 16h6'],
  Profile: ['M16 7a4 4 0 11-8 0 4 4 0 018 0z', 'M12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z'],
};

export function TabIcon({ name, color, size = 24 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {(TAB_PATHS[name] || []).map((d) => (
        <Path key={d} d={d} stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

// Round refresh button (same icon as the web portal header).
export function RefreshIcon({ color = '#475569', size = 18 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
