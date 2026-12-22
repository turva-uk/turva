/**
 * GuideScreenshot
 *
 * A screenshot of Turva in a guide, with a red highlight round each thing
 * the guide asks the reader to read, press, type into or choose, labelled
 * by its action. The highlights appear once the picture has loaded, since
 * they sit by fractions of its size, and pressing one hides it for ten
 * seconds.
 *
 * The picture's alt text says what it shows, so a reader who cannot see it
 * still knows what it points at.
 *
 * Every label sits on a white patch, because a guide's pictures are taken
 * in light mode and a label laid straight over the page would cross its
 * text.
 *
 * @example
 * ```tsx
 * <GuideScreenshot
 *   image="guides/create-a-safety-file/02-system-name.png"
 *   alt="The create page, with the System name field highlighted"
 *   highlights={[{ box, action: "type" }]}
 * />
 * ```
 */

import { Box } from "@mantine/core";
import { useState } from "react";
import { Highlight, type HighlightAction, type HighlightBox } from "@/components/highlight";
import { Image } from "@/components/images";
import classes from "./GuideScreenshot.module.css";

type Props = {
  /** The picture beneath `public/`: "guides/<slug>/<name>.png" */
  image: string;
  /** What the picture shows */
  alt: string;
  /** Where each highlight sits, and what it asks, in order */
  highlights: readonly { box: HighlightBox; action: HighlightAction }[];
};

export default function GuideScreenshot({ image, alt, highlights }: Props) {
  const [loaded, setLoaded] = useState(false);

  return (
    <Box className={classes.picture} data-highlight-area>
      <Image
        src={`${import.meta.env.BASE_URL}${image}`}
        alt={alt}
        className={classes.screenshot}
        onLoad={() => setLoaded(true)}
      />
      {loaded &&
        highlights.map(({ box, action }, index) => (
          // A picture's highlights keep their order, and never move.
          <Highlight key={index} box={box} action={action} onWhite />
        ))}
    </Box>
  );
}
