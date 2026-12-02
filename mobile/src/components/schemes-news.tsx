import { useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Body, Card, SectionLabel, Title } from '@/components/ui';
import { getSchemesNews } from '@/services/api';
import { useLocale } from '@/i18n';
import { useAppTheme } from '@/theme/use-app-theme';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';

const topics = [
  ['all', 'Latest'],
  ['pmkisan', 'PM-KISAN'],
  ['insurance', 'Crop insurance'],
  ['credit', 'Farm credit'],
  ['msp', 'MSP'],
  ['maharashtra', 'Maharashtra'],
] as const;

export function SchemesNews() {
  const [topic, setTopic] = useState('all');
  const { locale } = useLocale();
  const { colors } = useAppTheme();
  const news = useQuery({
    queryKey: ['schemes-news', topic, locale],
    queryFn: () => getSchemesNews(topic, locale),
    staleTime: 5 * 60_000,
  });
  const data = news.data?.success ? news.data : undefined;

  const openStory = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch (error) {
      console.error('Unable to open news link:', error);
      Alert.alert('Unable to open article', 'Please try opening this story again.');
    }
  };

  return (
    <Card>
      <SectionLabel>News and schemes</SectionLabel>
      <Title small>For your farm</Title>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.topics}>
        {topics.map(([key, label]) => {
          const selected = topic === key;
          return (
            <Pressable
              key={key}
              onPress={() => setTopic(key)}
              style={[styles.chip, { backgroundColor: selected ? colors.primary : colors.elevated }]}
            >
              <Text style={{ color: selected ? '#FFFFFF' : colors.text, fontFamily: typography.bodyBold, fontSize: 12 }}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {news.isLoading ? <Body muted>Loading latest agricultural news...</Body> : null}
      {news.isError || (news.data && !news.data.success) ? (
        <Body muted>{news.data?.error || 'News is unavailable. Try again later.'}</Body>
      ) : null}
      {data?.translated === false && locale !== 'en' ? (
        <Body muted>Showing original headlines because translation is unavailable.</Body>
      ) : null}
      {data?.overview ? <Body>{data.overview}</Body> : null}
      {data && data.items.length === 0 ? <Body muted>No recent headlines found for this topic.</Body> : null}
      {data?.items.map((item, index) => (
        <View
          key={`${item.link}-${index}`}
          style={[styles.story, { borderTopColor: colors.line }]}
        >
          {item.tag ? <Text style={[styles.tag, { color: colors.primary }]}>{item.tag}</Text> : null}
          <Pressable onPress={() => openStory(item.link)} accessibilityRole="link">
            <Text style={[styles.headline, { color: colors.text }]}>{item.title}</Text>
          </Pressable>
          <Text style={[styles.meta, { color: colors.muted }]}>
            {[item.source, item.date ? new Date(item.date).toLocaleDateString() : ''].filter(Boolean).join(' · ')}
          </Text>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  topics: { gap: spacing.xs, paddingVertical: spacing.sm },
  chip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: 999 },
  story: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm, gap: 4 },
  tag: { fontFamily: typography.bodyBold, fontSize: 11 },
  headline: { fontFamily: typography.displayMedium, fontSize: 17, lineHeight: 23 },
  meta: { fontFamily: typography.bodyFamily, fontSize: 11 },
});
