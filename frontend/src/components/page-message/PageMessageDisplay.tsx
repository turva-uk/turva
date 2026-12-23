/**
 * PageMessageDisplay Component
 *
 * Renders the stack of page-level messages from PageMessageContext.
 * `PageMessageSlot` places it beneath the page's title, or above the
 * content on a page with no header. A `fallback` one stays quiet while a
 * header is showing the messages. Renders nothing when empty.
 *
 * Messages are displayed in FIFO order (newest at bottom).
 * Each message is individually dismissible.
 */

import { Stack } from "@mantine/core";
import { FormStatusCard } from "@/components/form/Form/FormStatus";
import { usePageMessage } from "./PageMessageContext";

export interface PageMessageDisplayProps {
  /** Show the messages only when no page header is showing them. */
  fallback?: boolean;
}

export default function PageMessageDisplay({ fallback = false }: PageMessageDisplayProps) {
  const { messages, dismiss, headerId } = usePageMessage();

  if (messages.length === 0 || (fallback && headerId !== null)) {
    return null;
  }

  return (
    <Stack gap="sm">
      {messages.map((msg) => (
        <FormStatusCard
          key={msg.id}
          variant={msg.variant}
          title={msg.title}
          description={msg.description}
          onDismiss={() => dismiss(msg.id)}
        />
      ))}
    </Stack>
  );
}
