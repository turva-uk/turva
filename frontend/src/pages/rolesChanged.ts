/**
 * What saving a member's roles says at the top of an organisation's page.
 *
 * Saving reloads the organisation, which rebuilds the member's form, so the
 * page holds this message rather than the form. The words come from the
 * roles the form opened with and the roles saved. That is safe because the
 * server refuses a CSO appointment the member is not eligible for: a saved
 * appointment is always a current one. Plain text, with no link: a link's
 * colour cannot be read on the message's green.
 */

/** A member's roles, as the organisation page's form holds them. */
export interface Roles {
  active: boolean;
  is_administrator: boolean;
  is_cso: boolean;
}

/** One sentence for each role that changed, or a line saying none did. */
export function rolesChanged(name: string, before: Roles, after: Roles): string {
  // Removing the membership removes every role with it, so nothing else is said.
  if (before.active && !after.active) {
    return `${name} is no longer a member of this organisation. Their private file access has been removed.`;
  }

  const changes: string[] = [];

  if (!before.is_cso && after.is_cso) {
    changes.push(`${name} is now an appointed Clinical Safety Officer.`);
  }
  if (before.is_cso && !after.is_cso) {
    changes.push(
      `${name} is no longer an appointed Clinical Safety Officer. Their private file access has been removed.`,
    );
  }
  if (!before.is_administrator && after.is_administrator) {
    changes.push(`${name} is now an organisation administrator.`);
  }
  if (before.is_administrator && !after.is_administrator) {
    changes.push(`${name} is no longer an organisation administrator.`);
  }

  return changes.length > 0 ? changes.join(" ") : "No roles changed.";
}
