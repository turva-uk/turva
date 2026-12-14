/**
 * What a file team save says on the safety file's page afterwards.
 *
 * The file team page goes back to the file once a team is saved, and carries
 * this in the navigation state, so the file's page can say what was saved
 * directly below its title. The words are plain text, with no link: a link's
 * colour cannot be read on the message's green.
 */

/** A saved file team, as the file's page reports it. */
export interface TeamSaved {
  /** Whether this save adopted the file into an organisation */
  adopted: boolean;
  /** The safety file's name */
  fileName: string;
  /** The organisation the file is now in */
  organisation: string;
  /** The accountable CSO's name */
  accountable: string;
}

/** The navigation state for a saved team, read back by `isTeamSavedState`. */
export function teamSavedState(saved: TeamSaved): { teamSaved: TeamSaved } {
  return { teamSaved: saved };
}

/** Whether a page's navigation state carries a saved team. */
export function isTeamSavedState(state: unknown): state is { teamSaved: TeamSaved } {
  if (typeof state !== "object" || state === null || !("teamSaved" in state)) return false;

  const saved: unknown = state.teamSaved;

  return (
    typeof saved === "object" &&
    saved !== null &&
    "adopted" in saved &&
    typeof saved.adopted === "boolean" &&
    "fileName" in saved &&
    typeof saved.fileName === "string" &&
    "organisation" in saved &&
    typeof saved.organisation === "string" &&
    "accountable" in saved &&
    typeof saved.accountable === "string"
  );
}

/** The title and words of the message the file's page shows. */
export function teamSavedMessage(saved: TeamSaved): { title: string; description: string } {
  if (saved.adopted) {
    return {
      title: "Adopted into the organisation",
      description: `${saved.fileName} is now in ${saved.organisation}, with ${saved.accountable} as its accountable CSO.`,
    };
  }

  return {
    title: "File team saved",
    description: `${saved.accountable} is the accountable CSO for ${saved.fileName}, in ${saved.organisation}.`,
  };
}
