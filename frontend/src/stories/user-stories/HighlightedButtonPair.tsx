/**
 * HighlightedButtonPair
 *
 * The real ButtonPair, as a made-up view's form ends, with a red highlight
 * over its main button and the label above it. ButtonPair cannot wrap one
 * of its own buttons, so the highlight is laid over it instead: the pair is
 * measured once drawn, and again whenever it changes size, and the
 * highlight sits on the main button by fractions of the pair's box, as a
 * screenshot's highlight does.
 *
 * The pair has a wider gap than usual, so the highlight's border stays
 * clear of the Cancel button beside it.
 *
 * For Storybook only: it lives in src/stories/, which app code never
 * imports, and both buttons do nothing.
 */

import { Box } from "@mantine/core";
import { useLayoutEffect, useRef, useState } from "react";
import ButtonPair from "@/components/button/ButtonPair";
import { Highlight } from "@/components/highlight";
import classes from "./HighlightedButtonPair.module.css";
import { buttonBox, type HighlightBox } from "./highlights";

type Props = {
  /** The main button's words: "Leave it out" */
  acceptLabel: string;
  /** A few words above the highlight: "3. Press to leave it out" */
  label: string;
  /** Where the pair sits, as ButtonPair's own `justify` */
  justify?: "flex-end" | "center";
};

function doNothing(): void {}

export default function HighlightedButtonPair({ acceptLabel, label, justify }: Props) {
  const area = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<HighlightBox | null>(null);

  useLayoutEffect(() => {
    const element = area.current;

    if (!element) {
      return;
    }

    const measure = () => {
      const button = element.querySelector("button");
      setBox(
        button
          ? buttonBox(button.getBoundingClientRect(), element.getBoundingClientRect())
          : null,
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  return (
    <Box ref={area} pos="relative" mt="xl" className={classes.pair}>
      <ButtonPair
        acceptLabel={acceptLabel}
        onAccept={doNothing}
        onCancel={doNothing}
        justify={justify}
        mt={0}
      />
      {box && <Highlight box={box} label={label} />}
    </Box>
  );
}
