import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Href, Link } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { useAppTheme } from '@/theme/use-app-theme';

export function CropBackButton({ href }: { href: Href }) {
  const { colors } = useAppTheme();

  return (
    <Link href={href} asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Back"
        hitSlop={8}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: colors.surface, borderColor: colors.line, opacity: pressed ? 0.72 : 1 },
        ]}
      >
        <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="arrow-back" size={17} color={colors.primary} />
        </View>
        <Text style={[styles.label, { color: colors.text }]}>Back</Text>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  button: {
    alignSelf: 'flex-start',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderRadius: 999,
  },
  icon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: typography.bodyMedium, fontSize: 14, paddingRight: spacing.xs },
});
