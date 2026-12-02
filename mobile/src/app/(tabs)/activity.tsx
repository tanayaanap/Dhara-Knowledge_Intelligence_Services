import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Body, Screen } from '@/components/ui';
import { useLocale } from '@/i18n';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { useAppTheme } from '@/theme/use-app-theme';

export default function ActivityScreen() {
  const { colors } = useAppTheme();
  const { t } = useLocale();

  const items = [
    { title: t('activity.predictionsTitle'), body: t('activity.predictionsBody'), icon: 'hardware-chip-outline' as const, bg: colors.primarySoft, fg: colors.primary },
    { title: t('activity.diseaseTitle'), body: t('activity.diseaseBody'), icon: 'bug-outline' as const, bg: colors.accentSoft, fg: colors.danger },
    { title: t('activity.fertilizerTitle'), body: t('activity.fertilizerBody'), icon: 'flask-outline' as const, bg: colors.sunSoft, fg: colors.sun },
    { title: t('activity.missionTitle'), body: t('activity.missionBody'), icon: 'earth-outline' as const, bg: colors.blueSoft, fg: colors.blue },
  ];

  return (
    <Screen>
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.list}>
          <View style={[styles.banner, { backgroundColor: colors.blue }]}>
            <View style={[styles.bannerOrb, { backgroundColor: colors.sun }]} />
            <Ionicons name="leaf" size={76} color="rgba(255,248,232,0.18)" style={styles.bannerLeaf} />
            <Text style={styles.kicker}>{t('activity.about')}</Text>
            <Text style={styles.bannerTitle}>{t('activity.title')}</Text>
            <Text style={styles.bannerBody}>{t('activity.subtitle')}</Text>
          </View>

          <View style={styles.activityList}>
            {items.map((item, i) => (
              <View key={item.title} style={[styles.activityRow, { backgroundColor: item.bg }]}>
                <View style={[styles.activityIndex, { backgroundColor: item.fg }]}>
                  <Text style={[styles.indexText, { color: item.fg === colors.sun ? colors.ink : colors.surface }]}>0{i + 1}</Text>
                </View>
                <View style={{ flex: 1, gap: 5 }}>
                  <Text style={[styles.activityTitle, { color: colors.ink }]}>{item.title}</Text>
                  <Text style={[styles.activityBody, { color: colors.muted }]}>{item.body}</Text>
                </View>
                <Ionicons name={item.icon} size={24} color={item.fg} />
              </View>
            ))}
          </View>

          <Text style={[styles.footer, { color: colors.muted }]}>{t('activity.footer')}</Text>
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  list: { padding: spacing.lg, gap: spacing.lg },
  banner: { minHeight: 224, borderRadius: 32, padding: spacing.xl, overflow: 'hidden', justifyContent: 'flex-end', gap: spacing.sm },
  bannerOrb: { position: 'absolute', top: -50, right: -40, width: 170, height: 170, borderRadius: 85, opacity: 0.42 },
  bannerLeaf: { position: 'absolute', right: 12, bottom: 24, transform: [{ rotate: '24deg' }] },
  kicker: { color: '#FFF8E8', fontFamily: typography.bodyBold, fontSize: 11, letterSpacing: 1.1 },
  bannerTitle: { color: '#FFF8E8', fontFamily: typography.display, fontSize: 35, lineHeight: 40, maxWidth: '84%' },
  bannerBody: { color: 'rgba(255,248,232,0.82)', fontFamily: typography.bodyFamily, fontSize: 14, lineHeight: 21, maxWidth: '86%' },
  activityList: { gap: spacing.md },
  activityRow: { minHeight: 108, borderRadius: 24, padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  activityIndex: { width: 40, height: 40, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  indexText: { color: '#FFF8E8', fontFamily: typography.bodyBold, fontSize: 11 },
  activityTitle: { fontFamily: typography.displayMedium, fontSize: 19, lineHeight: 22 },
  activityBody: { fontFamily: typography.bodyFamily, fontSize: 12, lineHeight: 17 },
  footer: { textAlign: 'center', marginVertical: spacing.lg, fontFamily: typography.bodyFamily, fontSize: 12 },
});