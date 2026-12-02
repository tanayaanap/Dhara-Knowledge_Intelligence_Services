import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Body, Screen } from '@/components/ui';
import { CropBackButton } from '@/components/crop-back-button';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { useAppTheme } from '@/theme/use-app-theme';

export default function CropHub() {
  const { colors } = useAppTheme();
  const { t } = useLocale();

  const tools = [
    { title: t('cropHub.predictTitle'), subtitle: t('cropHub.predictBody'), href: '/crop/predict' as const, icon: 'leaf-outline' as const, bg: colors.primarySoft, fg: colors.primary },
    { title: t('cropHub.fertilizerTitle'), subtitle: t('cropHub.fertilizerBody'), href: '/crop/fertilizer' as const, icon: 'flask-outline' as const, bg: colors.sunSoft, fg: colors.sun },
    { title: t('cropHub.diseaseTitle'), subtitle: t('cropHub.diseaseBody'), href: '/crop/disease' as const, icon: 'bug-outline' as const, bg: colors.accentSoft, fg: colors.accent },
  ];

  return (
    <Screen>
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.list}>
          <CropBackButton href="/(tabs)" />
          <View style={[styles.banner, { backgroundColor: colors.ink }]}>
            <View style={[styles.bannerOrb, { backgroundColor: colors.leaf }]} />
            <View style={styles.bannerTop}>
              <View style={[styles.bannerIcon, { backgroundColor: colors.sun }]}>
                <Ionicons name="leaf" size={20} color={colors.ink} />
              </View>
              <Text style={styles.bannerLabel}>{t('cropHub.label')}</Text>
            </View>
            <Text style={styles.bannerTitle}>{t('cropHub.title')}</Text>
            <Text style={styles.bannerBody}>{t('cropHub.subtitle')}</Text>
          </View>

          <View style={styles.toolList}>
            {tools.map((item, index) => (
              <Link key={item.title} href={item.href} asChild>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.title}: ${item.subtitle}`}
                  style={StyleSheet.flatten([styles.toolTile, { backgroundColor: item.bg }])}
                >
                  <View style={[styles.toolIcon, { backgroundColor: 'rgba(255,255,255,0.65)' }]}>
                    <Ionicons name={item.icon} size={25} color={item.fg} />
                  </View>
                  <View style={styles.toolCopy}>
                    <Text style={[styles.toolNumber, { color: item.fg }]}>0{index + 1}</Text>
                    <Text style={[styles.toolTitle, { color: item.fg }]}>{item.title}</Text>
                    <Text style={[styles.toolSubtitle, { color: colors.ink }]}>{item.subtitle}</Text>
                  </View>
                  <View style={[styles.toolArrow, { backgroundColor: item.fg }]}>
                    <Ionicons name="arrow-forward" size={18} color={colors.surface} />
                  </View>
                </Pressable>
              </Link>
            ))}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  list: { padding: spacing.lg, gap: spacing.lg },
  banner: { minHeight: 224, overflow: 'hidden', borderRadius: 32, padding: spacing.xl, justifyContent: 'flex-end', gap: spacing.sm },
  bannerOrb: { position: 'absolute', width: 220, height: 220, borderRadius: 110, top: -118, right: -44, opacity: 0.26 },
  bannerTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
  bannerIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  bannerLabel: { color: '#F7F1E2', fontFamily: typography.bodyBold, fontSize: 11, letterSpacing: 1.1 },
  bannerTitle: { color: '#FBF5E9', fontFamily: typography.display, fontSize: 35, lineHeight: 41 },
  bannerBody: { color: 'rgba(251,245,233,0.76)', fontFamily: typography.bodyFamily, fontSize: 14, lineHeight: 21, maxWidth: '90%' },
  toolList: { gap: spacing.md },
  toolTile: { minHeight: 158, borderRadius: 26, padding: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  toolIcon: { width: 54, height: 54, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  toolCopy: { flex: 1, gap: 3 },
  toolNumber: { fontFamily: typography.bodyBold, fontSize: 10, letterSpacing: 1.2 },
  toolTitle: { fontFamily: typography.displayMedium, fontSize: 21, lineHeight: 25 },
  toolSubtitle: { fontFamily: typography.bodyFamily, fontSize: 12, lineHeight: 17, opacity: 0.78 },
  toolArrow: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});