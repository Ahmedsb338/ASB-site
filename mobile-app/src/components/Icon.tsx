import React from 'react';
import { View, type ViewStyle } from 'react-native';
import type { IconName } from '../navigation/config';

export type AnyIcon = IconName | 'menu' | 'close' | 'logout' | 'globe' | 'contrast' | 'plus' | 'chevron' | 'check' | 'edit' | 'suspend' | 'trash' | 'search' | 'lock' | 'bell';

/**
 * Dependency-free icon set drawn with Views (no icon font or SVG library is installed in this project and none could be added offline).
 * Strokes use `color`; geometry is a 24-unit grid scaled to `size`. Directional icons flip in RTL via `flip`.
 * Replace with a vector icon library after the owner approves a dependency change.
 */
export function Icon({ name, size = 22, color, flip }: { name: AnyIcon; size?: number; color: string; flip?: boolean }) {
  const u = size / 24; const sw = Math.max(1.5, 2 * u);
  const box = (x: number, y: number, w: number, h: number, extra: ViewStyle = {}): ViewStyle => ({ position: 'absolute', left: x * u, top: y * u, width: w * u, height: h * u, ...extra });
  const line = (x: number, y: number, w: number, h: number, r = 1): ViewStyle => box(x, y, w, h, { backgroundColor: color, borderRadius: r * u });
  const ring = (x: number, y: number, w: number, h: number, r: number, extra: ViewStyle = {}): ViewStyle => box(x, y, w, h, { borderWidth: sw, borderColor: color, borderRadius: r * u, ...extra });
  const dot = (x: number, y: number, d: number): ViewStyle => box(x, y, d, d, { backgroundColor: color, borderRadius: d * u });
  const els: ViewStyle[] = (() => {
    switch (name) {
      case 'menu': return [line(3, 5, 18, 2), line(3, 11, 18, 2), line(3, 17, 18, 2)];
      case 'close': return [line(3, 11, 18, 2, 1), line(3, 11, 18, 2, 1)].map((s, i) => ({ ...s, transform: [{ rotate: i ? '-45deg' : '45deg' }] }));
      case 'plus': return [line(4, 11, 16, 2), line(11, 4, 2, 16)];
      case 'edit': return [line(4, 17, 16, 2), box(8, 2, 5, 14, { borderWidth: sw, borderColor: color, borderRadius: 1, transform: [{ rotate: '40deg' }] })];
      case 'suspend': return [ring(3, 3, 18, 18, 9), line(5, 11, 14, 2)].map((s, i) => (i ? { ...s, transform: [{ rotate: '-45deg' }] } : s));
      case 'trash': return [line(4, 5, 16, 2), line(9, 2, 6, 2), ring(6, 7, 12, 14, 2)];
      case 'lock': return [ring(5, 10, 14, 11, 3), ring(8, 2, 8, 10, 4, { borderBottomWidth: 0 }), dot(10.5, 14, 3)];
      case 'bell': return [ring(5, 3, 14, 14, 7, { borderBottomLeftRadius: 2 * u, borderBottomRightRadius: 2 * u }), line(3, 17, 18, 2), dot(10, 20, 4)];
      case 'search': return [ring(3, 3, 13, 13, 6.5), { ...line(14, 15, 8, 2), transform: [{ rotate: '45deg' }] }];
      case 'check': return [box(8, 4, 7, 14, { borderRightWidth: sw, borderBottomWidth: sw, borderColor: color, transform: [{ rotate: '40deg' }] })];
      case 'chevron': return [box(8, 6, 9, 9, { borderRightWidth: sw, borderTopWidth: sw, borderColor: color, transform: [{ rotate: '45deg' }] })];
      case 'home': case 'dashboard': return name === 'home'
        ? [box(5, 3, 14, 14, { borderLeftWidth: sw, borderTopWidth: sw, borderColor: color, transform: [{ rotate: '45deg' }, { scale: 0.6 }] }), ring(5, 11, 14, 10, 2)]
        : [ring(3, 3, 8, 8, 2), ring(13, 3, 8, 5, 2), ring(13, 10, 8, 11, 2), ring(3, 13, 8, 8, 2)];
      case 'people': return [ring(7, 3, 6, 6, 3), ring(3, 12, 14, 8, 4), ring(15, 5, 5, 5, 3), ring(17, 13, 5, 6, 3)];
      case 'user': return [ring(8, 3, 8, 8, 4), ring(4, 13, 16, 8, 6)];
      case 'pin': return [ring(5, 2, 14, 14, 7), dot(10, 7, 4), line(11, 15, 2, 7)];
      case 'store': return [ring(3, 9, 18, 12, 2), line(2, 4, 20, 5, 1), line(10, 14, 4, 7)];
      case 'clock': return [ring(3, 3, 18, 18, 9), line(11, 6, 2, 7), line(11, 11, 6, 2)];
      case 'calendar': return [ring(3, 5, 18, 16, 3), line(3, 9, 18, 2), line(7, 2, 2, 5), line(15, 2, 2, 5)];
      case 'upload': return [line(11, 4, 2, 12), box(7, 4, 8, 8, { borderLeftWidth: sw, borderTopWidth: sw, borderColor: color, transform: [{ rotate: '45deg' }, { scale: 0.7 }] }), line(4, 19, 16, 2)];
      case 'sliders': return [line(3, 6, 18, 2), line(3, 12, 18, 2), line(3, 18, 18, 2), dot(14, 4, 6), dot(6, 10, 6), dot(15, 16, 6)];
      case 'report': return [ring(5, 2, 14, 20, 3), line(8, 8, 8, 2), line(8, 12, 8, 2), line(8, 16, 5, 2)];
      case 'settings': return [ring(8, 8, 8, 8, 4), line(11, 1, 2, 5), line(11, 18, 2, 5), line(1, 11, 5, 2), line(18, 11, 5, 2)];
      case 'mail': return [ring(2, 5, 20, 14, 3), box(5, 5, 14, 8, { borderRightWidth: sw, borderBottomWidth: sw, borderColor: color, transform: [{ rotate: '45deg' }, { scale: 0.7 }] })];
      case 'userplus': return [ring(5, 3, 8, 8, 4), ring(1, 13, 16, 8, 6), line(18, 8, 5, 2), line(19.5, 6.5, 2, 5)];
      case 'logout': return [ring(3, 3, 11, 18, 2, { borderRightWidth: 0 }), line(10, 11, 12, 2), box(16, 7, 8, 8, { borderRightWidth: sw, borderTopWidth: sw, borderColor: color, transform: [{ rotate: '45deg' }, { scale: 0.6 }] })];
      case 'globe': return [ring(3, 3, 18, 18, 9), ring(8, 3, 8, 18, 4), line(3, 11, 18, 2)];
      case 'contrast': return [ring(3, 3, 18, 18, 9), box(3, 3, 9, 18, { backgroundColor: color, borderTopLeftRadius: 9 * u, borderBottomLeftRadius: 9 * u })];
      default: return [];
    }
  })();
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, transform: flip ? [{ scaleX: -1 }] : undefined }}>
      {els.map((s, i) => <View key={i} style={s} />)}
    </View>
  );
}
