import type { OrganisationMember } from "../api/types";

/** The roles a member's form saves. */
export type RoleValues = { active: boolean; is_administrator: boolean; is_cso: boolean };

/** Said after a change that ends someone's access to the private files. */
const ACCESS_REMOVED = "Their private file access has been removed.";

/**
 * What a roles save changed, a sentence for each change. The form sends
 * nothing when no role changed, so there is always at least one. Membership is
 * never given back here: Turva refuses that, and asks for a new invitation.
 *
 * Ending a membership or a CSO appointment also ends access to the
 * organisation's private files, because `can_read` in
 * `app/safetyfiles/access.py` lets someone read one only if they may edit
 * it, and `can_edit` needs a live appointment named on the file's team. So
 * both say so. A file with no team, open to its owner alone, is not the
 * organisation's and is not affected.
 */
export function whatChanged(member: OrganisationMember, values: RoleValues): string {
  if (member.active && !values.active) {
    return `${member.name} is no longer a member of this organisation. ${ACCESS_REMOVED}`;
  }

  const changes = [
    ...(!member.is_cso && values.is_cso
      ? [`${member.name} is now an appointed Clinical Safety Officer.`]
      : []),
    ...(member.is_cso && !values.is_cso
      ? [`${member.name} is no longer an appointed Clinical Safety Officer. ${ACCESS_REMOVED}`]
      : []),
    ...(!member.is_administrator && values.is_administrator
      ? [`${member.name} is now an administrator.`]
      : []),
    ...(member.is_administrator && !values.is_administrator
      ? [`${member.name} is no longer an administrator.`]
      : []),
  ];

  return changes.join(" ");
}
