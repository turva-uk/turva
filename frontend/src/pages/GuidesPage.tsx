import { SimpleGrid, Stack, useMantineTheme } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";

import { isMemberOrganisation, type OrganisationSummary } from "../api/types";
import { useApiResource } from "../api/useApiResource";
import ActionCard from "../components/action-card";
import { IconAlertCircle, IconBook } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { PageStateMessage } from "../components/page-message";
import { BodyText, Heading, PageHeader } from "../components/typography";
import { guidePath, guidesFor, standardsInUse, STANDARD_TITLES } from "../guides/registry";

/** What the page says when none of the person's organisations uses a standard with guides. */
export const NO_GUIDES =
  "There are no guides for you yet. Guides show for the standards your organisation uses.";

/**
 * Guides: the guides for each standard one of the person's organisations
 * uses, under the standard's name, a card for each, two to a row on a wide
 * screen. A standard with no guides yet is left out. A guide left out is
 * still open at its own address.
 */
export function GuidesPage() {
  const theme = useMantineTheme();
  const twoColumns = useMediaQuery(`(min-width: ${theme.breakpoints.md})`);
  const { data, error } = useApiResource<OrganisationSummary[]>("/organisations/");

  if (error) {
    return (
      <Stack gap="lg">
        <PageHeader title="Guides" />
        <PageStateMessage
          role="alert"
          icon={<IconAlertCircle />}
          colour="alert"
          title="Could not load your guides"
          description={error}
        />
      </Stack>
    );
  }
  if (!data) return <PageSpinner label="Loading the guides" />;

  const shown = standardsInUse(data.filter(isMemberOrganisation))
    .map((standard) => ({ standard, guides: guidesFor(standard) }))
    .filter(({ guides }) => guides.length > 0);

  return (
    <Stack gap="lg">
      <PageHeader title="Guides" />

      {shown.length === 0 && <BodyText>{NO_GUIDES}</BodyText>}

      {shown.map(({ standard, guides }) => (
        <Stack key={standard} gap="md">
          <Heading>{STANDARD_TITLES[standard]}</Heading>
          <SimpleGrid cols={twoColumns ? 2 : 1}>
            {guides.map((guide) => (
              <ActionCard
                key={guide.slug}
                icon={<IconBook />}
                title={guide.title}
                subtitle={guide.summary}
                buttonLabel="Read the guide"
                buttonUrl={guidePath(guide.slug)}
              />
            ))}
          </SimpleGrid>
        </Stack>
      ))}
    </Stack>
  );
}
