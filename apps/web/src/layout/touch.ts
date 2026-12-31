/**
 * A touch screen is the phone app's device (phone/PhoneApp.tsx): its primary
 * pointer is a finger. A laptop with a touch screen still reports its mouse
 * or trackpad here and keeps the desktop app.
 */
export function isTouchScreen(): boolean {
  return window.matchMedia("(pointer: coarse)").matches;
}
