# UI-DS-03 — Forms, validation and feedback

**Status:** implementation slice  
**Dependencies:** UI-DS-01 semantic design tokens; UI-DS-02 shared controls  
**Scope:** reusable frontend form primitives and client-side validation helpers

## Purpose

Give forms a consistent, accessible way to present field-level validation, a summary of invalid fields, and request feedback. The screen remains responsible for its own data, API operation, permission checks and business rules.

## Components and utilities

- `TextField` and `SelectField` keep their existing public props and native semantics; invalid fields use the semantic danger border and their error remains associated through `aria-describedby`.
- `TextAreaField` and `CheckboxField` extend the same label, help, error and accessible-association contract for multiline and boolean inputs.
- `FormErrorSummary` presents a text summary with links to invalid controls. Each item supplies the exact control ID, visible field label and localized error message.
- `FormNotice` presents success, error, warning or informational feedback with a matching live-region role. It does not perform requests or claim success; the calling screen renders it only after its own operation has a confirmed result.
- `validateForm` runs only the field rules supplied by a screen. Helpers cover required values, optional email values, minimum text length and regular-expression formats. Cross-field rules receive the complete values object.

## Interaction and accessibility rules

1. Every input has a visible label and a stable DOM ID.
2. Help and error text are connected with `aria-describedby`; invalid controls expose `aria-invalid`.
3. Error summaries use an alert region and link directly to each invalid control.
4. Success and informational notices use polite status regions; errors and warnings use alert regions.
5. Dismiss controls have an accessible name and a minimum 36px target; primary form controls retain the 44px target from UI-DS-02.
6. Required markers supplement, but do not replace, the native `required` attribute and a readable label.
7. Messages are supplied by the screen so Arabic and English copy remains localized.
8. Client validation is usability feedback only. The API remains authoritative for validation, permissions, branch scope and business rules.

## Submission and error handling

- Keep the current screen-owned API request and its existing idempotency, authentication and branch-context behavior.
- Do not automatically retry a failed write, translate a permission denial into success, or discard user-entered values.
- Keep server errors visible in the existing form context; map field errors only when the endpoint contract explicitly identifies the field.
- Prevent duplicate submission using the screen's existing pending state or shared button loading state.
- Render a success notice only after the API has confirmed the operation.

## Non-goals

- No API or backend validation changes.
- No schema, database, RBAC, authentication, branch-scope or financial workflow changes.
- No automatic migration of all existing feature forms in this foundation slice.
- No new dependencies, global notification host, toast timer, date picker or form-state framework.
- No replacement of existing feature-specific business validation.

## Validation

The focused suites cover field associations, error summary links, live-region semantics, dismiss behavior, optional and required validation, format rules and cross-field validation. Full CI remains the gate for strict TypeScript, frontend build, all unit tests and existing browser regressions.
