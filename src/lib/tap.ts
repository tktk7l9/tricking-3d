/** Movement in CSS pixels up to which a press still counts as a tap. */
const SLOP = 6;

export type PressPoint = { x: number; y: number; pointerId: number };

/**
 * Whether the release ends a tap at the same spot. A drag that merely starts on
 * a label turns the camera and must not jump to that label's moment.
 */
export function isTap(down: PressPoint | null, up: PressPoint): boolean {
  return (
    down !== null &&
    down.pointerId === up.pointerId &&
    Math.hypot(up.x - down.x, up.y - down.y) <= SLOP
  );
}
