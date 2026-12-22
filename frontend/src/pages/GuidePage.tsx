import { Stack } from "@mantine/core";
import { useNavigate, useParams } from "react-router";

import { GuideScreenshot, GuideSources } from "../components/guides";
import { usePageSublink } from "../components/navigation";
import { BodyText, MarkdownView, PageHeader } from "../components/typography";
import { guideBlocks, guideBody } from "../guides/content";
import { guideHighlights } from "../guides/highlights";
import { findGuide } from "../guides/registry";

/**
 * One guide, at `/guides/<slug>`: its text and screenshots, then its
 * sources and its version. The side bar shows it
 * beneath "Guides". Each screenshot carries the highlights the screenshot
 * run recorded for it.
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
      {guideBlocks(body).map((block, index) =>
        block.kind === "screenshot" ? (
          <GuideScreenshot
            key={block.image}
            image={block.image}
            alt={block.alt}
            highlights={guideHighlights(block.image)}
          />
        ) : (
          // The text between two screenshots never moves.
          <MarkdownView key={`text-${index}`} source={block.markdown} onLinkClick={openLink} />
        ),
      )}
      <GuideSources guide={guide} />
    </Stack>
  );
}
