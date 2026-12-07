/**
 * The checks other tests rely on, each with a known bad input that proves
 * it fails.
 */

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PageHeader } from "@/components/typography";
import { expectDirectlyBelowTitle, renderWithMantine } from "./test-utils";

describe("expectDirectlyBelowTitle", () => {
  it("passes an error straight after a title and its subtitle", () => {
    renderWithMantine(
      <>
        <PageHeader title="What Turva found" subtitle="SRC-001: A supplier document" />
        <p role="alert">Could not load</p>
        <p>An introduction.</p>
      </>,
    );

    expectDirectlyBelowTitle(screen.getByRole("alert"));
  });

  it("fails when anything is written between the subtitle and the error", () => {
    renderWithMantine(
      <>
        <PageHeader title="What Turva found" subtitle="SRC-001: A supplier document" />
        <p>An introduction.</p>
        <p role="alert">Could not load</p>
      </>,
    );

    expect(() => expectDirectlyBelowTitle(screen.getByRole("alert"))).toThrow(
      /text between the title and the element/,
    );
  });

  it("fails when the error comes before the title", () => {
    renderWithMantine(
      <>
        <p role="alert">Could not load</p>
        <PageHeader title="What Turva found" />
      </>,
    );

    expect(() => expectDirectlyBelowTitle(screen.getByRole("alert"))).toThrow(
      /comes after the title/,
    );
  });
});
