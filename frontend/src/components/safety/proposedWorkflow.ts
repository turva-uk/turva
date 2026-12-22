import type { Post } from "@/lib/safety";

/** A supported source identity, not proof that a repository contains it. */
export function isFullSourceVersion(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
}

export function postHolderProblem(post: Post): string | null {
  if ((post.holder_id === null) !== (post.holder_name === null))
    return "Post holder information is unavailable: the supplied identity is incomplete.";
  if (post.holder_id !== null && (!post.holder_id.trim() || !post.holder_name?.trim()))
    return "Post holder information is unavailable: the supplied identity is incomplete.";
  if (post.holder_id === null && post.registrations.length > 0)
    return "Post holder information is unavailable: registrations were supplied without a holder.";
  return null;
}
