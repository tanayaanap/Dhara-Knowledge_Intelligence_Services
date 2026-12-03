import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Body, Screen, SectionLabel } from '@/components/ui';
import { getStats } from '@/services/api';
import { useAuth } from '@/context/auth-context';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { useAppTheme } from '@/theme/use-app-theme';
import { SchemesNews } from '@/components/schemes-news';
import { WeatherPopup } from '@/components/weather-popup';

export default function Home() {
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const { t } = useLocale();
  const stats = useQuery({ queryKey: ['stats'], queryFn: getStats });

  const statItems = [
    [t('home.stats.users'), stats.data?.total ?? 0],
    [t('home.stats.crops'), stats.data?.crop ?? 0],
    [t('home.stats.disease'), stats.data?.disease ?? 0],
    [t('home.stats.fertilizer'), stats.data?.fertilizer ?? 0],
  ] as const;

  const features = [
    { title: t('home.cropTitle'), subtitle: t('home.cropBody'), href: '/crop' as const, icon: 'leaf-outline' as const, bg: colors.primary, fg: colors.surface },
    { title: t('home.scanTitle'), subtitle: t('home.scanBody'), href: '/crop' as const, icon: 'document-text-outline' as const, bg: colors.sun, fg: '#2D2619' },
    { title: t('home.aiTitle'), subtitle: t('home.aiBody'), href: '/ai' as const, icon: 'chatbubble-ellipses-outline' as const, bg: colors.accent, fg: colors.surface },
    { title: 'Expert consultation', subtitle: 'Chat with an agricultural expert', href: '/experts' as const, icon: 'chatbubbles-outline' as const, bg: colors.blue, fg: colors.surface },
  ];

  return (
    <Screen>
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.list}>
          <View style={[styles.hero, { backgroundColor: colors.primary }]}>
            <View style={[styles.heroOrb, styles.heroOrbLarge, { backgroundColor: colors.leaf }]} />
            <View style={[styles.heroOrb, styles.heroOrbSmall, { backgroundColor: colors.sun }]} />
            <Ionicons name="leaf" size={112} color="rgba(255,248,232,0.16)" style={styles.heroLeaf} />
            <View style={styles.heroBrand}>
              <View style={[styles.logo, { backgroundColor: colors.sun }]}>
                <Ionicons name="leaf" size={18} color={colors.ink} />
              </View>
              <Text style={[styles.brand, { color: colors.surface }]}>Dhara</Text>
              <View style={styles.fieldNote}>
                <Text style={styles.fieldNoteText}>FIELD NOTES</Text>
              </View>
            </View>
            <Text style={[styles.heroTitle, { color: colors.surface }]}>
              {user ? t('home.greeting', { name: user.name || 'farmer' }) : t('home.title')}
            </Text>
            <Text style={styles.heroSubtitle}>
              {user ? t('home.subtitleUser') : t('home.subtitleGuest')}
            </Text>
          </View>

          <WeatherPopup />

          <View style={styles.sectionHeading}>
            <SectionLabel>{t('home.tools')}</SectionLabel>
          </View>
          <View style={styles.featureGrid}>
            {features.map((item) => (
              <Link key={item.title} href={item.href} asChild>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.title}: ${item.subtitle}`}
                  style={StyleSheet.flatten([styles.featureTile, { backgroundColor: item.bg }])}
                >
                  <View style={styles.featureTop}>
                    <View style={styles.featureIcon}>
                      <Ionicons name={item.icon} size={22} color={item.fg} />
                    </View>
                    <Ionicons name="arrow-up-outline" size={19} color={item.fg} style={styles.featureArrow} />
                  </View>
                  <View style={styles.featureCopy}>
                    <Text style={[styles.featureTitle, { color: item.fg }]}>{item.title}</Text>
                    <Text style={[styles.featureSubtitle, { color: item.fg }]}>{item.subtitle}</Text>
                  </View>
                </Pressable>
              </Link>
            ))}
          </View>

          <View style={[styles.statsPanel, { backgroundColor: colors.ink }]}>
            {statItems.map(([label, value], i) => (
              <View
                key={label}
                style={[styles.statItem, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: 'rgba(255,248,232,0.24)' }]}
              >
                <Text style={[styles.statValue, { color: colors.sunSoft }]}>{value}</Text>
                <Text style={styles.statLabel} numberOfLines={2}>{label}</Text>
              </View>
            ))}
          </View>

          <SchemesNews />
          <Body muted>{t('home.comingSoon')}</Body>
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  list: { padding: spacing.lg, gap: spacing.lg },
  hero: { minHeight: 236, borderRadius: 32, padding: spacing.xl, overflow: 'hidden', justifyContent: 'center', gap: spacing.sm },
  heroOrb: { position: 'absolute', borderRadius: 999, opacity: 0.2 },
  heroOrbLarge: { width: 210, height: 210, top: -86, right: -44 },
  heroOrbSmall: { width: 96, height: 96, bottom: -48, right: 68, opacity: 0.18 },
  heroLeaf: { position: 'absolute', right: 12, bottom: -16, transform: [{ rotate: '-22deg' }] },
  heroBrand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  logo: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  brand: { fontFamily: typography.display, fontSize: 21 },
  fieldNote: { marginLeft: 'auto', borderColor: 'rgba(255,248,232,0.45)', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  fieldNoteText: { color: '#FFF8E8', fontFamily: typography.bodyBold, fontSize: 9, letterSpacing: 1.2 },
  heroTitle: { fontFamily: typography.display, fontSize: 34, lineHeight: 40, maxWidth: '92%' },
  heroSubtitle: { color: 'rgba(255,248,232,0.82)', fontFamily: typography.bodyFamily, fontSize: 14, lineHeight: 21, maxWidth: '88%' },
  sectionHeading: { marginTop: spacing.xs },
  featureGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  featureTile: { flexBasis: '47%', flexGrow: 1, minHeight: 164, borderRadius: 26, padding: spacing.md, justifyContent: 'space-between', overflow: 'hidden' },
  featureTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  featureIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  featureArrow: { transform: [{ rotate: '45deg' }] },
  featureCopy: { gap: 5 },
  featureTitle: { fontFamily: typography.bodyBold, fontSize: 16, lineHeight: 20 },
  featureSubtitle: { fontFamily: typography.bodyFamily, fontSize: 12, lineHeight: 17, opacity: 0.84 },
  statsPanel: { flexDirection: 'row', borderRadius: 26, paddingVertical: spacing.lg, paddingHorizontal: spacing.xs },
  statItem: { flex: 1, alignItems: 'center', paddingHorizontal: spacing.xs },
  statValue: { fontFamily: typography.display, fontSize: 23 },
  statLabel: { color: 'rgba(255,248,232,0.75)', fontFamily: typography.bodyFamily, fontSize: 10, marginTop: 3, textAlign: 'center' },
});