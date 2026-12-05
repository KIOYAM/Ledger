---
name: react-bits
description: Use when a React/Next interface needs a ready-made animated component — split text, blur reveals, aurora or particle backgrounds, tilt cards, marquees, count-ups, dock menus — or when choosing between writing custom motion and installing one. Covers the reactbits.dev registry, the shadcn/jsrepo install commands, per-component dependencies, and the performance/accessibility limits of WebGL effects.
---

# React Bits (animated component registry)

React Bits is not an npm dependency. It is a **registry of source files**: the CLI
copies one component into your project, installs the packages that component
needs, and from then on the code is yours to edit.

## When to use it

- You need a polished, self-contained effect (text animation, background,
  micro-interaction) faster than writing a timeline.
- The design direction already exists and you need one signature moment.

Do not use it to fill a page with effects. A landing page needs at most one or
two; a product surface often needs none. Prefer `gsap` for bespoke motion and
`lenis` for scroll feel.

## Install a component

Every component exists in four flavours, chosen by the suffix:
`JS-CSS`, `JS-TW`, `TS-CSS`, `TS-TW` (language, then styling).

```bash
# shadcn CLI (documented default)
npx shadcn@latest add @react-bits/SplitText-TS-TW

# jsrepo
npx jsrepo@latest add reactbits.dev/r/SplitText-TS-TW
```

Rules:

- Match the project's existing styling: Tailwind project → `-TW`, plain CSS →
  `-CSS`. TypeScript project → `-TS`.
- Component identifiers are PascalCase (`SplitText`, `Aurora`, `ASCIIText`);
  URLs on the site are kebab-case (`/text-animations/split-text`).
- After installing, read the generated file: it usually needs one extra package
  (`gsap`, `three`, `@react-three/fiber`, `ogl`). Install only that.
- Never hand-edit registry internals in a way that will be overwritten; these
  are copies, so edit freely — there is no upstream sync.

## Project prerequisites

The shadcn CLI needs a `components.json`. If the project has none:

```bash
npx shadcn@latest init
```

Then register the React Bits namespace once:

```json
{
  "registries": {
    "@react-bits": "reactbits.dev/r/{name}.json"
  }
}
```

If the project already uses shadcn/ui, add only the `registries` entry and leave
everything else untouched.

## Usage

```tsx
'use client';
import SplitText from '@/components/SplitText';

<SplitText text="Hello, you!" delay={100} duration={0.6} />
```

- Components are client components: they use refs, effects and often WebGL.
  Import them in a client boundary, not a server component.
- Tune props from the component's Code tab; the site's live preview mirrors them.

## Constraints you must respect

1. **WebGL backgrounds** (`Aurora`, `Particles`, `LightRays`, shader effects)
   allocate GPU memory and render continuously. Use at most one per page, never
   behind dense text, and disable on `prefers-reduced-motion` and on low-end
   devices. Consider a static gradient fallback.
2. **Text effects** must never delay readability: the text must be present in
   the DOM (SEO, screen readers, copy/paste) and visible within ~600 ms.
3. **Motion budget**: one signature effect per view. Multiple competing
   animations read as generated, not designed.
4. **Bundle**: shader/three components pull large dependencies. Import them
   dynamically (`next/dynamic` / `React.lazy`) if they are below the fold.
5. **Licence**: the free library is open source; React Bits **Pro** is paid.
   Never install or copy Pro files without a licence.

## Optional: MCP / agent support

React Bits documents an MCP setup and ships an agent skill; if a client supports
MCP, wiring it lets the agent browse components with metadata. It is not
required — the CLI commands above are the contract.

## Verification

- `npm run build` / `tsc --noEmit` passes, and the component is imported in a
  client boundary.
- Page still reads with the component removed (progressive enhancement).
- Reduced motion: no continuous animation, content visible.
- No layout shift when the effect mounts; no console errors from WebGL context
  creation on unsupported devices.
- Only the needed dependency was added to `package.json`.
