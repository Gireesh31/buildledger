import type { SVGProps } from "react";

/**
 * Moving parts of the construction drawings. They're drawn standing still and don't start by themselves:
 * PageMotion starts them on laptops, and only while the drawing is on screen. An ordinary <animate> redraws
 * non-stop even when hidden or scrolled away, which kept a phone's processor almost fully busy and made
 * every tap slow. Use these in place of <animate> and <animateTransform>.
 */
export function Animate({ begin = "0s", ...props }: SVGProps<SVGAnimateElement>) {
  return <animate {...props} begin="indefinite" data-begin={begin} />;
}

export function AnimateTransform({ begin = "0s", ...props }: SVGProps<SVGAnimateTransformElement>) {
  return <animateTransform {...props} begin="indefinite" data-begin={begin} />;
}
