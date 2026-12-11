// Tolerance so "reached the bottom" fires reliably across devices/rounding,
// rather than requiring the scroll offset to land exactly on the max. Android
// reports fractional pixel offsets and can stop a fling a little short of the
// true end, so this is generous: a fixed floor, or a slice of the viewport on
// tall screens, whichever is larger.
const SCROLL_BOTTOM_TOLERANCE = 48
const SCROLL_BOTTOM_TOLERANCE_RATIO = 0.08

export function isAtBottom(offsetY: number, viewportHeight: number, contentHeight: number): boolean {
  if (viewportHeight <= 0 || contentHeight <= 0) return false
  const tolerance = Math.max(SCROLL_BOTTOM_TOLERANCE, viewportHeight * SCROLL_BOTTOM_TOLERANCE_RATIO)
  // Content that fits on screen has nothing to scroll: it counts as read.
  if (contentHeight <= viewportHeight + tolerance) return true
  return Math.ceil(offsetY + viewportHeight) >= contentHeight - tolerance
}
