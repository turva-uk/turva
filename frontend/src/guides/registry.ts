/**
 * Every guide Turva shows, with what a reader needs to trust it: its
 * version, when its wording was last checked against its sources, and the
 * NHS England pages it cites, each with the terms it may be reused under.
 *
 * A guide's text is the Markdown file named after its slug, in
 * `content/`. Its version is tied to that text by `contentHash`: changing
 * the words without raising `version` and the hash fails
 * `registry.test.ts`. Guides live in the app only. Nothing in a guide is
 * written into a safety file.
 */

/**
 * The terms an NHS England source may be reused under.
 *
 * NHS England's website content is under the Open Government Licence. Its
 * Information Standards, such as the DCB0160 specification, are not: they
 * may be copied and re-used, but not adapted without NHS England's consent,
 * so a guide quotes them word for word and never rewrites them.
 */
import type { Standard } from "@/api/types";

/** A standard a safety file is kept under, as Turva's API names it. */
export type GuideStandard = Standard;

/** Each standard's name, as the list of guides heads its guides. */
export const STANDARD_TITLES: Readonly<Record<GuideStandard, string>> = {
  DCB0160: "DCB0160 - deploying a system",
  DCB0129: "DCB0129 - manufacturing a system",
};

/** Every standard, in the order the list of guides shows them. */
export const GUIDE_STANDARDS: readonly GuideStandard[] = ["DCB0160", "DCB0129"];

export type SourceLicence =
  "Open Government Licence v3.0" | "NHS England Information Standard terms";

/** Every licence a source can carry, for checks. */
export const SOURCE_LICENCES: readonly SourceLicence[] = [
  "Open Government Licence v3.0",
  "NHS England Information Standard terms",
];

/**
 * A file a source's link saves rather than opens, such as a PDF the
 * publisher's server sends as a download.
 */
export interface SourceFile {
  format: "PDF";
  /** Its size, as the publisher's server gave it */
  bytes: number;
}

/** One page a guide cites. */
export interface GuideSource {
  /** The page or document's own title */
  title: string;
  /** Its address, always https */
  url: string;
  publisher: "NHS England";
  licence: SourceLicence;
  /** The day its reuse terms were last read, as YYYY-MM-DD */
  checked: string;
  /** Set when the link downloads a file, so the link can say so */
  file?: SourceFile;
}

/** One guide. */
export interface Guide {
  /** The guide's address under /guides, and its Markdown file's name */
  slug: string;
  /** Matches the file's opening heading */
  title: string;
  /** One sentence for the list of guides */
  summary: string;
  /**
   * The standards it is for. The list of guides shows it under each, so
   * a guide for a standard nobody uses can later be hidden with it.
   */
  standards: readonly [GuideStandard, ...GuideStandard[]];
  /** Raised by one on every change to the guide's wording */
  version: number;
  /** The day the wording was last checked against its sources, as YYYY-MM-DD */
  reviewed: string;
  /** At least one source */
  sources: readonly [GuideSource, ...GuideSource[]];
  /** The SHA-256 of the guide's Markdown file, as hex */
  contentHash: string;
}

const DCB0160_SPECIFICATION: GuideSource = {
  title:
    "DCB0160: Clinical Risk Management: its Application in the Deployment and Use of Health IT Systems, specification version 3.2",
  url: "https://digital.nhs.uk/binaries/content/assets/website-assets/data-and-information/information-standards/standards-and-collections/dcb0160/0160252018spec.pdf",
  publisher: "NHS England",
  licence: "NHS England Information Standard terms",
  checked: "2026-12-22",
  // NHS England's server sends it with `content-disposition: attachment`,
  // so a browser saves it rather than showing it.
  file: { format: "PDF", bytes: 512_567 },
};

const DCB0160_PAGE: GuideSource = {
  title:
    "DCB0160: Clinical Risk Management: its Application in the Deployment and Use of Health IT Systems",
  url: "https://digital.nhs.uk/data-and-information/information-standards/governance/latest-activity/standards-and-collections/dcb0160-clinical-risk-management-its-application-in-the-deployment-and-use-of-health-it-systems",
  publisher: "NHS England",
  licence: "Open Government Licence v3.0",
  checked: "2026-12-22",
};

/** Every guide, in the order the list of guides shows them. */
export const GUIDES = [
  {
    slug: "create-a-safety-file",
    title: "Create a safety file",
    summary:
      "Start the safety file for a system you are deploying, and what each field is for.",
    standards: ["DCB0160"],
    version: 2,
    reviewed: "2026-12-22",
    sources: [DCB0160_SPECIFICATION, DCB0160_PAGE],
    contentHash: "5ad4b21673700bc11aaa2487d39b1718406d135cb2c7174469ecfdbb7414772a",
  },
] as const satisfies readonly Guide[];

/** The slug of a guide that exists. */
export type GuideSlug = (typeof GUIDES)[number]["slug"];

/** The guide at *slug*, or nothing when there is none. */
export function findGuide(slug: string | undefined): Guide | undefined {
  return GUIDES.find((guide) => guide.slug === slug);
}

/**
 * The standards whose guides a person sees: those any of their
 * organisations uses, in Turva's order. None for someone in no
 * organisation.
 */
export function standardsInUse(
  organisations: readonly { standards: readonly GuideStandard[] }[],
): GuideStandard[] {
  return GUIDE_STANDARDS.filter((standard) =>
    organisations.some((organisation) => organisation.standards.includes(standard)),
  );
}

/** The guides for *standard*, in the order the list of guides shows them. */
export function guidesFor(standard: GuideStandard): readonly (typeof GUIDES)[number][] {
  return GUIDES.filter((guide) => guide.standards.some((each) => each === standard));
}

/** The address of a guide. Only a guide that exists can be named. */
export function guidePath(slug: GuideSlug): string {
  return `/guides/${slug}`;
}
