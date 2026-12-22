/**
 * GuideSources
 *
 * The foot of a guide: the NHS England pages it cites, each with its
 * publisher, the terms it may be reused under and when those terms were
 * checked, then the guide's version under its own heading.
 *
 * It is drawn from the guide's registry entry, never from its Markdown, so
 * a guide cannot leave its sources out.
 *
 * @example
 * ```tsx
 * <GuideSources guide={findGuide("create-a-safety-file")} />
 * ```
 */

import { Stack } from "@mantine/core";
import FormattedDate from "@/components/data";
import { BodyText, ExternalTextLink, Heading } from "@/components/typography";
import type { Guide, GuideSource } from "@/guides/registry";
import { fileNote } from "./fileNote";

/** What each licence lets a reader do with the source, in a few words. */
const LICENCE_TERMS: Readonly<Record<GuideSource["licence"], string>> = {
  "Open Government Licence v3.0": "Open Government Licence v3.0",
  "NHS England Information Standard terms": "an NHS England Information Standard",
};

type Props = {
  /** The guide whose sources these are */
  guide: Guide;
};

export default function GuideSources({ guide }: Props) {
  return (
    <Stack gap="md">
      <Heading>Sources</Heading>

      {guide.sources.map((source) => (
        <BodyText key={source.url}>
          <ExternalTextLink href={source.url}>
            {source.title}
            {source.file && fileNote(source.file)}
          </ExternalTextLink>
          . Published by {source.publisher}, {LICENCE_TERMS[source.licence]}. Terms checked{" "}
          <FormattedDate date={source.checked} format="long" />.
        </BodyText>
      ))}

      <Heading>Guide version</Heading>
      <BodyText>
        Version {guide.version}, reviewed <FormattedDate date={guide.reviewed} format="long" />.
      </BodyText>
    </Stack>
  );
}
