/**
 * The checks other tests rely on, each with a known bad input that proves
 * it fails.
 */

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { IconAlertCircle } from "@/components/icons/appIcons";
import { StateMessage } from "@/components/message-cards";
import MiniStateMessage from "@/components/mini-state-message";
import { WelcomeLayout } from "@/components/layouts";
import { FormStatus } from "@/components/form/Form";
import { PageHeader } from "@/components/typography";
import {
  expectDirectlyBelowTitle,
  expectNoMessageCard,
  renderWithMantine,
  renderWithRouter,
} from "./test-utils";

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

describe("expectNoMessageCard", () => {
  it("passes a welcome page that says how it went in a mini state message", () => {
    renderWithRouter(
      <WelcomeLayout>
        <PageHeader title="Reset your password" />
        <MiniStateMessage variant="success" title="Request sent" />
      </WelcomeLayout>,
    );

    expectNoMessageCard();
  });

  it("fails when a state message is in the form column", () => {
    renderWithRouter(
      <WelcomeLayout>
        <PageHeader title="Join an organisation" />
        <StateMessage
          icon={<IconAlertCircle />}
          colour="alert"
          title="This invitation cannot be used"
          description="Ask whoever invited you to send a new invitation."
        />
      </WelcomeLayout>,
    );

    expect(() => expectNoMessageCard()).toThrow(/state-message/);
  });

  it("fails when a form status card is in the form column", () => {
    renderWithRouter(
      <WelcomeLayout>
        <PageHeader title="Reset your password" />
        <FormStatus variant="success" title="Request sent" />
      </WelcomeLayout>,
    );

    expect(() => expectNoMessageCard()).toThrow(/form-status/);
  });

  it("fails on a page with no welcome form column", () => {
    renderWithMantine(<MiniStateMessage variant="success" title="Request sent" />);

    expect(() => expectNoMessageCard()).toThrow();
  });
});
