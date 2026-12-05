---
name: gsap
description: Use when building, reviewing, or fixing motion in a web interface — entrance and scroll animations, page transitions, staggered reveals, counters, hover/tilt states, or any animation that feels janky, overdone, or breaks on unmount. Covers GSAP 3, @gsap/react useGSAP, ScrollTrigger, timelines, performance budgets and reduced-motion.
---

# GSAP motion

GSAP is the animation engine for interface motion that must feel intentional and
stay at 60 fps. Version 3 is free (including ScrollTrigger); the React binding is
`@gsap/react`.

## When to use this skill

- An element or section needs to animate (reveal, stagger, transition, morph).
- An existing animation stutters, fires twice, or leaks after unmount.
- You need scroll-linked motion (progress bars, pinned sections, parallax).
- You need to decide **whether** something should animate at all.

Use `lenis` alongside this skill when smooth scrolling is involved, and
`react-bits` when a pre-built animated component is a better fit than writing
your own timeline.

## Install

```bash
npm install gsap @gsap/react
```

Both ship ESM. `gsap` is client-only: never import it at module scope in a
server component or during SSR without guarding — import it inside the client
component or `useEffect`.

## React pattern (preferred)

```tsx
'use client';
import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP); // register once per app entry

export function Hero() {
  const scope = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      gsap.from('.reveal', {
        y: 24,
        opacity: 0,
        duration: 0.6,
        stagger: 0.08,
        ease: 'power2.out',
      });
    },
    { scope } // selectors are scoped; animations revert on unmount
  );

  return (
    <div ref={scope}>
      <h1 className="reveal">Title</h1>
      <p className="reveal">Subtitle</p>
    </div>
  );
}
```

`useGSAP` reverts everything it created on unmount (equivalent to
`gsap.context()` + `ctx.revert()`). Always pass `scope` and use class
selectors, not global ones.

## Timeline orchestration

```ts
const tl = gsap.timeline({ defaults: { ease: 'power3.out', duration: 0.5 } });
tl.from('.card', { y: 32, opacity: 0, stagger: 0.06 })
  .from('.card__meta', { opacity: 0 }, '<0.1') // overlap instead of waiting
  .to('.card__badge', { scale: 1.06, repeat: 1, yoyo: true }, '-=0.2');
```

Rules that keep timelines readable:

- Put shared values in `defaults`.
- Use position parameters (`'<0.1'`, `'-=0.2'`) for overlap; one timeline beats
  N independent tweens.
- Prefer `fromTo` when the final state must be explicit.
- Drive UI state at the end of a timeline (`onComplete`), not mid-tween.

## ScrollTrigger

```ts
import { ScrollTrigger } from 'gsap/ScrollTrigger';
gsap.registerPlugin(ScrollTrigger);

gsap.to('.progress', {
  scaleX: 1,
  ease: 'none',
  scrollTrigger: {
    trigger: document.body,
    start: 'top top',
    end: 'bottom bottom',
    scrub: 0.4,
  },
});
```

- `scrub: true` locks to scroll; a small number (`0.3–0.6`) smooths it.
- Call `ScrollTrigger.refresh()` after layout changes (images load, fonts swap,
  a panel opens).
- When using Lenis, see the `lenis` skill — GSAP's ticker must drive Lenis and
  `lagSmoothing` must be disabled, or scrubbed animations drift.
- Pinning (`pin: true`) requires a stable parent height; avoid pinning inside
  transformed containers.

## Performance budget

1. Animate **transform** and **opacity** only. Animating `width`, `height`,
   `top`, `left`, `filter` or `box-shadow` triggers layout/paint every frame.
2. One `will-change: transform` on the animated element, removed when idle.
3. Cheap-to-mount effects (a 0.2 s opacity fade) beat an impressive one nobody
   asked for. Motion must answer a question ("where did this come from?") or
   carry state, not decorate.
4. Batch many elements in one stagger instead of N separate timelines.
5. Long intro sequences (> 600 ms before content is readable) are a defect on
   product surfaces. Animate content in, never gate access behind animation.

## Accessibility (non-negotiable)

```ts
const mm = gsap.matchMedia();
mm.add('(prefers-reduced-motion: reduce)', () => {
  gsap.set('[data-animate]', { clearProps: 'all' }); // final state, no tween
});
mm.add('(prefers-reduced-motion: no-preference)', () => {
  gsap.from('[data-animate]', { y: 20, opacity: 0, stagger: 0.06 });
});
```

- Reduced motion means **no movement**, not faster movement. Opacity fades are
  acceptable; transforms, parallax and pinning are not.
- Never animate anything containing focus, form errors or scroll position
  without keeping keyboard focus visible and stable.

## Anti-patterns to fix on sight

| Symptom | Cause | Fix |
| --- | --- | --- |
| Animation replays on re-render | tween created in render body | move into `useGSAP`/`useEffect` with `scope` |
| Elements stuck invisible | `gsap.from` ran before mount, or cleanup killed it | use `useGSAP` with scope; avoid `from` on conditionally rendered nodes |
| Duplicate ScrollTriggers | created in a loop without cleanup | `ScrollTrigger.getAll().forEach(t => t.kill())` in the cleanup, or use `useGSAP` |
| Jank on scroll | animating layout properties | switch to transform/opacity |
| Wrong positions after resize | missing `invalidateOnRefresh` | add it to the ScrollTrigger config |

## Verification

- Build/typecheck passes (`tsc --noEmit`).
- Animation is created inside a client component and does not run during SSR.
- Unmounting the component leaves no timers, listeners or ScrollTriggers
  (React StrictMode double-mount is the fastest test).
- With `prefers-reduced-motion: reduce`, content is fully visible and static.
- Nothing blocks first paint or input.
