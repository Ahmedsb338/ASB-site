// Minimal react-dom implementation of the react-native APIs used by the ASB screens. LAYOUT CHECK ONLY: it approximates React Native (flexbox defaults, logical start/end,
// direction) in Chromium; it is NOT the React Native runtime and proves nothing about devices, gestures, keyboard or native behavior.
import React, { useEffect, useState } from 'react';

declare const window: any;
const NO_PX = new Set(['flex', 'flexGrow', 'flexShrink', 'opacity', 'fontWeight', 'zIndex', 'aspectRatio', 'lineHeightUnitless']);
const g = () => (typeof window !== 'undefined' ? window.__H ?? {} : {});

function resolve(v: any): any { if (v && typeof v === 'object' && v.__interp) return v.out[v.out.length - 1]; if (v && typeof v === 'object' && v.__value !== undefined) return v.__value; return v; }
export function flatten(style: any): Record<string, any> {
  if (!style) return {};
  if (Array.isArray(style)) return style.reduce((a, s) => ({ ...a, ...flatten(s) }), {});
  return style;
}
function css(style: any): React.CSSProperties {
  const s = flatten(style); const o: any = {};
  const px = (k: string, v: any) => (typeof v === 'number' && !NO_PX.has(k) ? `${v}px` : v);
  for (const [k0, v0] of Object.entries(s)) {
    const v = resolve(v0); if (v === undefined || v === null) continue;
    switch (k0) {
      case 'paddingHorizontal': o.paddingLeft = o.paddingRight = px(k0, v); break;
      case 'paddingVertical': o.paddingTop = o.paddingBottom = px(k0, v); break;
      case 'marginHorizontal': o.marginLeft = o.marginRight = px(k0, v); break;
      case 'marginVertical': o.marginTop = o.marginBottom = px(k0, v); break;
      case 'marginStart': o.marginInlineStart = px(k0, v); break;
      case 'marginEnd': o.marginInlineEnd = px(k0, v); break;
      case 'paddingStart': o.paddingInlineStart = px(k0, v); break;
      case 'paddingEnd': o.paddingInlineEnd = px(k0, v); break;
      case 'start': o.insetInlineStart = px(k0, v); break;
      case 'end': o.insetInlineEnd = px(k0, v); break;
      case 'flex': o.flex = typeof v === 'number' ? `${v} ${v > 0 ? 1 : 0} 0px` : v; break;
      case 'textDecorationLine': o.textDecorationLine = v; break;
      case 'resizeMode': o.objectFit = v === 'cover' ? 'cover' : 'contain'; break;
      case 'transform': o.transform = (v as any[]).map((t) => Object.entries(t).map(([n, a]) => `${n}(${typeof a === 'number' && n.startsWith('translate') ? a + 'px' : resolve(a)})`).join(' ')).join(' '); break;
      case 'shadowColor': case 'shadowOpacity': case 'shadowRadius': case 'shadowOffset': case 'elevation': case 'textAlignVertical': case 'writingDirection': break;
      default: o[k0] = px(k0, v);
    }
  }
  for (const k of ['borderWidth', 'borderTopWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRightWidth']) if (o[k] !== undefined && !o.borderStyle) o.borderStyle = 'solid';
  return o;
}
const base: React.CSSProperties = { display: 'flex', flexDirection: 'column', boxSizing: 'border-box', position: 'relative', minWidth: 0, minHeight: 0, flexShrink: 0, alignItems: 'stretch', alignContent: 'flex-start', borderWidth: 0, borderStyle: 'solid' };

export const StyleSheet = { create: <T,>(s: T) => s, flatten, hairlineWidth: 1, absoluteFill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as any };
export const Platform = { OS: 'android', select: (o: any) => o.android ?? o.default };
export const I18nManager = { get isRTL() { return g().lang === 'ar'; }, allowRTL() {}, forceRTL() {} };
export const DevSettings = { reload() {} };
export const Alert = { alert: (..._a: any[]) => {} };
export const Share = { share: async () => ({}) };
export const Linking = { openURL: async () => {} };
export const Keyboard = { addListener: () => ({ remove() {} }) };
export const BackHandler = { addEventListener: () => ({ remove() {} }) };
export const AccessibilityInfo = { isReduceMotionEnabled: async () => true };
export const Easing = { inOut: () => 0, ease: 0 };
export const useColorScheme = () => g().theme ?? 'light';
export const useWindowDimensions = () => ({ width: typeof window !== 'undefined' ? window.innerWidth : 360, height: typeof window !== 'undefined' ? window.innerHeight : 800, scale: 1, fontScale: 1 });

class Val { __value = 0; constructor(v: number) { this.__value = v; } interpolate(c: any) { return { __interp: true, out: c.outputRange }; } setValue(v: number) { this.__value = v; } }
const anim = (cb?: any) => ({ start: (done?: any) => { done?.(); cb?.(); }, stop() {} });
export const Animated = { Value: Val, timing: () => anim(), sequence: () => anim(), loop: () => anim(), View: (p: any) => <View {...p} /> };

function domProps(p: any) {
  const o: any = {};
  if (p.accessibilityLabel) o['aria-label'] = p.accessibilityLabel;
  if (p.accessibilityRole) o.role = p.accessibilityRole === 'header' ? 'heading' : p.accessibilityRole;
  if (p.testID) o['data-testid'] = p.testID;
  return o;
}
export const View = React.forwardRef<any, any>(function View({ style, children, pointerEvents, ...p }, ref) { return <div ref={ref} {...domProps(p)} style={{ ...base, ...css(style) }}>{children}</div>; });
export const SafeAreaView = View; export const KeyboardAvoidingView = View;
export const Text = ({ style, children, numberOfLines, ...p }: any) => (
  <div {...domProps(p)} style={{ ...base, display: 'block', flexShrink: 1, whiteSpace: 'pre-wrap', margin: 0, ...(numberOfLines ? { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: numberOfLines === 1 ? 'nowrap' : 'pre-wrap' } : {}), ...css(style) }}>{children}</div>
);
export const Image = ({ source, style, ...p }: any) => <img alt={p.accessibilityLabel ?? ''} src={typeof source === 'string' ? source : source?.uri ?? source?.default} style={{ ...base, display: 'block', ...css(style) }} />;
export const Pressable = ({ style, children, onPress, disabled, ...p }: any) => {
  const st = typeof style === 'function' ? style({ pressed: false }) : style;
  return <div {...domProps(p)} tabIndex={disabled ? -1 : 0} onClick={disabled ? undefined : onPress} style={{ ...base, cursor: disabled ? 'default' : 'pointer', ...css(st) }}>{typeof children === 'function' ? children({ pressed: false }) : children}</div>;
};
export const ScrollView = ({ style, contentContainerStyle, children }: any) => (
  <div style={{ ...base, flex: '1 1 0px', overflowY: 'auto', ...css(style) }}><div style={{ ...base, flexGrow: 1, ...css(contentContainerStyle) }}>{children}</div></div>
);
export const TextInput = ({ style, value, onChangeText, placeholder, secureTextEntry, multiline, editable, onFocus, onBlur, maxLength, ...p }: any) => {
  const common: any = { 'aria-label': p.accessibilityLabel, value: value ?? '', placeholder, readOnly: editable === false, maxLength, onFocus, onBlur, onChange: (e: any) => onChangeText?.(e.target.value), style: { ...base, font: 'inherit', outline: 'none', border: 'none', background: 'transparent', padding: 0, ...css(style) } };
  return multiline ? <textarea {...common} /> : <input type={secureTextEntry ? 'password' : 'text'} {...common} />;
};
export const Switch = ({ value, onValueChange, trackColor, disabled }: any) => (
  <div role="switch" aria-checked={!!value} onClick={disabled ? undefined : () => onValueChange?.(!value)} style={{ ...base, width: 46, height: 26, borderRadius: 13, background: value ? trackColor?.true ?? '#2D59EE' : '#94a3b8', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
    <div style={{ ...base, position: 'absolute', top: 3, insetInlineStart: value ? 23 : 3, width: 20, height: 20, borderRadius: 10, background: '#fff' }} />
  </div>
);
export const ActivityIndicator = ({ color }: any) => <div style={{ width: 20, height: 20, borderRadius: 10, border: `2px solid ${color ?? '#888'}`, borderTopColor: 'transparent' }} />;
export const Modal = ({ children, visible }: any) => (visible ? <div>{children}</div> : null);
export default { View, Text, StyleSheet, Platform };
