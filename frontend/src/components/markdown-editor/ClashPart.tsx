/**
 * ClashPart Component
 *
 * A part of a document the person and somebody else both changed, in
 * different ways, while the person was editing it. The person decides it
 * before saving, with "Use newer", "Use mine" or "Edit": one decision for
 * this part alone, never a bulk one. Once decided, it says what was
 * decided, with "Change decision" to undo that one decision.
 *
 * A switch shows one view at a time, and always opens on "Changes":
 *
 * - **Changes** marks the words that differ: struck through where only the
 *   newer version has them, underlined where only the person's does, with
 *   words a screen reader says, so the line is never the only sign. A
 *   table is marked cell by cell. A locked part is shown whole, as the
 *   reader shows it, in each version.
 * - **Newer version** and **Your version** show each version whole.
 *
 * "Edit" opens the newer version's text to edit, with the person's version
 * above it, read-only.
 *
 * Built on `ChangeMark`. Drawn inside the document editor by its view.
 *
 * @example
 * ```tsx
 * <ClashPart
 *   decision="undecided"
 *   newer={[side("Two hazards remain open.")]}
 *   mine={[side("Three hazards remain open.")]}
 *   author={commit}
 *   onUseNewer={useNewer}
 *   onUseMine={useMine}
 *   onEdit={edit}
 *   onChangeDecision={undo}
 * />
 * ```
 */

import { Box, Button, SegmentedControl, Stack, VisuallyHidden } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { Fragment, useId, useMemo, useState, type ReactNode } from "react";

import type { SavedChange } from "@/api/types";
import { EditedTextPanel, TextPanel } from "@/components/text-panel";
import { BodyText, MarkdownView } from "@/components/typography";
import ChangeMark from "./ChangeMark";
import classes from "./ClashPart.module.css";
import { clashChanges, type ClashSide, type Segment } from "./clashChanges";
import { CLASH_LABELS, type Decision, OWN_CLASH_LABELS, savedAt } from "./conflictEditing";

/** Which of the clash's views is showing. */
type ClashView = "changes" | "newer" | "mine";

const VIEWS: { value: ClashView; label: string }[] = [
  { value: "changes", label: "Changes" },
  { value: "newer", label: "Newer version" },
  { value: "mine", label: "Your version" },
];

/** Narrower than this, in pixels, the switch's three views stack, so none is cut off. */
const NARROW_PART = 480;

export interface ClashPartProps {
  /** What the person has decided so far: "kept" uses theirs, "dropped" the newer version */
  decision: Decision;
  /** The newer version's parts. Empty when the other person deleted the part. */
  newer: readonly ClashSide[];
  /** The person's parts. Empty when they deleted the part. */
  mine: readonly ClashSide[];
  /** The save that last changed it, or null when Turva cannot say */
  author: SavedChange | null;
  /** Read-only: the clash is shown, and nothing is offered */
  readOnly?: boolean;
  onUseNewer: () => void;
  onUseMine: () => void;
  onEdit: () => void;
  onChangeDecision: () => void;
  /** The editor's copy of the newer version, while the person edits it */
  children?: ReactNode;
}

export default function ClashPart({
  decision,
  newer,
  mine,
  author,
  readOnly = false,
  onUseNewer,
  onUseMine,
  onEdit,
  onChangeDecision,
  children,
}: ClashPartProps) {
  // The part's own width, not the screen's: a clash sits inside the editor,
  // which may be narrow on a wide screen.
  const { ref: switchBox, width } = useElementSize();
  const narrow = width > 0 && width < NARROW_PART;
  // The view chosen, and the decision it was chosen under: a clash opened
  // again with Change decision opens on "Changes", as it did at first.
  const [chosen, setChosen] = useState<{ view: ClashView; under: Decision }>({
    view: "changes",
    under: decision,
  });

  // Every decision, and every Change decision, starts again on "Changes".
  if (chosen.under !== decision) setChosen({ view: "changes", under: decision });

  const view = chosen.under === decision ? chosen.view : "changes";
  const switchId = useId();
  const changes = useMemo(() => clashChanges(newer, mine), [newer, mine]);
  const marked = changes.some((change) => change.kind !== "whole");

  return (
    <ChangeMark
      tone={decision === "kept" || decision === "dropped" ? "decided" : "clash"}
      label={(author?.by_you ? OWN_CLASH_LABELS : CLASH_LABELS)[decision]}
      detail={
        <>
          <BodyText>
            <ByLine author={author} deletion={newer.length === 0} />
          </BodyText>
          {decision === "undecided" && view === "changes" && marked && (
            <BodyText>
              Struck through: only in the newer version. Underlined: only in your version.
            </BodyText>
          )}
          {decision === "undecided" && view === "newer" && newer.length === 0 && (
            <BodyText>The newer version deleted this part.</BodyText>
          )}
          {decision === "undecided" && view === "mine" && mine.length === 0 && (
            <BodyText>You deleted this part.</BodyText>
          )}
          {decision === "kept" && (
            <BodyText>
              Your version is used.{mine.length === 0 && " You deleted this part, so it goes."}
            </BodyText>
          )}
          {decision === "dropped" && (
            <BodyText>
              The newer version is used.
              {newer.length === 0 && " The newer version deleted this part, so it goes."}
            </BodyText>
          )}
        </>
      }
      views={
        decision === "undecided" && (
          <>
            <VisuallyHidden id={switchId}>Show</VisuallyHidden>
            <Box ref={switchBox}>
              <SegmentedControl
                aria-labelledby={switchId}
                data={VIEWS}
                value={view}
                fullWidth
                orientation={narrow ? "vertical" : "horizontal"}
                onChange={(value) => {
                  const picked = VIEWS.find((each) => each.value === value);

                  if (picked) setChosen({ view: picked.value, under: decision });
                }}
              />
            </Box>
          </>
        )
      }
      actions={
        readOnly ? undefined : decision === "undecided" ? (
          <>
            <Button variant="outline" size="sm" onClick={onUseNewer}>
              Use newer
            </Button>
            <Button variant="outline" size="sm" onClick={onUseMine}>
              Use mine
            </Button>
            <Button variant="outline" size="sm" onClick={onEdit}>
              Edit
            </Button>
          </>
        ) : (
          <Button variant="outline" size="sm" onClick={onChangeDecision}>
            Change decision
          </Button>
        )
      }
    >
      <Box contentEditable={false}>
        <Stack gap="xs">
          {decision === "undecided" && view === "changes" && <Changes changes={changes} />}
          {decision === "undecided" && view === "newer" && <Sides sides={newer} />}
          {decision === "undecided" && view === "mine" && <Sides sides={mine} />}
          {decision === "kept" && <Sides sides={mine} />}
          {decision === "dropped" && <Sides sides={newer} />}
          {decision === "edited" && (
            <TextPanel label="Your version" variant="filled">
              {mine.length > 0 ? (
                <Sides sides={mine} />
              ) : (
                <BodyText>You deleted this part.</BodyText>
              )}
            </TextPanel>
          )}
        </Stack>
      </Box>
      {decision === "edited" && <EditedTextPanel>{children}</EditedTextPanel>}
    </ChangeMark>
  );
}

/** "Changed by Joseph Okafor, 7 Dec 2026, 14:20", or what Turva can say instead. */
function ByLine({ author, deletion }: { author: SavedChange | null; deletion: boolean }) {
  const verb = deletion ? "Deleted" : "Changed";

  if (!author) return <>{verb} by somebody else since you opened it.</>;

  return (
    <>
      {verb} by {author.by_you ? "you elsewhere" : author.author_name},{" "}
      <time dateTime={author.committed_at}>{savedAt(author)}</time>, while you changed it
      {author.by_you ? " here" : " too"}.
    </>
  );
}

/** The "Changes" view: the words that differ, part by part. */
function Changes({ changes }: { changes: ReturnType<typeof clashChanges> }) {
  return (
    <Stack gap="xs">
      {changes.map((change, index) => {
        // Parts in a fixed order, never moved: the index is their name.
        if (change.kind === "words") {
          return (
            <Box key={index} className={classes.changes}>
              <BodyText preserveLines>
                <Marked segments={change.segments} />
              </BodyText>
            </Box>
          );
        }
        if (change.kind === "table") {
          return (
            <Box
              key={index}
              className={`${classes.scroll ?? ""} ${classes.changes ?? ""}`}
              // A wide table scrolls inside the part, reachable from the keyboard.
              tabIndex={0}
              role="region"
              aria-label="Changes to the table"
            >
              <table className={classes.table}>
                <thead>
                  <tr>
                    {change.header.map((cell, column) => (
                      <th key={column} scope="col">
                        <Marked segments={cell} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {change.rows.map((row, at) => (
                    <tr key={at}>
                      {row.map((cell, column) => (
                        <td key={column}>
                          <Marked segments={cell} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Box>
          );
        }

        return (
          <Stack key={index} gap="xs">
            <TextPanel label="Newer version" variant="filled">
              {change.newer ? (
                <Sides sides={[change.newer]} />
              ) : (
                <BodyText>Nothing: the newer version has no part here.</BodyText>
              )}
            </TextPanel>
            <TextPanel label="Your version" variant="outlined">
              {change.mine ? (
                <Sides sides={[change.mine]} />
              ) : (
                <BodyText>Nothing: your version has no part here.</BodyText>
              )}
            </TextPanel>
          </Stack>
        );
      })}
    </Stack>
  );
}

/** Words, with those only one version has marked, and said, as such. */
function Marked({ segments }: { segments: readonly Segment[] }) {
  return (
    <>
      {segments.map((segment, index) => (
        <Fragment key={index}>
          {segment.kind === "same" && segment.text}
          {segment.kind === "newer" && (
            <del>
              <VisuallyHidden component="span">Only in the newer version: </VisuallyHidden>
              {segment.text}
            </del>
          )}
          {segment.kind === "mine" && (
            <ins>
              <VisuallyHidden component="span">Only in your version: </VisuallyHidden>
              {segment.text}
            </ins>
          )}
        </Fragment>
      ))}
    </>
  );
}

/** One version's parts, as a reader sees them. Nothing, for a deleted part: the strip says so. */
function Sides({ sides }: { sides: readonly ClashSide[] }) {
  if (sides.length === 0) return null;

  return (
    <Stack gap="xs">
      {sides.map((side, index) => (
        // Parts in a fixed order, never moved: the index is their name.
        <MarkdownView key={index} source={side.text} tables />
      ))}
    </Stack>
  );
}
