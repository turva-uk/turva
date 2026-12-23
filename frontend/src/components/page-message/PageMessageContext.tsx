/**
 * PageMessageContext
 *
 * Centralised page-level message system. Provides a context and hook
 * for displaying status messages (success, error, partial_success)
 * beneath the page's header, so the title stays the first thing on the
 * page. A page with no `PageHeader` has them above its content instead,
 * from MainLayout.
 *
 * Also ingests flash state from React Router navigation, making it
 * backward-compatible with pages that navigate with `state.flash`.
 *
 * Messages are never auto-dismissed (clinical safety) and are cleared
 * on navigation to a new pathname.
 *
 * It also holds the slot for state messages, the cards `PageStateMessage`
 * draws under the title while a condition holds, such as "This safety
 * file does not validate". They come after the messages above.
 *
 * @example
 * ```tsx
 * // In an action handler
 * const { showMessage } = usePageMessage();
 * showMessage({ variant: "success", title: "Organisation deleted" });
 *
 * // Flash senders continue to work unchanged
 * navigate("/admin/organisations", {
 *   state: { flash: { variant: "success", title: "Created" } },
 * });
 * ```
 */

/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router";
import type { ReactNode } from "react";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export type PageMessageVariant = "success" | "partial_success" | "error";

export interface PageMessage {
  id: string;
  variant: PageMessageVariant;
  title: string;
  description?: ReactNode;
}

/**
 * A message as a page sends it, before the provider gives it an id: what
 * `showMessage` takes, and what a save puts in `state.flash`.
 */
export type PageMessageInput = Omit<PageMessage, "id">;

interface PageMessageContextValue {
  messages: PageMessage[];
  /** Show a message; returns its id, for `dismiss` to take it away later. */
  showMessage: (msg: PageMessageInput) => string;
  dismiss: (id: string) => void;
  clearAll: () => void;
  /**
   * The page header showing the messages, or null when the page has
   * none and MainLayout shows them instead.
   */
  headerId: string | null;
  /** Put a page header forward to show the messages; returns the undo. */
  claimHeader: (id: string) => () => void;
  /**
   * The element under the title that `PageStateMessage` draws its cards
   * into, or null while no slot is showing.
   */
  stateSlot: HTMLElement | null;
  /** Make an element the slot for state messages; returns the undo. */
  registerStateSlot: (element: HTMLElement) => () => void;
  /**
   * The element under the title that a form's `FormStatus` draws into,
   * above the state messages, or null while no slot is showing.
   */
  outcomeSlot: HTMLElement | null;
  /** Make an element the slot for a form's outcome; returns the undo. */
  registerOutcomeSlot: (element: HTMLElement) => () => void;
}

/* ------------------------------------------------------------------ */
/*  Context                                                            */
/* ------------------------------------------------------------------ */

const PageMessageContext = createContext<PageMessageContextValue | null>(null);

/* ------------------------------------------------------------------ */
/*  Hook                                                               */
/* ------------------------------------------------------------------ */

export function usePageMessage(): PageMessageContextValue {
  const ctx = useContext(PageMessageContext);
  if (!ctx) {
    throw new Error("usePageMessage must be used within PageMessageProvider");
  }
  return ctx;
}

/**
 * One message that each new one replaces, such as the outcome of preparing
 * a PDF: a second try takes the first try's message away rather than
 * stacking another under it. Pass null to take it away with nothing new.
 */
export function useReplaceableMessage(): (message: PageMessageInput | null) => void {
  const { showMessage, dismiss } = usePageMessage();
  const shown = useRef<string | null>(null);

  return useCallback(
    (message: PageMessageInput | null) => {
      if (shown.current) dismiss(shown.current);
      shown.current = message ? showMessage(message) : null;
    },
    [showMessage, dismiss],
  );
}

/**
 * Whether the calling page header is the one to show the messages.
 *
 * The first header on the page is. False outside a provider, so a
 * header in a story or a test renders as it always did.
 */
export function usePageMessageSlot(): boolean {
  const ctx = useContext(PageMessageContext);
  const id = useId();
  const claimHeader = ctx?.claimHeader;

  // A layout effect, so a message is never painted above the header
  // and then moved beneath it.
  useLayoutEffect(() => {
    if (!claimHeader) return;
    return claimHeader(id);
  }, [claimHeader, id]);

  return ctx?.headerId === id;
}

/**
 * The element `PageStateMessage` draws its cards into: the slot under the
 * page's title, or above the content on a page with no header. Null
 * outside a provider, or while no slot is showing, and then a card is
 * drawn where it is written.
 */
export function usePageStateSlot(): HTMLElement | null {
  return useContext(PageMessageContext)?.stateSlot ?? null;
}

/** The ref that makes an element the slot for state messages. */
export function useStateSlotRef(): (element: HTMLElement | null) => (() => void) | undefined {
  const register = useContext(PageMessageContext)?.registerStateSlot;

  return useCallback(
    (element: HTMLElement | null) => (element && register ? register(element) : undefined),
    [register],
  );
}

/**
 * The element a form's `FormStatus` draws into: under the page's title,
 * after any outcome pushed from another page and before the state
 * messages. Null outside a provider, or while no slot is showing, and
 * then the card is drawn where it is written.
 */
export function usePageOutcomeSlot(): HTMLElement | null {
  return useContext(PageMessageContext)?.outcomeSlot ?? null;
}

/** The ref that makes an element the slot for a form's outcome. */
export function useOutcomeSlotRef(): (element: HTMLElement | null) => (() => void) | undefined {
  const register = useContext(PageMessageContext)?.registerOutcomeSlot;

  return useCallback(
    (element: HTMLElement | null) => (element && register ? register(element) : undefined),
    [register],
  );
}

/* ------------------------------------------------------------------ */
/*  Provider                                                           */
/* ------------------------------------------------------------------ */

interface PageMessageProviderProps {
  children: ReactNode;
}

/**
 * Holds the page messages for everything inside it.
 *
 * `MainLayout` mounts one around every page. A provider inside another
 * passes through to the outer one, so the test helpers can mount one too
 * without a flash being read twice and shown twice.
 */
export function PageMessageProvider({ children }: PageMessageProviderProps) {
  const outer = useContext(PageMessageContext);

  if (outer) return <>{children}</>;

  return <OutermostPageMessageProvider>{children}</OutermostPageMessageProvider>;
}

function OutermostPageMessageProvider({ children }: PageMessageProviderProps) {
  const [messages, setMessages] = useState<PageMessage[]>([]);
  // Every page header mounted, in the order they came. The first shows
  // the messages.
  const [headerIds, setHeaderIds] = useState<string[]>([]);
  const location = useLocation();
  const navigate = useNavigate();
  const prevPathnameRef = useRef(location.pathname);
  const consumedFlashKeyRef = useRef<string | null>(null);

  // Ids only need to be unique within this provider, so a counter will do.
  // Not crypto.randomUUID(): browsers offer it only over HTTPS or on
  // localhost, and a dev app opened at a network address over plain HTTP
  // crashed on the first message.
  const lastIdRef = useRef(0);
  const nextId = useCallback(() => {
    lastIdRef.current += 1;

    return `page-message-${lastIdRef.current}`;
  }, []);

  // Clear all messages on pathname change
  useEffect(() => {
    if (location.pathname !== prevPathnameRef.current) {
      prevPathnameRef.current = location.pathname;
      setMessages([]);
    }
  }, [location.pathname]);

  // Ingest flash state from React Router navigation
  useEffect(() => {
    const state = location.state as {
      flash?: {
        variant?: PageMessageVariant;
        title: string;
        description?: ReactNode;
      };
    } | null;
    const flash = state?.flash;

    if (flash && consumedFlashKeyRef.current !== location.key) {
      // Strict Mode replays the effect before the replacement navigation can
      // commit. Consume each history entry once, not each effect invocation.
      consumedFlashKeyRef.current = location.key;
      const msg: PageMessage = {
        id: nextId(),
        variant: flash.variant ?? "success",
        title: flash.title,
        description: flash.description,
      };
      setMessages((prev) => [...prev, msg]);

      // Remove only flash, retaining the resource fragment and other callers'
      // navigation context. Replace rather than add a history entry.
      const remainingState = { ...state };
      delete remainingState.flash;
      const target = [location.pathname, location.search, location.hash].join("");
      void navigate(target, { replace: true, state: remainingState });
    }
  }, [
    location.key,
    location.state,
    navigate,
    location.pathname,
    location.search,
    location.hash,
    nextId,
  ]);

  const showMessage = useCallback(
    (msg: PageMessageInput) => {
      const newMsg: PageMessage = { ...msg, id: nextId() };
      setMessages((prev) => [...prev, newMsg]);

      return newMsg.id;
    },
    [nextId],
  );

  const dismiss = useCallback((id: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const clearAll = useCallback(() => {
    setMessages([]);
  }, []);

  const claimHeader = useCallback((id: string) => {
    setHeaderIds((prev) => [...prev, id]);
    return () => setHeaderIds((prev) => prev.filter((h) => h !== id));
  }, []);

  // The slot is set from a ref, during the commit, so a card waiting for
  // it is drawn there before the page is painted.
  const [stateSlot, setStateSlot] = useState<HTMLElement | null>(null);
  const registerStateSlot = useCallback((element: HTMLElement) => {
    setStateSlot(element);

    return () => setStateSlot((prev) => (prev === element ? null : prev));
  }, []);
  const [outcomeSlot, setOutcomeSlot] = useState<HTMLElement | null>(null);
  const registerOutcomeSlot = useCallback((element: HTMLElement) => {
    setOutcomeSlot(element);

    return () => setOutcomeSlot((prev) => (prev === element ? null : prev));
  }, []);

  return (
    <PageMessageContext.Provider
      value={{
        messages,
        showMessage,
        dismiss,
        clearAll,
        headerId: headerIds[0] ?? null,
        claimHeader,
        stateSlot,
        registerStateSlot,
        outcomeSlot,
        registerOutcomeSlot,
      }}
    >
      {children}
    </PageMessageContext.Provider>
  );
}
