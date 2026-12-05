---
name: lenis
description: Use when adding or debugging smooth scrolling on a marketing site, portfolio, or long-form scroll experience — momentum scrolling, parallax sync, scroll-linked animation, or when native scrolling feels abrupt. Covers the lenis package, ReactLenis, GSAP ScrollTrigger integration, and the cases where smooth scrolling must be disabled.
---

# Lenis smooth scroll

Lenis (formerly `@studio-freight/lenis`) replaces jumpy wheel scrolling with
interpolated momentum. It is a scroll **enhancer**, not a layout tool: content
must work with native scrolling when Lenis is off.

## When to use it

- Long, editorial or showcase pages where momentum and scroll-linked motion are
  part of the experience.
- You are already using GSAP ScrollTrigger and want scroll progress to feel even.

Do **not** add it to dashboards, data tables, admin panels, code editors, chat
apps, or anything with nested scroll containers or fixed app chrome. There,
native scrolling is correct and Lenis will fight `position: sticky`, modals and
inner scroll areas.

## Install

```bash
npm install lenis
```

The import path is `lenis` (vanilla) or `lenis/react` (component). The old
`@studio-freight/lenis` package is deprecated — do not use it.

## Vanilla setup

```ts
import Lenis from 'lenis';
import 'lenis/dist/lenis.css'; // recommended base styles

const lenis = new Lenis({
  duration: 1.1,        // higher = smoother/slower
  easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
  smoothWheel: true,
  syncTouch: false,     // true hijacks touch: usually wrong on mobile
});

function raf(time: number) {
  lenis.raf(time);
  requestAnimationFrame(raf);
}
requestAnimationFrame(raf);

// destroy on route change / unmount
// lenis.destroy();
```

## React setup

```tsx
'use client';
import { ReactLenis } from 'lenis/react';

export function SmoothScroll({ children }: { children: React.ReactNode }) {
  return (
    <ReactLenis root options={{ duration: 1.1, smoothWheel: true }}>
      {children}
    </ReactLenis>
  );
}
```

`root` attaches Lenis to `document.documentElement`. Wrap the page layout, not
individual sections.

## GSAP ScrollTrigger integration (the part people get wrong)

```ts
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const lenis = new Lenis();
lenis.on('scroll', ScrollTrigger.update);

gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);
```

Why each line matters:

- `lenis.on('scroll', ScrollTrigger.update)` feeds Lenis position into GSAP.
- Driving `raf` from `gsap.ticker` keeps one clock for both systems.
- `lagSmoothing(0)` prevents GSAP from skipping frames that Lenis already
  interpolated, which otherwise looks like stutter after tab-switch.

With `ReactLenis`, use the `useLenis` hook instead of a manual loop:

```tsx
import { useLenis } from 'lenis/react';
useLenis(() => ScrollTrigger.update());
```

## Nested scroll areas and opt-outs

- Add `data-lenis-prevent` to any element that should scroll natively (modals,
  dropdowns, code blocks, sidebars).
- `data-lenis-prevent-wheel` and `data-lenis-prevent-touch` narrow that to one
  input type.
- Anchor links: use `lenis.scrollTo('#section', { offset: -96 })` so the fixed
  header does not cover the heading.
- Locking the page behind a modal: `lenis.stop()` then `lenis.start()`.

## Accessibility and correctness

- If `prefers-reduced-motion: reduce`, do not initialise Lenis (or call
  `lenis.destroy()`); native scrolling is the accessible behaviour.
- Lenis does not change the DOM order or remove scrollbars by default, but it
  does intercept wheel input — keyboard paging, Home/End and scrollbar dragging
  must still work. Test all three.
- Do not combine Lenis with `scroll-behavior: smooth` in CSS; they conflict.
- `overflow: hidden` on `html`/`body` breaks Lenis; scope locks to a wrapper.

## Verification

- With JavaScript disabled or Lenis destroyed, the page still scrolls and reads.
- `prefers-reduced-motion: reduce` yields native scrolling.
- Sticky headers, modals, dropdowns and inner scrollers behave.
- ScrollTrigger-driven animations stay in sync while scrolling up and down, and
  after a route change (no duplicate Lenis instances).
- Anchor navigation lands below the fixed header.
