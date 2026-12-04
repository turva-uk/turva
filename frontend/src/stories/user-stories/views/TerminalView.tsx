/**
 * TerminalView
 *
 * A terminal made up for a user story: the commands somebody types and
 * what the computer prints back, as real text, so it can be read, copied
 * and checked for accessibility like the rest of the page. For the steps
 * of a story that happen at a command line, such as setting Turva up on a
 * server, which have no page to photograph.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it runs nothing. Its lines are sample text a story writes.
 */

import { Box } from "@mantine/core";
import classes from "./TerminalView.module.css";

/** One line of a terminal: a command typed at the prompt, or what came back. */
export type TerminalLine = { command: string } | { output: string };

/** What the prompt before each command says. */
export const PROMPT = "$";

type Props = {
  /** What the terminal is showing, for a screen reader: "Installing Turva" */
  label: string;
  /** The commands and their output, in order */
  lines: readonly TerminalLine[];
};

export default function TerminalView({ label, lines }: Props) {
  return (
    <Box component="pre" role="figure" className={classes.terminal} aria-label={label}>
      {lines.map((line, index) =>
        "command" in line ? (
          <span key={index} className={classes.line}>
            <span className={classes.prompt} aria-hidden="true">
              {`${PROMPT} `}
            </span>
            <span className={classes.command}>{line.command}</span>
          </span>
        ) : (
          <span key={index} className={classes.line}>
            {line.output}
          </span>
        ),
      )}
    </Box>
  );
}
