import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useI18n } from '../localization';
import { useTheme } from '../theme/ThemeProvider';

export function Screen({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    </SafeAreaView>
  );
}

export function Card({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>{children}</View>;
}

export function AppButton({ title, onPress, loading, variant = 'primary', disabled }: {
  title: string; onPress: () => void; loading?: boolean; variant?: 'primary' | 'ghost' | 'danger'; disabled?: boolean;
}) {
  const { colors } = useTheme();
  const bg = variant === 'primary' ? colors.primary : variant === 'danger' ? colors.danger : 'transparent';
  const fg = variant === 'ghost' ? colors.primary : colors.onPrimary;
  const off = disabled || loading;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off }} disabled={off} onPress={onPress}
      style={({ pressed }) => [styles.btn, { backgroundColor: bg, opacity: off ? 0.6 : pressed ? 0.85 : 1, borderColor: colors.primary, borderWidth: variant === 'ghost' ? 1 : 0 }]}>
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[styles.btnText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function TextField({ label, error, secure, ...rest }: TextInputProps & { label: string; error?: string | null; secure?: boolean }) {
  const { colors } = useTheme();
  const { t, isRTL } = useI18n();
  const [hidden, setHidden] = useState(!!secure);
  return (
    <View style={{ gap: 6 }}>
      <Text style={[styles.label, { color: colors.muted }]}>{label}</Text>
      <View style={[styles.inputWrap, { borderColor: error ? colors.danger : colors.border, backgroundColor: colors.card }]}>
        <TextInput {...rest} accessibilityLabel={label} secureTextEntry={secure ? hidden : false} placeholderTextColor={colors.muted}
          style={[styles.input, { color: colors.text, textAlign: isRTL ? 'right' : 'left' }]} autoCapitalize="none" autoCorrect={false} />
        {secure ? (
          <Pressable accessibilityRole="button" onPress={() => setHidden((h) => !h)} hitSlop={10}>
            <Text style={{ color: colors.primary, fontWeight: '600' }}>{hidden ? t.show : t.hide}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
    </View>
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
  label: { fontSize: 13, fontWeight: '600' },
  inputWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, minHeight: 48, gap: 8 },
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
