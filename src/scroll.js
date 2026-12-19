// Scrolling: only how far and how fast matters, never where.

import { ENDLESS_SCROLL } from './config.js';

let lastY = 0, restTime = 0, touching = false, lastScrollAt = -1e9;

const scrollRange = () => document.documentElement.scrollHeight - innerHeight;

function centre() {
  scrollTo(0, scrollRange() / 2);
  lastY = scrollY;
  restTime = 0;
}

/** Call once before the first frame. */
export function startScroll() {
  addEventListener('touchstart', () => { touching = true; }, { passive: true });
  addEventListener('touchend', () => { touching = false; }, { passive: true });
  addEventListener('touchcancel', () => { touching = false; }, { passive: true });
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  if (ENDLESS_SCROLL) centre();
  lastY = scrollY;
}

/**
 * How many screens the page has scrolled since the last call (negative when scrolling up).
 * @param {number} dt  seconds since the last call
 * @param {number} now current time in milliseconds
 */
export function scrolledScreens(dt, now) {
  const y = scrollY, moved = y - lastY;
  restTime = moved === 0 ? restTime + dt : 0;
  lastY = y;
  if (moved !== 0) lastScrollAt = now;
  if (ENDLESS_SCROLL) {
    // Step back to the middle only once the scroll is at rest and no finger is down, or at a hard end.
    // If the phone ignores the step, nothing on screen changes, and it is simply tried again later.
    const range = scrollRange(), atEnd = y <= 1 || y >= range - 1;
    if ((Math.abs(y - range / 2) > range * 0.3 && restTime > 0.12 && !touching) || atEnd) centre();
  }
  return moved / Math.max(1, innerHeight);
}

/** Whether the page scrolled within the last `ms` milliseconds. */
export const scrolledWithin = (ms, now) => now - lastScrollAt < ms;
