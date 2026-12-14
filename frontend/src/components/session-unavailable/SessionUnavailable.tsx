import { Box, Stack } from "@mantine/core";

import { SecondaryButton } from "@/components/button";
import { StatusLine } from "@/components/message-cards";

export interface SessionUnavailableProps {
  retrying: boolean;
  onRetry: () => void;
}

/** A failed session check must not tell someone their account is signed out. */
export default function SessionUnavailable({ retrying, onRetry }: SessionUnavailableProps) {
  return (
    <Stack gap="md" mb="lg">
      <StatusLine
        variant="warning"
        title="Turva is unavailable"
        description={
          retrying
            ? "Trying to check your session again…"
            : "We could not check your session. Check your connection and try again."
        }
      />
      <Box>
        <SecondaryButton onClick={onRetry} disabled={retrying}>
          {retrying ? "Trying again…" : "Try again"}
        </SecondaryButton>
      </Box>
    </Stack>
  );
}
