import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, KeyboardAvoidingView, Platform, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useI18n } from '../localization';
import { useTheme } from '../theme/ThemeProvider';
import { breakpointFor, contentMaxWidth, pagePadding, tileBasis } from '../utils/layout';
import { Icon, type AnyIcon } from './Icon';

/**
 * Page container used by every screen (including login and all forms).
 * Keyboard behavior: the content is wrapped in a KeyboardAvoidingView and a ScrollView so that when the keyboard opens the page
 * shrinks/scrolls, the focused field stays visible, and extra bottom padding lets the last field scroll above the keyboard.
 */
export function Screen({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const bp = breakpointFor(width); // wide windows: content is centred and capped (utils/layout.ts)
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={[styles.screen, { paddingBottom: 120, padding: pagePadding(bp), alignSelf: 'center', width: '100%', maxWidth: contentMaxWidth(bp) }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Card({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>{children}</View>;
}

export function AppButton({ title, onPress, loading, variant = 'primary', disabled, compact }: {
  title: string; onPress: () => void; loading?: boolean; variant?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; compact?: boolean;
}) {
  const { colors } = useTheme();
  const bg = variant === 'primary' ? colors.primary : variant === 'danger' ? colors.danger : 'transparent';
  const fg = variant === 'ghost' ? colors.primary : colors.onPrimary;
  const off = disabled || loading;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off }} disabled={off} onPress={onPress}
      style={({ pressed }) => [styles.btn, compact && styles.btnCompact, { backgroundColor: bg, opacity: off ? 0.6 : pressed ? 0.85 : 1, borderColor: colors.primary, borderWidth: variant === 'ghost' ? 1 : 0 }]}>
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[styles.btnText, compact && styles.btnTextCompact, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function TextField({ label, error, secure, refined, ...rest }: TextInputProps & { label: string; error?: string | null; secure?: boolean; refined?: boolean }) {
  const { colors } = useTheme();
  const { t, isRTL } = useI18n();
  const [hidden, setHidden] = useState(!!secure);
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={[styles.label, { color: colors.muted }]}>{label}</Text>
      <View style={[styles.inputWrap, refined && styles.inputWrapRefined, { borderColor: error ? colors.danger : refined && focused ? colors.primary : colors.border, backgroundColor: colors.card },
        refined && focused && !error ? { shadowColor: colors.primary, shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 0 }, elevation: 2 } : null]}>
        <TextInput {...rest} onFocus={(e) => { setFocused(true); rest.onFocus?.(e); }} onBlur={(e) => { setFocused(false); rest.onBlur?.(e); }} accessibilityLabel={label} secureTextEntry={secure ? hidden : false} placeholderTextColor={colors.muted}
          style={[styles.input, { color: colors.text, textAlign: isRTL ? 'right' : 'left' }]} autoCapitalize="none" autoCorrect={false} />
        {secure ? (
          <Pressable accessibilityRole="button" accessibilityLabel={hidden ? t.show : t.hide} onPress={() => setHidden((h) => !h)} hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ color: colors.primary, fontWeight: '600' }}>{hidden ? t.show : t.hide}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
    </View>
  );
}

/** Compact round icon action (44 px touch target) used instead of large buttons in lists. */
export function IconAction({ icon, label, onPress, tone = 'primary', disabled }: { icon: AnyIcon; label: string; onPress: () => void; tone?: 'primary' | 'danger'; disabled?: boolean }) {
  const { colors } = useTheme();
  const c = tone === 'danger' ? colors.danger : colors.primary;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} hitSlop={2}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c + '55', backgroundColor: c + '14', opacity: disabled ? 0.4 : pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={18} color={c} />
    </Pressable>
  );
}

export function Muted({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={{ color: colors.muted }}>{children}</Text>;
}

const styles = StyleSheet.create({
  screen: { padding: 20, gap: 16, flexGrow: 1 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 },
  btn: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnText: { fontSize: 16, fontWeight: '700' },
  btnCompact: { minHeight: 42, borderRadius: 10, paddingHorizontal: 14 },
  btnTextCompact: { fontSize: 15, fontWeight: '600' },
  label: { fontSize: 13, fontWeight: '600' },
  inputWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, minHeight: 48, gap: 8 },
  inputWrapRefined: { minHeight: 46, borderRadius: 10 },
  input: { flex: 1, fontSize: 16, paddingVertical: 10 },
});

export function ChipGroup({ options, value, onChange }: { options: { id: string; label: string }[]; value: string | null; onChange: (id: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => (
        <Pressable key={o.id} accessibilityRole="button" accessibilityState={{ selected: value === o.id }} onPress={() => onChange(o.id)}
          style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.primary, backgroundColor: value === o.id ? colors.primary : 'transparent' }}>
          <Text style={{ color: value === o.id ? colors.onPrimary : colors.primary, fontWeight: '600' }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function CheckRow({ checked, label, onToggle }: { checked: boolean; label: string; onToggle: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onToggle} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.primary, backgroundColor: checked ? colors.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {checked ? <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>✓</Text> : null}
      </View>
      <Text style={{ color: colors.text, flex: 1 }}>{label}</Text>
    </Pressable>
  );
}

/** Page title (+ optional one-line subtitle). The single title style used by every screen. */
export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 2 }}>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 22, fontWeight: '800' }}>{title}</Text>
      {subtitle ? <Text style={{ color: colors.muted, fontSize: 14 }}>{subtitle}</Text> : null}
    </View>
  );
}

/** Section label above a group of rows or cards. */
export function SectionLabel({ children }: { children: string }) {
  const { colors } = useTheme();
  return <Text accessibilityRole="header" style={{ color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' }}>{children}</Text>;
}

/** Settings-style row: tinted icon tile, title, one-line description, optional value and a chevron that mirrors in RTL. Minimum 56 px high, fully pressable. */
export function ListRow({ icon, title, subtitle, value, onPress, tone = 'primary', last }: { icon: AnyIcon; title: string; subtitle?: string; value?: string; onPress: () => void; tone?: 'primary' | 'danger'; last?: boolean }) {
  const { colors } = useTheme();
  const { isRTL } = useI18n();
  const c = tone === 'danger' ? colors.danger : colors.primary;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title} onPress={onPress}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: colors.border, opacity: pressed ? 0.7 : 1 }]}>
      <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c + '1A' }}><Icon name={icon} size={20} color={c} /></View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ color: tone === 'danger' ? colors.danger : colors.text, fontSize: 16, fontWeight: '600' }}>{title}</Text>
        {subtitle ? <Text style={{ color: colors.muted, fontSize: 13 }}>{subtitle}</Text> : null}
      </View>
      {value ? <Text style={{ color: colors.muted, fontSize: 14 }}>{value}</Text> : null}
      <Icon name="chevron" size={18} color={colors.muted} flip={isRTL} />
    </Pressable>
  );
}

/** Titled card that holds ListRows (the last row has no divider). */
export function ListGroup({ title, children }: { title?: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8 }}>
      {title ? <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700', paddingTop: 6, paddingBottom: 4 }}>{title}</Text> : null}
      {children}
    </View>
  );
}

/** KPI tile. `caption` is a small line under the value (for example "database fact"). Tile width follows the breakpoint so tiles stay readable. */
export function StatTile({ label, value, caption, tone }: { label: string; value: string | number; caption?: string; tone?: string }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ flexGrow: 1, flexBasis: tileBasis(breakpointFor(width)), minWidth: 130, backgroundColor: colors.card, borderRadius: 14, padding: 14, gap: 2, borderWidth: 1, borderColor: colors.border }}>
      <Text numberOfLines={2} style={{ color: colors.muted, fontSize: 13 }}>{label}</Text>
      <Text style={{ color: tone ?? colors.text, fontSize: 26, fontWeight: '800' }}>{value}</Text>
      {caption ? <Text style={{ color: colors.muted, fontSize: 11 }}>{caption}</Text> : null}
    </View>
  );
}

/** Inline success / error / info message (announced to screen readers). */
export function StateBanner({ kind, text }: { kind: 'success' | 'error' | 'info'; text: string }) {
  const { colors } = useTheme();
  const c = kind === 'success' ? colors.success : kind === 'error' ? colors.danger : colors.primary;
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ borderWidth: 1, borderColor: c + '66', backgroundColor: c + '14', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 }}>
      <Text style={{ color: kind === 'info' ? colors.text : c, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

/** Empty list / no data state. */
export function EmptyState({ title, body }: { title: string; body?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: 4, paddingVertical: 20 }}>
      <Text style={{ color: colors.text, fontWeight: '700', textAlign: 'center' }}>{title}</Text>
      {body ? <Text style={{ color: colors.muted, textAlign: 'center' }}>{body}</Text> : null}
    </View>
  );
}

/** Small rounded label (for example a duration or a status). */
export function Pill({ text, tone }: { text: string; tone?: string }) {
  const { colors } = useTheme();
  const c = tone ?? colors.primary;
  return <View style={{ alignSelf: 'flex-start', backgroundColor: c + '1A', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}><Text style={{ color: c, fontSize: 12, fontWeight: '700' }}>{text}</Text></View>;
}

/** Equal-width segmented choice (language, theme). One option is always selected. */
export function Segmented({ options, value, onChange }: { options: { id: string; label: string }[]; value: string; onChange: (id: string) => void }) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', backgroundColor: colors.bg, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 3, gap: 3 }}>
      {options.map((o) => {
        const on = value === o.id;
        return (
          <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => onChange(o.id)}
            style={{ flex: 1, minHeight: 40, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, backgroundColor: on ? colors.primary : 'transparent' }}>
            <Text numberOfLines={1} style={{ color: on ? colors.onPrimary : colors.text, fontWeight: on ? '700' : '500', fontSize: 14 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
