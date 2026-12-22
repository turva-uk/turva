import { Stack } from "@mantine/core";
import { useNavigate, useParams } from "react-router";

import { GuideSources } from "../components/guides";
import { usePageSublink } from "../components/navigation";
import { BodyText, MarkdownView, PageHeader } from "../components/typography";
import { guideBody } from "../guides/content";
import { findGuide } from "../guides/registry";

/**
 * One guide, at `/guides/<slug>`: its text, then its sources and its
 * version. The side bar shows it beneath "Guides".
 *
 * A link in the guide to a page of Turva opens in this tab. A link to
 * anywhere else, such as NHS England's site, opens in a new tab, so the
 * guide stays open beside it.
 */
export function GuidePage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const guide = findGuide(slug);
  const body = guide ? guideBody(guide.slug) : undefined;

  usePageSublink(
    guide ? { parent: "/guides", to: `/guides/${guide.slug}`, label: guide.title } : null,
  );

  if (!guide || body === undefined) {
    return <BodyText>That page does not exist.</BodyText>;
  }

  const openLink = (href: string) => {
    if (href.startsWith("/") && !href.startsWith("//")) {
      void navigate(href);
    } else {
      window.open(href, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <Stack gap="lg">
      <PageHeader title={guide.title} />
      <MarkdownView source={body} onLinkClick={openLink} />
      <GuideSources guide={guide} />
    </Stack>
  );
}
