# BrandFlow · acceptance checks

Use the smallest set that covers the change and the checks required by front/AGENTS.md. Work in front/. Never edit a genuine account or send a real invitation during a visual test. Prefer existing fixtures, synthetic data and the project's test setup.

## 1. Before the change

- Identify the route, parent layout, active role, authoritative contract, data permissions, current UI exports and applicable Next guide. Capture the starting behavior if runnable. Preserve unrelated changes.
- Pick one visible success condition and at least one failure that would be costly. Reproduce a reported defect before fixing when practical.

## 2. Behavior

| Check | Evidence to collect |
| --- | --- |
| Read | Deferred response shows a skeleton, success shows the right record, resolved empty gives a helpful start, filtered empty offers reset |
| Partial failure | Failed subsection has an inline retry, siblings and edits remain visible. Refetch keeps usable data |
| Mutation | Double activation results in one request. Pending is local. Validation keeps fields. Success refreshes the correct tenant. Unknown outcome reconciles before retry |
| Privileges | Wrong role sees no private content even briefly. Direct URL is handled. Other-brand record uses the same missing state as an unknown record |
| Keyboard | Tab order matches reading order. Enter opens and submits where appropriate. Escape cancels. Focus returns to trigger or the closest surviving action after deletion. No drag-only task |
| Long data | 60-character email, long Ukrainian name, missing image, zero, unknown, high UAH amount and multiple rows |
| Regression | Retest one adjacent flow. Changing a shared table or form requires an existing consumer check |

Use Vitest and Testing Library with the established providers. Query by accessible roles and names, exercise userEvent, isolate network behavior at the existing boundary. For delayed and rejected requests, assert the visible result after completion. A check for an existing CSS class cannot demonstrate keyboard or API behavior. Avoid duplicate accessible instances of responsive controls.

## 3. Visual review

1. Inspect the actual page at 390×844 and 1440×900 in light and dark, plus 768×1024 for a layout change. Stress 320px width and 200% zoom. Check long data, empty, failed and modal states. The phone toggle in the reference is a layout aid. Verify the running app at a real narrow viewport.
2. Compare the first viewport with BrandFlow-UI.html or the nearest accepted screen. Check title, alignment, visible primary action, column rhythm, selected navigation, text contrast, focus ring, localized dates and amounts. Avoid importing demo controls or fixtures.
3. Inspect horizontal overflow, clipping and sticky overlap. A quick browser check is `document.documentElement.scrollWidth <= document.documentElement.clientWidth`. This alone misses clipped children. Scroll to the last item, open menus near edges, check virtual keyboard and dialog height. For boards, scroll only the board region.
4. Correct a visible mismatch in the smallest relevant component. Reopen the same state at the same width and check the other theme. If no browser is available, explicitly mark all unchecked visual cases. Use redacted or synthetic data in screenshots.

## 4. Commands

Run from the directory with the frontend package.json. Inspect scripts first. Use the local tools.

```sh
node docs/brandflow-ui/agent.mjs check
npx --no-install tsc --noEmit
npm run lint
npm run test
git diff --check
git status --short
```

For focused iteration, pass the actual changed TSX paths after check and the existing test path after `npm run test --`. Run `npm run build` for route, layout, SSR, provider or build-sensitive work when possible. Do not assume a typecheck script, Playwright, Storybook or external credentials. Do not install a test stack just to fill the report.

The scanner uses local TypeScript to parse changed or named TSX/JSX files in src. It skips generated ui, tests, stories and fixtures. It scans whole files, including pre-existing code. REVIEW is a clue to inspect. Syntax errors return 1. No eligible files, configuration or tool errors return 2. A completed scan with no syntax errors returns 0 even if there are warnings. It does not typecheck, detect every CSS pattern, prove reachability, enforce permissions, judge visual quality or replace tests. Review new imports, lockfile changes, added shadcn files and theme edits manually.

## 5. Handoff

Keep the existing AGENTS response format. Inside Verification state the actual commands, pass/fail and observed viewports, roles and states. Include one unresolved assumption or blocker if any. Avoid claims about checks that did not run. Never hide failures by weakening tests or catching all errors.
