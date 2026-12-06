/**
 * Image Component
 *
 * A picture, at the full width of its container and in its own
 * proportions, inside a thin border with the theme's `md` corners, so a
 * picture with a white edge does not run into a white page.
 *
 * It wraps Mantine's `Image`. The alternative text is required, because a
 * picture with none is read out as its file name, or not at all
 * (WCAG 1.1.1). Pass `alt=""` only for a picture that says nothing the
 * words around it do not.
 *
 * @example
 * ```tsx
 * <Image src="/user-stories/sign-in.png" alt="Screenshot: Sign in" />
 * ```
 */

import { Image as MantineImage } from "@mantine/core";
import classes from "./Image.module.css";

export interface ImageProps {
  /** Where the picture is, such as a path beneath `public/` */
  src: string;
  /** What the picture shows, read out in its place */
  alt: string;
  /** An extra class, for the caller's own layout */
  className?: string;
  /** Called once the picture has loaded, so its size is known */
  onLoad?: () => void;
}

export default function Image({ src, alt, className, onLoad }: ImageProps) {
  const classNames = className ? `${classes.image} ${className}` : classes.image;

  return <MantineImage src={src} alt={alt} className={classNames} onLoad={onLoad} />;
}
