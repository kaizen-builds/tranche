// Small motion helpers: scroll reveal, count-up numbers. All respect prefers-reduced-motion.
import { useEffect, useRef, useState } from "react";

export const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Adds `.in` to every [data-reveal] element as it scrolls into view, including ones rendered later. */
export function useReveal(dep: unknown) {
  useEffect(() => {
    if (reduced() || !("IntersectionObserver" in window)) {
      const all = () => document.querySelectorAll<HTMLElement>("[data-reveal]:not(.in)").forEach((e) => e.classList.add("in"));
      all();
      const mo = new MutationObserver(all);
      mo.observe(document.body, { childList: true, subtree: true });
      return () => mo.disconnect();
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.08 },
    );
    const seen = new WeakSet<Element>();
    const scan = () =>
      document.querySelectorAll<HTMLElement>("[data-reveal]:not(.in)").forEach((e) => {
        if (!seen.has(e)) {
          seen.add(e);
          io.observe(e);
        }
      });
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, [dep]);
}

/** A number that counts up from 0 the first time it is visible. */
/**
 * A number that is always its real value. (It used to count up from 0 on scroll, which showed
 * false zeros until it ran; the surrounding card still fades in with [data-reveal].)
 */
export function CountUp({ to, decimals = 0 }: { to: number; decimals?: number; ms?: number }) {
  return <span>{to.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</span>;
}
