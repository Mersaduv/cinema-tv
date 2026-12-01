import { focusElement, focusFirst, getFocusedElement } from "../lib/focus";

/**
 * Imperative bridge so remote OK can activate pairing-modal actions without
 * relying on synthetic click() against possibly-rebuilt DOM nodes.
 */
let pairingActionRunner: ((action: string) => void) | null = null;

export function setPairingActionRunner(
  runner: ((action: string) => void) | null,
): void {
  pairingActionRunner = runner;
}

export function activatePairingModalButton(): boolean {
  const overlay = document.querySelector<HTMLElement>(
    ".modal-overlay[data-pairing-modal]",
  );
  if (!overlay || !pairingActionRunner) return false;

  let btn = getFocusedElement();
  if (!btn?.isConnected || !overlay.contains(btn)) {
    btn =
      overlay.querySelector<HTMLElement>("[data-tv-focusable].is-focused") ||
      overlay.querySelector<HTMLElement>('[data-tv-autofocus="1"]') ||
      overlay.querySelector<HTMLElement>("[data-tv-focusable]");
  }
  if (!btn) return false;

  const actionBtn = btn.closest<HTMLElement>("[data-action]") || btn;
  const action = actionBtn.getAttribute("data-action");
  if (!action) return false;

  if (!actionBtn.classList.contains("is-focused")) {
    focusElement(actionBtn, overlay);
  }
  pairingActionRunner(action);
  return true;
}

export function recoverPairingModalFocus(overlay: HTMLElement): void {
  const focused = getFocusedElement();
  if (focused?.isConnected && overlay.contains(focused)) return;
  const cont =
    overlay.querySelector<HTMLElement>('[data-action="close"]') ||
    overlay.querySelector<HTMLElement>('[data-tv-autofocus="1"]') ||
    overlay.querySelector<HTMLElement>("[data-tv-focusable]");
  if (cont) focusElement(cont, overlay);
  else focusFirst(overlay);
}
