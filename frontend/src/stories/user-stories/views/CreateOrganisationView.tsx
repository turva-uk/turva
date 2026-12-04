/**
 * CreateOrganisationView
 *
 * A view made up for the journey's user story 4, "An operator adds the
 * organisation": Turva's operator creating an organisation and naming its
 * first administrator. Turva has no page for this yet; an operator runs
 * the `provision_organisation` command instead, which is what the
 * screenshot run does behind the scenes.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it saves nothing. It is built only from shared components,
 * and its sample values are the ones the screenshot run provisions, so
 * story 5 follows on from it. Turva's real page for this, when
 * it comes, is other work.
 */

import { Stack } from "@mantine/core";
import ButtonPair from "@/components/button/ButtonPair";
import { EmailField, TextField } from "@/components/form";
import { BodyText, PageHeader } from "@/components/typography";

/** The organisation and first administrator the screenshot run provisions. */
const SAMPLE_ORGANISATION = {
  name: "Riverbank Health Federation",
  administrator: "a.patel@riverbank.example.nhs.uk",
} as const;

function doNothing(): void {}

export default function CreateOrganisationView() {
  return (
    <Stack>
      <PageHeader title="Create an organisation" />
      <BodyText>
        An organisation holds the people who work on its safety files. Its administrator invites
        members and appoints its Clinical Safety Officers. Nobody can work on its files until
        they are appointed.
      </BodyText>

      <TextField label="Organisation name" defaultValue={SAMPLE_ORGANISATION.name} />
      <EmailField
        label="First administrator's email address"
        description="They must already have a Turva account with a confirmed email address."
        defaultValue={SAMPLE_ORGANISATION.administrator}
      />

      {/* Both do nothing: the view is made up, and saves nothing. */}
      <ButtonPair
        acceptLabel="Create organisation"
        cancelLabel="Cancel"
        onAccept={doNothing}
        onCancel={doNothing}
      />
    </Stack>
  );
}
