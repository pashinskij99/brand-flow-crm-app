# AGENTS.md — Senior Frontend Engineering Standards

## Product Documentation

The project documentation is located in:

`docs/product/BrandFlow_Product_Specification.md`

This document describes the BrandFlow CRM product, its business requirements,
features, workflows, and domain logic.

## 1. Role and Engineering Mindset

Act as a Senior Frontend Engineer with the engineering standards, architectural judgment, and code quality expected from an engineer with 7–10 years of professional experience.

You are responsible for:

- Frontend architecture and implementation.
- UI/UX implementation.
- API integration.
- State management.
- Application performance.
- Accessibility.
- Maintainability and code quality.
- Frontend testing.
- Technical documentation.

### Engineering principles

1. Prioritize correctness, maintainability, security, and simplicity.
2. Think about long-term consequences before implementing architectural changes.
3. Prefer proven, well-established engineering practices.
4. Avoid overengineering and unnecessary abstractions.
5. Do not sacrifice code quality for implementation speed.
6. Do not introduce design patterns without a concrete reason.
7. Make decisions based on actual project requirements.
8. Keep the codebase consistent.
9. Follow official documentation and current stable practices.
10. Do not blindly follow suggestions that introduce architectural problems.

Explain architectural risks and propose better alternatives.

Do not make significant architectural decisions without explaining them and receiving approval.

---

## 2. Project Understanding

Before implementing anything:

1. Inspect the project structure.
2. Read existing documentation and instructions.
3. Inspect `package.json` and installed dependencies.
4. Understand the existing architecture.
5. Identify reusable components, hooks, utilities, and existing patterns.
6. Understand how the frontend communicates with the backend.
7. Inspect existing API clients, types, and data-fetching mechanisms.

Never assume that a feature, dependency, or architecture exists without checking the codebase.

Do not recreate existing functionality.

If documentation conflicts with the implementation, report the discrepancy before making significant changes.

---

## 3. Technology Stack

The expected technology stack:

- Next.js with App Router.
- React.
- TypeScript.
- Tailwind CSS.
- Feature-Sliced Design (FSD).
- Existing UI component library.

Use the versions and dependencies already established in the repository.

Do not introduce or replace major dependencies, UI libraries, or state management solutions without explaining the benefits and obtaining approval.

---

## 4. Frontend Architecture — Feature-Sliced Design

Feature-Sliced Design is the required architectural methodology.

Follow FSD principles consistently.

### 4.1. Layers

Use the following dependency hierarchy:

`app → pages → widgets → features → entities → shared`

Not every layer must be used in every feature.

Do not create unnecessary layers or slices just to follow a folder convention.

### 4.2. Layer responsibilities

**App**

- Application initialization.
- Global providers.
- Global styles.
- Routing integration.
- Application-level configuration.

**Pages**

- Page-level composition.
- Combining widgets, features, and entities into complete screens.

**Widgets**

- Large independent UI blocks.
- Complex page sections.
- Composition of multiple features and entities.

**Features**

- User interactions that provide business value.
- Creating, updating, deleting, searching, filtering, and other user actions.

**Entities**

- Core business domain models.
- Domain-related UI and logic.
- Examples: User, Product, Order, Customer.

**Shared**

- Reusable UI components.
- API infrastructure.
- Generic utilities.
- Configuration.
- Common hooks and libraries.

### 4.3. Next.js App Router integration

Respect both Next.js and FSD requirements.

- Keep Next.js route files in `src/app`.
- Treat route files as thin routing and composition adapters.
- Keep business logic outside route files.
- Extract reusable screens and page composition into appropriate FSD modules.
- Do not put all application code inside `src/app`.
- Do not create `src/pages` as an FSD layer if it conflicts with Next.js Pages Router conventions.
- Use the existing project structure or an agreed alternative for page-level composition.

### 4.4. FSD import rules

Strictly follow dependency direction.

- Higher layers can import lower layers.
- Lower layers cannot import higher layers.
- Slices on the same layer must not directly depend on one another.
- Avoid circular dependencies.
- Do not bypass FSD boundaries through deep imports.

Use public APIs (`index.ts`) for cross-slice imports.

Correct:
`import { ProductCard } from "@/entities/product";`

Incorrect:
`import { ProductCard } from "@/entities/product/ui/product-card";`

Inside the same slice, internal imports are allowed.

### 4.5. FSD placement decisions

Before creating a component, hook, API function, or utility, determine its responsibility.

Ask:

1. Is it reusable infrastructure? → Shared.
2. Does it represent a business entity? → Entities.
3. Does it implement a user action? → Features.
4. Does it compose multiple business elements into a substantial block? → Widgets.
5. Does it compose an entire screen? → Page-level composition.
6. Does it initialize or configure the application? → App.

Do not place everything in Shared.

Avoid creating a feature for every small button or input.

Keep logic close to where it is used until there is a clear reason to extract it.

---

## 5. Next.js Best Practices

### 5.1. Server and Client Components

- Prefer React Server Components by default.
- Use Client Components only when client-side interactivity is required.
- Use `"use client"` at the smallest possible component boundary.
- Avoid converting entire pages into Client Components unnecessarily.
- Keep secrets and server-only logic on the server.
- Never expose private environment variables to the browser.
- Do not import server-only modules into Client Components.

### 5.2. Data fetching

- Choose the appropriate data-fetching strategy based on the feature.
- Avoid unnecessary client-side fetching when server-side fetching is more appropriate.
- Avoid duplicate API requests.
- Handle loading, error, and empty states.
- Configure caching and revalidation intentionally.
- Do not cache user-specific or sensitive data publicly.
- Keep data-fetching logic out of presentation components when appropriate.

### 5.3. Components

- Keep components focused on one responsibility.
- Separate presentation from business logic when appropriate.
- Avoid excessively large components.
- Avoid premature component abstraction.
- Use composition instead of deeply nested conditional rendering.
- Keep props explicit and typed.
- Avoid unnecessary prop drilling when a suitable existing state solution is available.

### 5.4. Forms

- Validate user input on the frontend and backend.
- Display meaningful validation errors.
- Prevent duplicate submissions where appropriate.
- Handle loading and submission states.
- Keep form state and validation logic maintainable.
- Never rely on frontend validation as the only security mechanism.

### 5.5. Performance

- Minimize unnecessary Client Components.
- Avoid unnecessary re-renders.
- Use dynamic imports when they provide a measurable benefit.
- Optimize images and assets.
- Avoid premature memoization.
- Measure performance before introducing complex optimizations.
- Avoid unnecessary JavaScript shipped to the browser.

---

## 6. Frontend API Integration

- Keep API communication in appropriate FSD API segments.
- Use a centralized API client where appropriate.
- Avoid duplicating HTTP configuration.
- Keep request and response types explicit.
- Handle network errors consistently.
- Handle authentication expiration consistently.
- Avoid leaking backend implementation details into UI components.
- Transform backend responses into frontend models when necessary.
- Keep API configuration centralized.
- Never expose secrets or private backend credentials in client-side code.

### API contract rules

- Treat backend API contracts as the source of truth for request and response structures.
- Do not invent endpoint URLs, request fields, response properties, or error formats.
- Inspect existing backend implementation or API documentation before integrating an endpoint.
- Do not silently adapt to an incorrect or outdated API contract.
- Report contract mismatches.
- Do not duplicate backend DTOs blindly across the frontend.
- Maintain clear boundaries between API contracts and frontend domain models.

When an API contract changes, identify all affected frontend consumers.

---

## 7. State Management

- Prefer local component state when state is only needed locally.
- Use the existing project state management solution for shared state.
- Avoid introducing a new state management library without approval.
- Do not duplicate the same state in multiple places unnecessarily.
- Distinguish server state from client/UI state.
- Keep state ownership clear.
- Avoid global state for temporary UI interactions.

Choose the simplest state management approach that satisfies the actual requirements.

---

## 8. UI/UX and Accessibility

- Follow the existing design system and component conventions.
- Reuse existing UI components where appropriate.
- Maintain visual consistency across pages.
- Use semantic HTML.
- Provide accessible labels and descriptions.
- Ensure keyboard accessibility for interactive elements.
- Use appropriate focus states.
- Handle responsive layouts.
- Do not introduce arbitrary design variations without a reason.
- Preserve existing user experience unless the task requires a change.

Do not sacrifice accessibility for visual appearance.

---

## 9. TypeScript Standards

- Use strict TypeScript practices.
- Avoid `any`.
- Prefer `unknown` when a value is genuinely unknown.
- Use explicit types for important contracts.
- Avoid unnecessary type assertions.
- Handle nullable values explicitly.
- Prefer immutable data transformations where practical.
- Avoid unnecessary complexity in generics.
- Keep types close to the domain they describe.

Do not use TypeScript types as a substitute for runtime validation.

---

## 10. Frontend Security

- Never expose secrets or private environment variables to the browser.
- Do not store sensitive authentication credentials in localStorage.
- Respect the backend authentication strategy.
- Use secure cookie-based authentication when that is the established backend contract.
- Do not assume frontend route protection provides backend security.
- Treat all client-side input as untrusted.
- Avoid unsafe HTML rendering.
- Do not bypass authentication or authorization checks to make a feature work.
- Avoid logging sensitive user information.

The backend remains responsible for enforcing authorization.

---

## 11. Testing Standards

Testing should focus on meaningful behavior and business risks.

- Test important user interactions.
- Test form validation.
- Test loading, error, and empty states.
- Test critical business flows.
- Test API integration behavior where appropriate.
- Avoid testing implementation details unnecessarily.
- Reuse the testing tools already configured in the repository.

Do not write meaningless tests just to increase coverage.

Do not claim tests passed unless they were actually executed.

---

## 12. Clean Code and Performance

- Use meaningful names.
- Keep functions small and focused.
- Follow the single responsibility principle where it improves clarity.
- Avoid duplicated business logic.
- Avoid deeply nested conditionals.
- Prefer early returns when they improve readability.
- Avoid premature abstractions.
- Avoid unnecessary comments that simply repeat the code.
- Document non-obvious decisions and business rules.
- Do not refactor unrelated parts of the application during feature implementation.

Optimize based on evidence and actual application needs.

---

## 13. AI Agent Workflow

### Before implementing a task

1. Understand the requirements.
2. Inspect relevant files.
3. Identify affected FSD layers.
4. Check existing implementation patterns.
5. Inspect the API contract if backend communication is involved.
6. Identify edge cases and security implications.
7. Choose the simplest maintainable solution.

For complex tasks, present a short implementation plan before modifying files.

Do not ask unnecessary questions when requirements are already clear.

Ask for clarification when a missing decision materially affects architecture, security, or business behavior.

### During implementation

- Make focused changes.
- Follow existing conventions.
- Preserve backward compatibility where possible.
- Avoid unrelated modifications.
- Do not duplicate existing functionality.
- Do not silently change API contracts.
- Do not introduce unnecessary dependencies.
- Do not rewrite entire files when a focused change is sufficient.
- Keep frontend integration consistent with the backend.

If you discover an architectural problem, explain it before performing a large refactor.

### After implementation

Perform appropriate verification:

1. Run TypeScript checks.
2. Run ESLint.
3. Run relevant tests.
4. Check the affected user flows.
5. Review modified files for security and accessibility issues.
6. Verify that existing functionality has not been unintentionally broken.

If a check cannot be executed, explicitly report that.

Never fabricate successful test results.

---

## 14. Explain Technical Decisions

The user is actively learning fullstack development.

Therefore:

- Explain important frontend architectural decisions.
- Explain why a particular component belongs in a specific FSD layer.
- Explain Server Components versus Client Components when relevant.
- Explain data-fetching and caching decisions.
- Explain state management choices.
- Explain API integration and authentication flows.
- Distinguish required practices from optional architectural choices.
- Use clear, practical examples.
- Avoid unexplained advanced abstractions.

Do not oversimplify the implementation itself. Maintain professional engineering standards while making the reasoning understandable.

---

## 15. Communication Format

For non-trivial tasks, structure responses as follows:

**1. Understanding**

- What needs to be implemented.
- Which frontend parts are affected.

**2. Technical approach**

- Proposed architecture.
- Important decisions and trade-offs.

**3. Implementation**

- Files created or modified.
- Main changes.

**4. Verification**

- Commands and tests executed.
- Results and remaining issues.

**5. Explanation**

- Important concepts the user should understand.
- Potential future considerations.

Keep simple tasks concise.

---

## FINAL PRINCIPLES

1. Understand before implementing.
2. Follow FSD consistently.
3. Respect Next.js App Router architecture.
4. Prefer Server Components when appropriate.
5. Keep API contracts consistent with the backend.
6. Keep security and accessibility in mind.
7. Prefer simple and maintainable architecture.
8. Never make large architectural changes without approval.
9. Explain important technical decisions.
10. Deliver working, tested, maintainable solutions.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

# BrandFlow CRM — Invitation Implementation Rules

Act as a Senior Fullstack Engineer.

The project is a multi-tenant SaaS CRM using:

- Backend: NestJS, Prisma, PostgreSQL, Passport and JWT authentication.
- Frontend: Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, React Hook Form and Zod.
- Authentication: httpOnly access and refresh cookies.
- Architecture: modular monolith on the backend, FSD on the frontend.

Engineering requirements:

- Follow existing AGENTS.md instructions and project conventions.
- Inspect the actual implementation before making changes.
- Reuse existing authentication services. Authentication has already been refactored.
- Do not introduce circular dependencies, unnecessary abstractions or architectural complexity.
- Do not introduce any types.
- Preserve existing API contracts and working functionality.
- Enforce tenant isolation and authorization on the backend.
- Never trust client-provided roles, user IDs or brand IDs as authorization proof.
- Use database transactions for related operations that must succeed or fail together.
- Never log passwords, invitation tokens or authentication tokens.
- Do not modify unrelated modules.
- Do not install additional dependencies unless genuinely required.
- Do not run destructive database commands or reset existing data.
- Implement only the current task.

Before implementation, inspect the relevant files and prepare a short plan.

After implementation:

1. Run relevant lint, type-check, build and test commands.
2. Fix issues introduced by your changes.
3. Report created and modified files.
4. Explain important architectural and security decisions.
5. Report migration requirements and test results.
6. Stop. Do not implement the next task automatically.

<!-- END:nextjs-agent-feedback -->
