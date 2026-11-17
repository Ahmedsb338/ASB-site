import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { useTheme } from '../theme/ThemeProvider';

type Branding = { name?: string; name_ar?: string; logo_path?: string };

// Permanent ASB Workforce identity on top; company identity (name + logo) below it. The company never replaces the product logo.
export function BrandHeader({ lang }: { lang: 'ar' | 'en' }) {
  const { colors } = useTheme();
  const [b, setB] = useState<Branding>({});
  useEffect(() => {
    supabase.rpc('rpc_public_branding').then(({ data }) => { if (data) setB(data as Branding); });
  }, []);
  const companyName = lang === 'ar' ? b.name_ar || b.name : b.name || b.name_ar;
  const logoUrl = b.logo_path ? supabase.storage.from('company-branding').getPublicUrl(b.logo_path).data.publicUrl : null;
  return (
    <View style={styles.wrap} accessibilityRole="header">
      <Image source={require('../assets/asb-logo.webp')} style={styles.logo} accessibilityLabel="ASB Workforce" />
      <Text style={[styles.product, { color: colors.text }]}>ASB Workforce</Text>
      {companyName ? (
        <View style={styles.company}>
          {logoUrl ? <Image source={{ uri: logoUrl }} style={styles.companyLogo} accessibilityLabel={companyName} /> : null}
          <Text style={{ color: colors.muted, fontSize: 15, fontWeight: '600' }}>{companyName}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 8, paddingVertical: 8 },
  logo: { width: 84, height: 84, borderRadius: 20 },
  product: { fontSize: 22, fontWeight: '800' },
  company: { alignItems: 'center', gap: 6, marginTop: 4 },
  companyLogo: { width: 48, height: 48, borderRadius: 10, resizeMode: 'contain' },
});
