/**
 * InPopUp
 *
 * Marks what is inside a pop-up, so `PageStateMessage` can refuse to be
 * drawn there. Its card goes under the page's title, which is behind the
 * pop-up and cannot be seen, and a pop-up keeps to small text in any
 * case: it says how a send went with a small icon and a bold title, as
 * `FormModal` does.
 *
 * Every pop-up is `PopUpModal`, Mantine's `Modal` with its content
 * marked, so none can be missed: ESLint refuses Mantine's own `Modal`
 * anywhere but here.
 */

/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { Modal } from "@mantine/core";
import type { ModalProps } from "@mantine/core";

const InPopUpContext = createContext(false);

/** Marks its children as inside a pop-up. */
export function InPopUp({ children }: { children: ReactNode }) {
  return <InPopUpContext.Provider value={true}>{children}</InPopUpContext.Provider>;
}

/** Whether the caller is inside a pop-up. */
export function useInPopUp(): boolean {
  return useContext(InPopUpContext);
}

/** Mantine's `Modal`, with everything in it marked as inside a pop-up. */
export function PopUpModal({ children, ...props }: ModalProps) {
  return (
    <Modal {...props}>
      <InPopUp>{children}</InPopUp>
    </Modal>
  );
}

/** Mantine's modal title, so the pop-up is named by it. */
PopUpModal.Title = Modal.Title;
