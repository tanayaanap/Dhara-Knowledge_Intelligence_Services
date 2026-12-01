import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Body, Button, Card, SectionLabel, Title } from '@/components/ui';
import { getWeather } from '@/services/api';
import { useAuth } from '@/context/auth-context';
import { useAppTheme } from '@/theme/use-app-theme';
import { spacing } from '@/theme/spacing';

export function WeatherPopup() {
  const [visible, setVisible] = useState(false);
  const { user } = useAuth();
  const { colors } = useAppTheme();
  const weather = useQuery({
    queryKey: ['weather'],
    queryFn: getWeather,
    enabled: !!user,
    refetchInterval: 10 * 60_000,
  });
  const data = weather.data?.success ? weather.data : undefined;

  if (!user) return null;

  if (weather.isLoading) {
    return (
      <Card tight>
        <Body muted>Loading weather for your saved farm location...</Body>
      </Card>
    );
  }

  if (!data) {
    const needsLocation = weather.data?.reason === 'no_location' || weather.data?.reason === 'location_not_found';
    return (
      <Card tight>
        <SectionLabel>Local weather</SectionLabel>
        <Body muted>
          {needsLocation
            ? 'Add your village or city to your profile to see local weather.'
            : 'Weather is unavailable right now.'}
        </Body>
        {needsLocation ? (
          <Link href="/(tabs)/profile" asChild>
            <Button label="Set farm location" icon="location-outline" tone="outline" />
          </Link>
        ) : (
          <Button label="Try again" icon="refresh" tone="outline" onPress={() => weather.refetch()} />
        )}
      </Card>
    );
  }

  return (
    <>
      <Pressable onPress={() => setVisible(true)} accessibilityRole="button">
        <Card tight>
          <View style={styles.summary}>
            <Text style={styles.icon}>{data.icon}</Text>
            <View style={{ flex: 1 }}>
              <SectionLabel>{data.place || 'Farm weather'}</SectionLabel>
              <Text style={[styles.temperature, { color: colors.text }]}>
                {Math.round(data.temperature ?? 0)}°C · {data.condition}
              </Text>
              <Body muted>Tap for forecast and conditions</Body>
            </View>
            <Text style={[styles.chevron, { color: colors.primary }]}>›</Text>
          </View>
        </Card>
      </Pressable>

      <Modal visible={visible} transparent animationType="slide" onRequestClose={() => setVisible(false)}>
        <View style={styles.overlay}>
          <View style={[styles.modal, { backgroundColor: colors.background }]}>
            <ScrollView contentContainerStyle={styles.modalContent}>
              <View style={styles.summary}>
                <Text style={styles.icon}>{data.icon}</Text>
                <View style={{ flex: 1 }}>
                  <SectionLabel>{data.place || 'Farm weather'}</SectionLabel>
                  <Title>{Math.round(data.temperature ?? 0)}°C</Title>
                  <Body>{data.condition}</Body>
                </View>
              </View>
              <Body muted>
                Feels like {Math.round(data.feels_like ?? 0)}°C · Humidity {data.humidity}% · Wind {data.wind_kmh} km/h · Rain {data.rain_chance ?? 0}%
              </Body>
              <Body>Today: High {data.high}° · Low {data.low}°</Body>
              {data.forecast?.map((day) => (
                <View key={day.day} style={[styles.forecast, { borderTopColor: colors.line }]}>
                  <Text style={{ color: colors.text, flex: 1 }}>{day.day}</Text>
                  <Text style={{ color: colors.text }}>{day.icon} {day.high}° / {day.low}°</Text>
                </View>
              ))}
              <Body muted>
                {data.stale ? 'Showing last known weather data.' : `Updated ${data.fetched_at || ''}`}
              </Body>
              <Button label="Close" onPress={() => setVisible(false)} />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: { fontSize: 34 },
  temperature: { fontSize: 17, fontWeight: '700', marginVertical: 3 },
  chevron: { fontSize: 30, fontWeight: '300' },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000066' },
  modal: { maxHeight: '80%', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: spacing.lg },
  modalContent: { gap: spacing.md, paddingBottom: spacing.xl },
  forecast: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
});
