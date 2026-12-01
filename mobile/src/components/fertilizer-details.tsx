import { useQuery } from '@tanstack/react-query';
import { Body, Button, Card, SectionLabel, Title } from '@/components/ui';
import { getFertilizerDetails } from '@/services/api';
import { useLocale } from '@/i18n';

const detailSections = [
  ['composition', 'Composition'],
  ['nutrients_supplied', 'Nutrients supplied'],
  ['best_time', 'Best time to apply'],
  ['storage', 'Storage'],
] as const;

const listSections = [
  ['how_to_apply', 'How to apply'],
  ['benefits', 'Benefits'],
  ['precautions', 'Precautions'],
  ['suitable_crops', 'Suitable crops'],
  ['alternatives', 'Alternatives'],
] as const;

export function FertilizerDetails({ fertilizer }: { fertilizer: string }) {
  const { locale } = useLocale();
  const detailsQuery = useQuery({
    queryKey: ['fertilizer-details', fertilizer, locale],
    queryFn: () => getFertilizerDetails(fertilizer, locale),
    enabled: !!fertilizer,
    staleTime: Infinity,
    retry: false,
  });
  const details = detailsQuery.data?.success ? detailsQuery.data.details : undefined;

  return (
    <Card>
      <SectionLabel>AI fertilizer information</SectionLabel>
      <Title small>About {fertilizer}</Title>
      {detailsQuery.isLoading ? <Body muted>Getting fertilizer information...</Body> : null}
      {!detailsQuery.isLoading && !details ? (
        <>
          <Body muted>{detailsQuery.data?.error || 'Fertilizer details are unavailable right now.'}</Body>
          <Button label="Try again" tone="outline" onPress={() => detailsQuery.refetch()} />
        </>
      ) : null}
      {details ? (
        <>
          {details.overview ? <Body>{details.overview}</Body> : null}
          {detailSections.map(([key, title]) => {
            const value = details[key];
            return value ? (
              <Body key={key}>{`${title}: ${value}`}</Body>
            ) : null;
          })}
          {listSections.map(([key, title]) => {
            const items = details[key];
            return items.length ? (
              <Body key={key}>{`${title}:\n${items.map((item) => `• ${item}`).join('\n')}`}</Body>
            ) : null;
          })}
          <Body muted>
            {detailsQuery.data?.source === 'offline'
              ? 'General information. Confirm application rates with your local agriculture officer or KVK.'
              : 'AI-generated guidance. Confirm application rates with your local agriculture officer or KVK.'}
          </Body>
        </>
      ) : null}
    </Card>
  );
}
