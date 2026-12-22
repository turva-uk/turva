import { SimpleGrid, Stack, useMantineTheme } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";

import ActionCard from "../components/action-card";
import { IconBook } from "../components/icons/appIcons";
import { Heading, PageHeader } from "../components/typography";
import { GUIDE_STANDARDS, guidePath, guidesFor, STANDARD_TITLES } from "../guides/registry";

/**
 * Guides: the guides for each standard under its name, a card for each,
 * two to a row on a wide screen, each opening the guide. A standard with
 * no guides yet is left out.
 */
export function GuidesPage() {
  const theme = useMantineTheme();
  const twoColumns = useMediaQuery(`(min-width: ${theme.breakpoints.md})`);

  return (
    <Stack gap="lg">
      <PageHeader title="Guides" />

      {GUIDE_STANDARDS.map((standard) => {
        const guides = guidesFor(standard);

        return guides.length === 0 ? null : (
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
        );
      })}
    </Stack>
  );
}
