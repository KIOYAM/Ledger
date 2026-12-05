---
name: refero-design
description: Use before designing or redesigning any visual surface — landing page, dashboard, pricing, onboarding, settings, empty or error state — to research real product references first. Covers Refero (refero.design) styles, screens and flows, the read-only Refero MCP, and an offline research protocol when the MCP is unavailable.
---

# Refero design research

Refero is a library of real product screens, flows and visual styles
(150k+ screens, thousands of flows). The point is to **look at solved problems
before inventing a layout**, so the result is designed rather than generated.

## When to use it

- A new page, flow or component is being designed from scratch.
- A redesign is requested ("make it look better", "more premium", "less AI").
- You are about to pick typography, colour, spacing, radius, or an empty state.
- A UI review finds generic patterns (centered hero, three identical cards,
  purple gradient, everything 16 px).

Skip it for pure logic work, bug fixes with an established design, or when the
project's design system already dictates the answer.

## Research protocol (mandatory order)

1. **Frame the problem in product terms.** What is the screen for, who uses it,
   what decision does it support, what must be visible without scrolling?
2. **Find 3–5 references.** Start with *styles* for visual language, then
   *screens* for layout and *flows* for multi-step experiences.
3. **Extract, don't copy.** From each reference note only: layout skeleton,
   hierarchy, density, type scale, palette logic, one detail worth borrowing.
   Never copy branding, illustrations, copy or logos.
4. **Choose one primary direction** and at most two secondary details. Write the
   decision down as tokens before writing markup.
5. **Implement** the structure first, then the tokens, then motion.
6. **Self-review** against the checklist at the bottom.

## Using the site

- Tag search combines facets: page type + UX pattern + UI element (e.g.
  "pricing page annual monthly toggle", "empty state", "data table with
  filters").
- Text search finds untagged content ("notion login").
- Search by image finds visually similar screens from a screenshot.
- *Styles* give intent, palette, fonts, spacing and do/don't rules; *screens*
  give concrete composition; *flows* give step-by-step patterns with the user's
  goal and the system response at each step.
- Research mode returns analysis and reasoning for a described task.

## Refero MCP (official, read-only)

```json
{
  "mcpServers": {
    "refero": {
      "type": "http",
      "url": "https://api.refero.design/mcp"
    }
  }
}
```

- Read-only; OAuth on first connect; live research needs a paid Refero plan.
- Typical tools: site search, style search + style detail, screen search +
  screen detail, flow search + flow detail.
- Use `response_format: "json"` when you need to reason over metadata
  (palette, typography, spacing, patterns) instead of prose.
- The vendor also publishes an official agent skill
  (`referodesign/refero_skill`) with bundled craft references; if it is already
  installed, prefer it and keep this skill's protocol.

## Offline fallback

If neither the MCP nor the site is reachable:

- Say so explicitly instead of silently inventing "references".
- Use structural heuristics: one clear primary action per view; asymmetric
  layouts over centered stacks; a 4/8 px spacing scale; a 3–4 step type scale
  with one display size; restrained palette (one accent, neutral surface ramp).
- State the assumption in the hand-off so a human can swap references later.

## Design tokens to lock before coding

Write these down (in code as CSS variables / Tailwind theme, or in the plan):

- **Layout**: grid, max width, section rhythm, sidebar vs top navigation.
- **Type**: display / title / body / caption sizes + weights + line heights.
- **Colour**: surface ramp (3–5 steps), text ramp (3 steps), one accent, semantic
  states (success / warning / danger).
- **Space**: 4 px base scale; consistent section padding.
- **Radius and borders**: one radius scale, one border colour, one shadow level.
- **Motion**: duration tokens (e.g. 120/200/320 ms), one easing family, what
  actually animates.

## Anti-patterns (what "AI-generated" looks like)

- Centered hero + gradient blob + three feature cards with icons in circles.
- Every section the same height and rhythm regardless of content.
- Accent gradient applied to headings, buttons, borders and charts at once.
- Icon set mixed from three libraries; inconsistent stroke widths.
- Dense dashboards with no hierarchy: every card equal weight, no primary metric.
- Motion on everything, including static content, at the same duration.
- Placeholder copy shipped ("Lorem ipsum", "Feature one").

## Self-review checklist

- [ ] The primary action is obvious within 2 seconds.
- [ ] One clear focal point per view; the eye has a path.
- [ ] Type scale has deliberate contrast (not 14/15/16 everywhere).
- [ ] Spacing comes from one scale; alignment is consistent.
- [ ] Density matches the user's task (scan vs read vs operate).
- [ ] Empty, loading and error states are designed, not afterthoughts.
- [ ] Contrast meets WCAG AA; focus states visible; keyboard path complete.
- [ ] Motion is purposeful and reduced-motion safe (see `gsap`, `lenis`).
- [ ] Nothing borrowed is brand-specific to another product.
