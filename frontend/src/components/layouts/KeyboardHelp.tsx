import { ActionIcon, Group, Stack } from "@mantine/core";
import { PopUpModal } from "@/components/page-message";

import { SecondaryButton } from "@/components/button";
import Icon from "@/components/icons/Icon";
import { IconKeyboard } from "@/components/icons/appIcons";
import AppTooltip from "@/components/tooltip/AppTooltip";
import { BodyText, BodyTextBold, Heading } from "@/components/typography";
import classes from "./KeyboardHelp.module.css";
import { SHELL_SHORTCUTS } from "./shellShortcuts";

export interface KeyboardHelpProps {
  opened: boolean;
  onOpen: () => void;
  onClose: () => void;
}

/** Discoverable help in the ribbon, without leaving or changing the current draft. */
export default function KeyboardHelp({ opened, onOpen, onClose }: KeyboardHelpProps) {
  return (
    <>
      <AppTooltip label="Keyboard shortcuts (Alt + Shift + K)" position="bottom">
        <ActionIcon
          variant="transparent"
          color="white"
          className={classes.button}
          aria-label="Keyboard shortcuts"
          aria-haspopup="dialog"
          aria-keyshortcuts="Alt+Shift+K"
          onClick={onOpen}
        >
          <Icon
            icon={<IconKeyboard />}
            size="mlg"
            colour="var(--mantine-color-white)"
            className={classes.glyph}
          />
        </ActionIcon>
      </AppTooltip>
      <PopUpModal
        opened={opened}
        onClose={onClose}
        title={<Heading>Keyboard shortcuts</Heading>}
        size="lg"
        centered
        closeButtonProps={{ "aria-label": "Close keyboard help" }}
      >
        <Stack gap="md">
          <BodyText>
            Alt is Option on a Mac. App shortcuts pause in fields and dialogs.
          </BodyText>
          {SHELL_SHORTCUTS.map((shortcut) => (
            <Stack key={shortcut.action} gap={0}>
              <BodyTextBold>{shortcut.label}</BodyTextBold>
              <BodyText>{shortcut.description}</BodyText>
            </Stack>
          ))}
          <Heading>Standard controls</Heading>
          <BodyText>
            Tab moves forward; Shift + Tab moves back. Enter or Space activates a button,
            including the navigation menu. Arrow keys move through options; Enter chooses one.
            Escape closes menus, navigation or this help.
          </BodyText>
          <BodyText>Shortcuts never save, accept invitations or discard drafts.</BodyText>
          <Group justify="flex-end">
            <SecondaryButton onClick={onClose}>Close keyboard help</SecondaryButton>
          </Group>
        </Stack>
      </PopUpModal>
    </>
  );
}
