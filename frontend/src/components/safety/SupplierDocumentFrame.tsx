/**
 * SupplierDocumentFrame Component
 *
 * The supplier's whole Word document, as Turva read it, in a framed panel
 * with its own scroll bar under the heading "Supplier's documentation", for
 * the pages where a CSO reads a hazard table and decides its rows. It opens
 * at the part Turva read, highlighted, and the CSO scrolls up and down
 * inside it to look around the document, so an older or a later hazard log
 * is not missed.
 *
 * It shows only the supplier's own words and pictures. Turva adds no text
 * of its own inside the frame: no table numbers, labels or captions, and
 * the highlight is a colour alone. The table and row numbers are used only
 * to find what to highlight.
 *
 * The document arrives as typed pieces from Turva's API
 * (`safety_file/sources/word.py`), never as the supplier's markup, so
 * nothing in it can run, load a resource or style the page. As in
 * `DocumentNodes`, the pieces are drawn as plain elements styled by this
 * component's own stylesheet. The supplier's headings are styled text, not
 * page headings, so the page's own outline stays Turva's. Each picture is
 * fetched from the server, which redraws it as a fresh PNG; one the server
 * does not show is an empty outlined box of its size, with no words.
 *
 * It shows the document as Turva read it, so a character Turva dropped is
 * missing here too. It does not replace the CSO's own copy.
 *
 * A PDF is shown as pictures of its own pages, each drawn by the server as
 * a fresh PNG (`safety_file/sources/pdf_pages.py`), one beneath another,
 * with the table or row Turva read outlined on its page. Each page keeps
 * its shape before its picture loads, so the frame opens in the right
 * place. A page the server cannot draw is an empty outlined page.
 *
 * @example
 * ```tsx
 * <SupplierDocumentFrame
 *   document={walk}
 *   highlight={{ tables: [1] }}
 *   pictureUrl={(n) => supplierPictureUrl(slug, sourceId, head, n)}
 * />
 * ```
 */

import { Box, Stack } from "@mantine/core";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { BrandSpinner } from "@/components/loading-spinner";
import { BodyText, ErrorMessage, Heading } from "@/components/typography";
import type {
  SupplierBlock,
  SupplierCell,
  SupplierDocument,
  SupplierPage,
  SupplierParagraph,
  SupplierPdf,
  SupplierPicture,
  SupplierTable,
} from "@/lib/safety";

import classes from "./SupplierDocumentFrame.module.css";
import { isPdf, type DocumentHighlight, type PlacedBox } from "./supplierDocument";

/** The heading above the frame, and the frame's accessible name, so both say the same. */
export const FRAME_LABEL = "Supplier's documentation";

/** Shown under the heading, only when something in the frame is highlighted. */
export const HIGHLIGHT_NOTE = "Extracted information is highlighted";

export interface SupplierDocumentFrameProps {
  /** A Word document's walk or a PDF's pages, or null while it loads */
  document: SupplierDocument | SupplierPdf | null;
  /** Why it could not be loaded, shown in place of the document */
  error?: string | null;
  /** What Turva read: the tables of a reading, or one row of them, or their boxes on a PDF */
  highlight: DocumentHighlight | null;
  /** Where picture `n` is served: a Word document's picture, or a PDF's page */
  pictureUrl: (picture: number) => string;
}

function tableIsRead(table: SupplierTable, highlight: DocumentHighlight | null): boolean {
  return (
    table.number !== null &&
    highlight !== null &&
    "tables" in highlight &&
    highlight.tables.includes(table.number)
  );
}

function rowIsRead(
  table: SupplierTable,
  index: number | null,
  highlight: DocumentHighlight | null,
): boolean {
  return (
    highlight !== null &&
    "row" in highlight &&
    table.number === highlight.table &&
    index === highlight.row
  );
}

function Picture({ piece, url }: { piece: SupplierPicture; url: string }) {
  const [missing, setMissing] = useState(false);

  if (missing) {
    // Something was there that Turva does not show: kept to its size so the
    // layout stays true, with no words.
    return (
      <Box
        component="span"
        aria-hidden
        className={classes.missingPicture}
        w={piece.width ?? 96}
        h={piece.height ?? 64}
      />
    );
  }

  return (
    <img
      className={classes.picture}
      src={url}
      alt=""
      width={piece.width ?? undefined}
      height={piece.height ?? undefined}
      loading="lazy"
      onError={() => setMissing(true)}
    />
  );
}

function Pieces({
  paragraph,
  pictureUrl,
}: {
  paragraph: SupplierParagraph;
  pictureUrl: (picture: number) => string;
}) {
  return paragraph.pieces.map((piece, index) => {
    const key = `${index}`;
    if ("picture" in piece) {
      return <Picture key={key} piece={piece} url={pictureUrl(piece.picture)} />;
    }

    let text: ReactNode = piece.text;
    if (piece.italic) text = <em>{text}</em>;
    if (piece.bold) text = <strong>{text}</strong>;
    return <span key={key}>{text}</span>;
  });
}

function paragraphClass(paragraph: SupplierParagraph): string {
  if (paragraph.heading !== null) {
    return classes[`heading${Math.min(Math.max(paragraph.heading, 1), 3)}`] ?? "";
  }
  if (paragraph.list_level !== null) {
    return `${classes.listItem} ${classes[`level${Math.min(Math.max(paragraph.list_level, 0), 3)}`] ?? ""}`;
  }
  return classes.paragraph ?? "";
}

function Paragraph({
  paragraph,
  pictureUrl,
}: {
  paragraph: SupplierParagraph;
  pictureUrl: (picture: number) => string;
}) {
  return (
    <p className={paragraphClass(paragraph)}>
      <Pieces paragraph={paragraph} pictureUrl={pictureUrl} />
    </p>
  );
}

function Cell({
  cell,
  pictureUrl,
}: {
  cell: SupplierCell;
  pictureUrl: (picture: number) => string;
}) {
  return (
    <td
      colSpan={cell.span > 1 ? cell.span : undefined}
      className={cell.continues_above ? classes.continues : undefined}
    >
      {!cell.continues_above &&
        cell.paragraphs.map((paragraph, index) => (
          <p key={index} className={classes.cellParagraph}>
            <Pieces paragraph={paragraph} pictureUrl={pictureUrl} />
          </p>
        ))}
    </td>
  );
}

/** Where the frame opens: the first table read, or the row read, by block and row. */
function openingPlace(
  document: SupplierDocument,
  highlight: DocumentHighlight | null,
): { block: number; row: number | null } | null {
  if (highlight === null) return null;

  for (const [block, each] of document.blocks.entries()) {
    if (each.kind !== "table" || each.number === null) continue;
    if ("tables" in highlight && highlight.tables.includes(each.number)) {
      return { block, row: null };
    }
    if ("row" in highlight && highlight.table === each.number) {
      const row = each.rows.findIndex((candidate) => candidate.index === highlight.row);
      return row >= 0 ? { block, row } : null;
    }
  }

  return null;
}

function Table({
  table,
  highlight,
  pictureUrl,
  opensAtRow,
}: {
  table: SupplierTable;
  highlight: DocumentHighlight | null;
  pictureUrl: (picture: number) => string;
  /** Undefined when the frame does not open here; null to open at the table itself */
  opensAtRow: number | null | undefined;
}) {
  const read = tableIsRead(table, highlight);

  return (
    <div
      className={read ? `${classes.table} ${classes.read}` : classes.table}
      data-opens-here={opensAtRow === null || undefined}
    >
      <table>
        <tbody>
          {table.rows.map((row, index) => (
            <tr
              key={index}
              className={rowIsRead(table, row.index, highlight) ? classes.read : undefined}
              data-opens-here={opensAtRow === index || undefined}
            >
              {row.cells.map((cell, place) => (
                <Cell key={place} cell={cell} pictureUrl={pictureUrl} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Block({
  block,
  highlight,
  pictureUrl,
  opensAtRow,
}: {
  block: SupplierBlock;
  highlight: DocumentHighlight | null;
  pictureUrl: (picture: number) => string;
  opensAtRow: number | null | undefined;
}) {
  if (block.kind === "break") return <hr className={classes.break} />;
  if (block.kind === "table") {
    return (
      <Table
        table={block}
        highlight={highlight}
        pictureUrl={pictureUrl}
        opensAtRow={opensAtRow}
      />
    );
  }
  return <Paragraph paragraph={block} pictureUrl={pictureUrl} />;
}

function boxesOn(page: number, highlight: DocumentHighlight | null): PlacedBox[] {
  if (highlight === null || !("boxes" in highlight)) return [];
  return highlight.boxes.filter((placed) => placed.page === page);
}

/** A percentage of the page, for placing a box on its picture. */
function share(fraction: number): string {
  return `${(fraction * 100).toFixed(2)}%`;
}

function PdfPage({
  page,
  count,
  url,
  boxes,
  opensAtFirstBox,
}: {
  page: SupplierPage;
  count: number;
  url: string;
  boxes: PlacedBox[];
  opensAtFirstBox: boolean;
}) {
  const [missing, setMissing] = useState(false);

  return (
    <div className={classes.page}>
      {missing ? (
        // A page the server could not draw: its shape, outlined, with no words.
        <svg
          className={classes.missingPage}
          viewBox={`0 0 ${page.width} ${page.height}`}
          aria-hidden
          focusable="false"
        />
      ) : (
        <img
          className={classes.pageImage}
          src={url}
          // Read by a screen reader only: nothing is written on the page.
          alt={`Page ${page.number} of ${count}`}
          // The page keeps its shape before it loads, so the frame opens in the right place.
          width={page.width}
          height={page.height}
          loading="lazy"
          onError={() => setMissing(true)}
        />
      )}
      {boxes.map((placed, index) => {
        const [left, top, right, bottom] = placed.box;
        return (
          <Box
            key={index}
            className={classes.pageBox}
            aria-hidden
            pos="absolute"
            left={share(left)}
            top={share(top)}
            w={share(right - left)}
            h={share(bottom - top)}
            data-opens-here={(opensAtFirstBox && index === 0) || undefined}
          />
        );
      })}
    </div>
  );
}

function PdfPages({
  pdf,
  highlight,
  pictureUrl,
}: {
  pdf: SupplierPdf;
  highlight: DocumentHighlight | null;
  pictureUrl: (picture: number) => string;
}) {
  // The frame opens at the first box Turva read, on whichever page it is.
  const first = highlight !== null && "boxes" in highlight ? highlight.boxes[0] : undefined;

  return (
    <div className={classes.pages}>
      {pdf.pages.map((page) => (
        <PdfPage
          key={page.number}
          page={page}
          count={pdf.pages.length}
          url={pictureUrl(page.number)}
          boxes={boxesOn(page.number, highlight)}
          opensAtFirstBox={first?.page === page.number}
        />
      ))}
    </div>
  );
}

export default function SupplierDocumentFrame({
  document,
  error = null,
  highlight,
  pictureUrl,
}: SupplierDocumentFrameProps) {
  const frame = useRef<HTMLDivElement>(null);

  // Pages build the highlight afresh on every draw, so the frame compares
  // its value: a page that draws again leaves the CSO where they scrolled.
  const opensAt = JSON.stringify(highlight);

  // Open at the start of the highlighted part, once the document is drawn.
  // Only the frame scrolls, never the page, and never smoothly, so it
  // respects reduced motion.
  useLayoutEffect(() => {
    const container = frame.current;
    const target = container?.querySelector<HTMLElement>("[data-opens-here]");
    if (!container || !target) return;

    const offset = target.getBoundingClientRect().top - container.getBoundingClientRect().top;
    container.scrollTop = Math.max(0, container.scrollTop + offset - 16);
  }, [document, opensAt]);

  if (error) {
    return (
      <Stack gap="sm">
        <Heading>{FRAME_LABEL}</Heading>
        <ErrorMessage>{error}</ErrorMessage>
      </Stack>
    );
  }

  const opening =
    document === null || isPdf(document) ? null : openingPlace(document, highlight);
  // Said only when it is true: an older PDF reading, or a row not found, has no highlight.
  const highlighted =
    document !== null &&
    (isPdf(document)
      ? highlight !== null && "boxes" in highlight && highlight.boxes.length > 0
      : opening !== null);

  return (
    <Stack gap="sm">
      <Heading>{FRAME_LABEL}</Heading>
      {highlighted && <BodyText>{HIGHLIGHT_NOTE}</BodyText>}
      <div
        ref={frame}
        className={classes.frame}
        role="region"
        aria-label={FRAME_LABEL}
        aria-busy={document === null || undefined}
        // The frame scrolls on its own, so the keyboard needs to reach it.
        tabIndex={0}
      >
        {document === null ? (
          <BrandSpinner label="Loading the supplier's document" />
        ) : isPdf(document) ? (
          <PdfPages pdf={document} highlight={highlight} pictureUrl={pictureUrl} />
        ) : (
          <div className={classes.document}>
            {document.blocks.map((block, index) => (
              <Block
                key={index}
                block={block}
                highlight={highlight}
                pictureUrl={pictureUrl}
                opensAtRow={opening?.block === index ? opening.row : undefined}
              />
            ))}
          </div>
        )}
      </div>
    </Stack>
  );
}
