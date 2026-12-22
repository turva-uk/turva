/**
 * EmailFrame
 *
 * A rendered email in a sandboxed iframe, so the email's own styles cannot
 * leak into Storybook or the other way round. The frame grows to the
 * email's height, so it never scrolls inside.
 *
 * It can point at one of the email's links with the red highlight the user
 * stories use. A highlight cannot wrap an element inside a frame, so the
 * frame measures where the link sits in the render, and places the
 * highlight over the frame at that spot, again whenever the frame resizes.
 * For Storybook only.
 */

import { Box } from "@mantine/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { Highlight } from "@/components/highlight";
import type { HighlightBox } from "../user-stories/highlights";
import { boxInFrame, findLink } from "./frameBox";
import type { RenderedEmail } from "./renderedEmails";
import classes from "./Emails.module.css";

/** How wide to show the email: an inbox's reading pane, or a phone. */
export type EmailDevice = "desktop" | "phone";

/** A link in the email to highlight, found by its text. */
export interface EmailHighlight {
  /** The link's text, exactly: "Open your invitation" */
  link: string;
  /** A few words above the highlight: "Press this" */
  label: string;
}

interface Props {
  email: RenderedEmail;
  device?: EmailDevice;
  highlight?: EmailHighlight;
}

export default function EmailFrame({ email, device = "desktop", highlight }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(600);
  const [box, setBox] = useState<HighlightBox | null>(null);
  const link = highlight?.link;

  const measure = useCallback(() => {
    const element = frame.current;
    const doc = element?.contentDocument;

    if (!element || !doc?.body) return;

    setHeight(Math.ceil(doc.body.getBoundingClientRect().height));

    const target = link === undefined ? null : findLink(doc, link);

    setBox(
      target === null
        ? null
        : boxInFrame(
            target.getBoundingClientRect(),
            { width: element.offsetWidth, height: element.offsetHeight },
            element.clientLeft,
          ),
    );
  }, [link]);

  useEffect(() => {
    const element = frame.current;

    if (!element) return;

    const observer = new ResizeObserver(measure);
    observer.observe(element);

    return () => observer.disconnect();
  }, [measure]);

  return (
    <Box className={`${classes.holder} ${classes[device]}`}>
      <iframe
        ref={frame}
        title={email.subject}
        className={classes.frame}
        height={height}
        sandbox="allow-same-origin"
        srcDoc={email.html}
        onLoad={measure}
      />
      {highlight && box && <Highlight box={box} label={highlight.label} />}
    </Box>
  );
}
