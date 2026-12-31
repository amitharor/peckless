import { useEffect, useState } from "react";

/**
 * Whether a key press proves a hardware keyboard is connected.
 *
 * No browser can ask the system which keyboards are attached. But the on
 * screen keyboard only exists while a text field has focus, and the phone app
 * never gives one focus outside a run. So a real key press that arrives while
 * nothing editable is focused can only have come from a hardware keyboard.
 */
export function provesKeyboard(
  event: Pick<KeyboardEvent, "key" | "isComposing" | "isTrusted">,
  focused: { matches(selector: string): boolean; isContentEditable?: boolean },
): boolean {
  if (!event.isTrusted || event.isComposing) return false;
  if (event.key === "" || event.key === "Unidentified" || event.key === "Process") return false;
  if (focused.isContentEditable) return false;
  return !focused.matches("input, textarea, select");
}

// Found once, it holds for the visit: tabs and runs come and go, the
// keyboard stays. A reload asks again, so a keyboard put away since is not
// taken on trust.
let found = false;
const listeners = new Set<() => void>();

function listen(event: KeyboardEvent): void {
  if (found || !provesKeyboard(event, document.activeElement ?? document.body)) return;
  found = true;
  for (const listener of listeners) listener();
}

/** True from the first key press that proves a hardware keyboard. */
export function useHardwareKeyboard(): boolean {
  const [seen, setSeen] = useState(found);
  useEffect(() => {
    if (found) {
      setSeen(true);
      return;
    }
    const update = () => setSeen(true);
    listeners.add(update);
    window.addEventListener("keydown", listen);
    return () => {
      listeners.delete(update);
      if (listeners.size === 0) window.removeEventListener("keydown", listen);
    };
  }, []);
  return seen;
}
