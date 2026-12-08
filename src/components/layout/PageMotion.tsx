"use client";

import { useEffect } from "react";

/**
 * Page-wide motion, mounted once in the root layout:
 * - how far down the page you are is exposed as --scroll-p (0 to 1), which the measuring tape
 *   under the header follows;
 * - elements marked data-reveal fade and rise in as they scroll into view;
 * - the construction drawings move on laptops while they're on screen, and stay still on phones (SvgMotion).
 * New content (client navigation, streamed sections) is picked up by watching the DOM rather
 * than the route, so this needs no request-time data and never blocks prerendering.
 * Content is only hidden once this has run, so nothing stays invisible without JavaScript,
 * and reveals are skipped for people who prefer reduced motion.
 */
export function PageMotion() {
  useEffect(() => {
    const root = document.documentElement;

    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const range = root.scrollHeight - window.innerHeight;
        // Set on the tape itself: on the whole page it would restyle every element at each step.
        const progress = range > 0 ? (window.scrollY / range).toFixed(4) : "0";
        document.querySelectorAll<HTMLElement>(".tape-measure").forEach((tape) => tape.style.setProperty("--scroll-p", progress));
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    let reveal: IntersectionObserver | undefined;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      root.classList.add("reveal-ready");
      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            // Also reveal anything already scrolled past (a jump to the bottom skips over it).
            if (!entry.isIntersecting && entry.boundingClientRect.top > 0) continue;
            entry.target.classList.add("is-revealed");
            io.unobserve(entry.target);
          }
        },
        { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
      );
      reveal = io;
    }

    // Drawings: start each one the first time it's seen, pause it whenever it's out of view.
    let drawings: IntersectionObserver | undefined;
    const started = new WeakSet<Element>();
    if (window.matchMedia("(min-width: 1024px) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) {
      drawings = new IntersectionObserver((entries) => {
        for (const { target, isIntersecting } of entries) {
          const svg = target as SVGSVGElement;
          if (!isIntersecting) {
            svg.pauseAnimations();
            continue;
          }
          svg.unpauseAnimations();
          if (started.has(svg)) continue;
          started.add(svg);
          svg.querySelectorAll<SVGAnimationElement>("[data-begin]").forEach((part) => part.beginElementAt(parseFloat(part.dataset.begin ?? "0") || 0));
        }
      });
    }

    const watchNew = () => {
      const io = reveal;
      const seen = drawings;
      if (seen) document.querySelectorAll("svg:has([data-begin])").forEach((svg) => seen.observe(svg));
      if (io) document.querySelectorAll("[data-reveal]:not(.is-revealed)").forEach((el) => io.observe(el));
      onScroll();
    };
    watchNew();
    // At most once per frame, however many elements a new page adds.
    let pending = 0;
    const mutations = new MutationObserver(() => {
      pending ||= requestAnimationFrame(() => {
        pending = 0;
        watchNew();
      });
    });
    mutations.observe(document.body, { childList: true, subtree: true });

    return () => {
      mutations.disconnect();
      reveal?.disconnect();
      drawings?.disconnect();
      cancelAnimationFrame(frame);
      cancelAnimationFrame(pending);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return null;
}
