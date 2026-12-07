/**
 * Subheading Component
 *
 * A heading one level below `Heading`: an h3, at the theme's h3 size, for
 * the parts inside a section or a card, such as the parts of one hazard
 * in a card titled with `Heading`. Being a real heading, a screen reader
 * user can move between the parts, which bold text alone does not allow.
 * Never the first heading under the page title: that is a `Heading`.
 */

import { Title } from "@mantine/core";
import type { ReactNode } from "react";

export interface SubheadingProps {
  children: ReactNode;
}

export default function Subheading({ children }: SubheadingProps) {
  return <Title order={3}>{children}</Title>;
}
