import type { ObjectDirective } from "vue";

const prior = new WeakMap<HTMLElement, HTMLElement>();
const selectors =
  "button:enabled, input:enabled, select:enabled, textarea:enabled, [tabindex='0']";
function constrainFocus(event: KeyboardEvent) {
  if (event.key !== "Tab") return;
  const dialog = event.currentTarget as HTMLElement;
  const controls = Array.from(
    dialog.querySelectorAll<HTMLElement>(selectors),
  ).filter((node) => node.getClientRects().length);
  const first = controls.at(0),
    last = controls.at(-1);
  const current = document.activeElement;
  if (
    first &&
    last &&
    (event.shiftKey ? current === first : current === last)
  ) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

/** 让键盘焦点留在当前弹窗内，关闭后回到原来的入口。 */
export const vDialog: ObjectDirective<HTMLElement> = {
  mounted(dialog) {
    if (document.activeElement instanceof HTMLElement)
      prior.set(dialog, document.activeElement);
    dialog.addEventListener("keydown", constrainFocus);
    (
      dialog.querySelector<HTMLElement>("[aria-pressed=true]") ??
      dialog.querySelector<HTMLElement>(selectors)
    )?.focus({ preventScroll: true });
  },
  unmounted(dialog) {
    dialog.removeEventListener("keydown", constrainFocus);
    prior.get(dialog)?.focus({ preventScroll: true });
    prior.delete(dialog);
  },
};
