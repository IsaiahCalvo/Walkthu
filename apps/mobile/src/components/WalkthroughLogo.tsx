import * as React from 'react';
import { View, Text, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { G, Line, Circle } from 'react-native-svg';

/**
 * Walkthrough logo — mobile (Expo / React Native).
 *
 * Requires: react-native-svg (already in most Expo apps; else `npx expo install react-native-svg`).
 *
 * Unlike the web build, RN has no `currentColor`, so pass `color` explicitly
 * (wire it to your theme). `accent` defaults to the brand terracotta.
 *
 *   const { colors } = useTheme();
 *   <WalkthroughLogo color={colors.text} />            // symbol + wordmark
 *   <WalkthroughSymbol size={24} color={colors.text} /> // symbol only
 */

export interface WalkthroughSymbolProps {
  size?: number;
  color?: string;   // ink — wire to theme foreground
  accent?: string;  // active node — brand accent
}

export function WalkthroughSymbol({
  size = 28,
  color = '#1a1d26',
  accent = '#e07a5e',
}: WalkthroughSymbolProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 160 160" fill="none">
      <G stroke={color} strokeOpacity={0.14} strokeWidth={1.5}>
        <Line x1="40" y1="40" x2="120" y2="120" />
        <Line x1="120" y1="40" x2="40" y2="120" />
        <Line x1="80" y1="40" x2="80" y2="120" />
        <Line x1="40" y1="80" x2="120" y2="80" />
      </G>
      <G fill={color}>
        <Circle cx="40" cy="40" r="4" />
        <Circle cx="80" cy="40" r="4" />
        <Circle cx="120" cy="40" r="4" />
        <Circle cx="40" cy="80" r="4" />
        <Circle cx="120" cy="80" r="4" />
        <Circle cx="40" cy="120" r="4" />
        <Circle cx="80" cy="120" r="4" />
        <Circle cx="120" cy="120" r="4" />
      </G>
      <Circle cx="80" cy="80" r="14" fill="none" stroke={accent} strokeWidth="1.2" opacity={0.6} />
      <Circle cx="80" cy="80" r="7" fill={accent} />
    </Svg>
  );
}

export interface WalkthroughLogoProps extends WalkthroughSymbolProps {
  variant?: 'lockup' | 'symbol';
  style?: StyleProp<ViewStyle>;
  /** Font family for the wordmark; load Geist via expo-font and pass it here. */
  fontFamily?: string;
}

export function WalkthroughLogo({
  size = 28,
  color = '#1a1d26',
  accent = '#e07a5e',
  variant = 'lockup',
  style,
  fontFamily = 'Geist',
}: WalkthroughLogoProps) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: size * 0.36 }, style]}>
      <WalkthroughSymbol size={size} color={color} accent={accent} />
      {variant === 'lockup' && (
        <Text
          style={{
            color,
            fontWeight: '600',
            fontSize: size * 0.72,
            letterSpacing: -0.6,
            fontFamily,
          }}
        >
          Walkthrough
        </Text>
      )}
    </View>
  );
}

export default WalkthroughLogo;
