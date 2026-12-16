<script setup lang="ts">
/**
 * THE confirmation modal for a destructive action, everywhere in this panel.
 *
 * ── Why it exists ───────────────────────────────────────────────────────────
 *
 * Eight screens asked with `window.confirm()`. That dialog is the browser's,
 * not ours, and the difference is not decoration:
 *
 *  - it is rendered by the OS in the OS language, so an English panel asked
 *    "Permanently delete 50 receivers?" over buttons reading "Отменить / OK";
 *  - it is SYNCHRONOUS and blocks the whole page, so nothing can show progress
 *    and a slow bulk delete looks frozen;
 *  - it cannot say anything a string cannot — no emphasis on the thing being
 *    deleted, no second line for the consequence;
 *  - it is unstyled, so the most dangerous moment in the UI was the only one
 *    that looked like it belonged to a different application.
 *
 * Modelled on the Warmup list's dialog, which was already the shape every
 * other screen should have had: 420px, the question in `text-sm text-gray-700`
 * with the subject in `<strong>`, a quiet `text-xs` line for the consequence,
 * and Cancel / danger-action in the footer.
 *
 * ── Using it ────────────────────────────────────────────────────────────────
 *
 * The question is the default slot, so each caller keeps its own wording and
 * can emphasise whatever it is about to destroy:
 *
 * ```vue
 * <ConfirmDeleteDialog
 *   v-model:visible="deleting !== null"
 *   header="Delete receiver"
 *   :loading="busy"
 *   note="This cannot be undone."
 *   @confirm="doDelete"
 * >
 *   Permanently delete <strong>{{ deleting?.email }}</strong>?
 * </ConfirmDeleteDialog>
 * ```
 *
 * `loading` belongs to the CALLER, not to this component: only the caller
 * knows when its request finished, and a dialog that closed itself on click
 * would hide a failure the operator needs to see. Close it yourself after the
 * call succeeds.
 */
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'

withDefaults(
  defineProps<{
    visible: boolean
    /** Dialog title — a verb and its object, e.g. "Delete receiver". */
    header: string
    /** Label of the danger button. "Delete" unless the act has a better word. */
    confirmLabel?: string
    /** PrimeIcon on the danger button. A bin unless the act is not a deletion. */
    confirmIcon?: string
    /**
     * The quiet second line: what the operator cannot take back, or who else
     * is affected. Omit it when the headline question already says everything.
     */
    note?: string
    /** The request is in flight — spins the danger button and locks Cancel. */
    loading?: boolean
    /**
     * The act is not allowed for THIS row, and the slot says why.
     *
     * For a rule the server enforces anyway (a pinned news post, a row another
     * record depends on): the dialog still opens and still explains, it just
     * cannot be confirmed into a guaranteed error. Not for a missing
     * permission — that belongs on the button that opens this.
     */
    confirmDisabled?: boolean
    /**
     * `danger` unless the action is reversible; then `warn`.
     *
     * `primary` exists for one case: a screen whose dialog asks either a
     * destructive question or its harmless opposite (Countries' attach-all /
     * detach-all). Sharing the shell keeps the destructive half looking like
     * every other delete; dressing the harmless half in red would not.
     */
    severity?: 'danger' | 'warn' | 'primary'
  }>(),
  {
    confirmLabel: 'Delete',
    confirmIcon: 'pi pi-trash',
    note: undefined,
    loading: false,
    confirmDisabled: false,
    severity: 'danger',
  },
)

const emit = defineEmits<{ 'update:visible': [boolean]; confirm: [] }>()
</script>

<template>
  <Dialog
    :visible="visible"
    modal
    :header="header"
    :style="{ width: '420px' }"
    :closable="!loading"
    @update:visible="emit('update:visible', $event)"
  >
    <!-- A div, not a <p>: several callers need two paragraphs, and a <p>
         inside a <p> is invalid HTML that the browser silently un-nests. -->
    <div class="text-sm text-gray-700"><slot /></div>
    <p v-if="note" class="mt-2 text-xs text-gray-500">{{ note }}</p>

    <template #footer>
      <Button label="Cancel" text :disabled="loading" @click="emit('update:visible', false)" />
      <Button
        :label="confirmLabel"
        :icon="confirmIcon"
        :severity="severity"
        :loading="loading"
        :disabled="confirmDisabled"
        @click="emit('confirm')"
      />
    </template>
  </Dialog>
</template>
