import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, View } from 'react-native';
import { useI18n } from '../localization';

/**
 * Application loading indicator: the actual ASB Workforce logo with a slow, subtle pulse (opacity + scale, native driver).
 * Replaces the generic ActivityIndicator on screens whose loading UI the app controls. Honors the OS "reduce motion" setting
 * (static logo). It renders immediately (no artificial delay) and only animates transform/opacity, so there is no layout shift or flicker.
 * Spinners inside buttons are intentionally unchanged: the logo cannot fit in a button.
 */
export function AsbLoader({ size = 'large' }: { size?: 'large' | 'inline' }) {
  const { t } = useI18n();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled || reduce) return;
      loop = Animated.loop(Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]));
      loop.start();
    }).catch(() => undefined);
    return () => { cancelled = true; loop?.stop(); };
  }, [v]);
  const dim = size === 'large' ? 72 : 40;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t.loading} style={{ alignItems: 'center', justifyContent: 'center', padding: size === 'large' ? 0 : 12 }}>
      <Animated.View style={{ opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.04] }) }] }}>
        <Image source={require('../assets/asb-logo.webp')} style={{ width: dim, height: dim, borderRadius: dim * 0.24 }} accessibilityLabel="ASB Workforce" />
      </Animated.View>
    </View>
  );
}
