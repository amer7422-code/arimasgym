# UI-DS-02 — ARIMAS shared component library

**Status:** first bounded control slice  
**Dependency:** UI-DS-01 semantic design tokens  
**Source:** `frontend/src/shared/ui/Controls.tsx`  
**Tests:** `frontend/src/shared/ui/Controls.test.tsx`

## Existing shared UI inventory

The React workspace already has reusable foundations. This work extends them instead of replacing them:

| Existing module | Responsibility | UI-DS-02 decision |
|---|---|---|
| `Primitives.tsx` | PageHeader, InlineAlert, LoadingState, EmptyState, Panel | Preserve existing API and consumers; do not create parallel equivalents |
| `liveSync/Skeleton.tsx` | SkeletonRows and PageSkeleton | Preserve offline-aware loading behavior |
| `Modal.tsx` | Existing focus and Escape-aware modal | Audit and test separately before changing |
| `AppIcon.tsx` | Central icon registry and section tones | Keep as the only section-icon registry |
| `appIcon.css` | Existing icon presentation modes | Do not introduce a competing icon system |
| `design-tokens.css` | Semantic design tokens (UI-DS-01) | Required styling foundation for new shared controls |

## First implementation slice

The initial controls are deliberately limited to stable, broadly reusable semantics:

### Button
- Variants: primary, secondary, tertiary and danger.
- Sizes: compact, standard and large; every size retains a 44px minimum touch target (large is 48px).
- Native button attributes are forwarded.
- Defaults to `type="button"` to avoid accidental form submission.
- Loading sets `aria-busy`, disables repeat activation and displays a decorative progress icon.
- Caller owns the async operation and reports completion; the component never claims success.

### TextField and SelectField
- Require a visible associated label.
- Support native attributes, required and disabled states.
- Optional help and error content are connected using `aria-describedby`.
- Invalid state is exposed through `aria-invalid`.
- Use native input/select semantics and remain keyboard-operable.

### StatusBadge
- Semantic tones: neutral, success, warning, danger and info.
- Requires visible child text; color is supplementary.
- Optional Lucide icon is decorative and hidden from assistive technology.

## Usage

```tsx
import { Button, StatusBadge, TextField } from '../../shared/ui/Controls';

<TextField label="اسم العضو" name="memberName" required />
<StatusBadge tone="success">نشط</StatusBadge>
<Button variant="primary" type="submit">حفظ</Button>
```

New controls consume UI-DS-01 semantic Tailwind utilities. They do not redefine brand colors, use inline styles, add a dependency, or change any business/API behavior.

## Explicit non-goals for this slice

- No migration of existing feature forms or buttons.
- No replacement of `Primitives.tsx`, `Modal.tsx`, or the existing icon registry.
- No global CSS rewrite.
- No new date picker, data table, drawer, toast system, permission gate or analytics SDK.
- No changes to API, RBAC, branch context, authentication, finance or database.
- No dependency additions.

## Validation

The focused Vitest suite covers button type/variant/loading behavior, label and help/error associations, native select semantics, and visible status text. The full CI pipeline remains the release gate for typecheck, unit tests, build and browser regression tests.

## Next component backlog (not implemented here)

1. Audit existing `Modal.tsx` against the dialog contract (focus containment, Escape policy, backdrop behavior, focus return).
2. Align `Primitives.tsx` styles with tokens without changing its public API or visual behavior unexpectedly.
3. Add a SearchField only after reconciling the existing dashboard/member live-search contracts.
4. Evaluate DataTable patterns against current server pagination, sorting and branch scoping before extracting.
5. Add toast/notice only if the current notification layer cannot meet the shared contract.
