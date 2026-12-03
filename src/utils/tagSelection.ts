import type { ReceiverTag } from '@shared/types/receiverTag'

/**
 * The "No tags" pseudo option, shared by every tag picker in the panel.
 *
 * Two screens offer it — the schedule form's audience picker and the Custom
 * Receivers filter — and they must agree on the wording and on the id, or the
 * filter would show an operator a set the schedule then mails differently.
 *
 * It is a real audience and not the absence of one: an operator who imports a
 * batch under one tag and then wants everyone ELSE has no way to say so with
 * tag ids alone — every address that predates tagging carries none, and there
 * is no tag meaning "the rest".
 */

/**
 * The id standing for "addresses carrying no tag at all".
 *
 * Negative so it can never collide with a real tag id, and it never reaches
 * the API: callers split it back out with {@link splitTagSelection} — the
 * schedule into `include_untagged`, the receivers filter into `untagged` —
 * because the tags themselves live in a pivot with a real foreign key, where a
 * magic row would have to be excluded by hand from every read of it.
 *
 * It belongs in the SAME picker rather than in a checkbox beside it because
 * the control already means "any of these": "No tags" plus a tag is the
 * untagged addresses plus that batch, which is one coherent sentence rather
 * than two settings that have to be explained against each other.
 */
export const UNTAGGED = -1

/** What a picker's options need. `ReceiverTag` satisfies it. */
export interface TagOption {
  id: number
  name: string
}

/**
 * The real tags with "No tags" in front of them.
 *
 * First on purpose — it is the one choice that is always available, including
 * on a list where nobody has been tagged yet, which is exactly when an
 * operator wants "everyone who is not in that import".
 */
export function withUntaggedOption(tags: ReceiverTag[]): TagOption[] {
  return [{ id: UNTAGGED, name: 'No tags' }, ...tags]
}

/**
 * Split a picker's value into what the API takes: real tag ids, and the flag.
 *
 * @return `tagIds` never contains {@link UNTAGGED}; `untagged` is whether it was picked
 */
export function splitTagSelection(selection: number[] | undefined): {
  tagIds: number[]
  untagged: boolean
} {
  const picked = selection ?? []

  return {
    tagIds: picked.filter((id) => id !== UNTAGGED),
    untagged: picked.includes(UNTAGGED),
  }
}
