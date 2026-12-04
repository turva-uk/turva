/**
 * The highlight a user story step draws over its screenshot, on its own,
 * over real screenshots and the boxes the screenshot run recorded for them.
 * Hover over it for its tooltip, and press it to hide it for ten seconds.
 */

import { Box } from "@mantine/core";
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Image } from "@/components/images";
import Highlight from "./Highlight";
import { highlightBoxes } from "./highlights";

/** The invitation modal, with "Send membership invitation" recorded. */
const INVITE = "user-stories/cso-adds-a-colleague/06-invite-a-colleague.png";

/** The organisation's page, with the small "Invite a member" button recorded. */
const INVITE_A_MEMBER = "user-stories/cso-adds-a-colleague/05-press-invite-a-member.png";

type Props = {
  /** The screenshot, beneath `public/` */
  image: string;
  /** The label above the highlight, if any */
  label?: string;
};

/** A screenshot with its recorded highlight over it, as a step shows it. */
function OnScreenshot({ image, label }: Props) {
  const [box] = highlightBoxes(image);
  const [loaded, setLoaded] = useState(false);

  return (
    <Box pos="relative" maw="80rem" style={{ containerType: "inline-size" }}>
      <Image
        src={`${import.meta.env.BASE_URL}${image}`}
        alt="Screenshot: an example step"
        onLoad={() => setLoaded(true)}
      />
      {/* Shown once the picture has loaded, as a step shows it. */}
      {loaded && box && <Highlight box={box} label={label} />}
    </Box>
  );
}

const meta: Meta<typeof OnScreenshot> = {
  title: "User stories tools/Highlight",
  component: OnScreenshot,
  parameters: { layout: "padded" },
  args: { image: INVITE },
};

export default meta;
type Story = StoryObj<typeof OnScreenshot>;

/** A short label above the element to press. */
export const WithALabel: Story = {
  args: { label: "Press this" },
};

/** The red card alone, when the caption says what to look at. */
export const WithoutALabel: Story = {};

/** A label longer than the card spills evenly over both sides. */
export const LongerThanTheCard: Story = {
  args: { label: "Press this once the email address is right" },
};

/** A label wider than the picture wraps, and stays on the picture. */
export const WiderThanThePicture: Story = {
  args: {
    label:
      "Press this once the email address is right. Turva emails the colleague a link, and the invitation offers membership of the organisation only, with no access to any safety file until they are named on its team.",
  },
};

/** Near the picture's edge, the label slides in to stay on it. */
export const NearTheEdge: Story = {
  args: { image: INVITE_A_MEMBER, label: "Press this to invite a member" },
};
