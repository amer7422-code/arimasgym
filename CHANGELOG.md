# Changelog

Production releases of ARIMAS GYM (https://www.arimasgym.com). Newest first. Each entry names its PR, deploy and FDL record ([docs/FEATURE-DEVELOPMENT-LIFECYCLE.md](docs/FEATURE-DEVELOPMENT-LIFECYCLE.md)).

## 2026-12-07

### Added
- **F-53 Branch list prices for organization-wide plans** (#86, deploy `dep-dcbdk4rtqb8s73965v50`). A plan sold at every branch can have its own price at a branch, in that branch's currency. Admin → Plans → «أسعار الفروع». Inert until a price is set. Migration `20261207160000_plan_branch_prices` (additive). [Acceptance](docs/features/F-53/acceptance.md)
- **F-52 Branch opening hours, holidays and closures** (#85, deploy `dep-dcbdg5sipgvc73bgiqq0`). Weekly hours per branch, closure days, check-in refused with `BRANCH_CLOSED` when closed. Admin → Branches → «المواعيد». Inert until hours or closures are set. Migration `20261207150000_branch_hours_closures` (additive). [Acceptance](docs/features/F-52/acceptance.md)

### Earlier on 2026-12-07 (before this changelog)
- #81 CI on PostgreSQL 18 · #80 phone numbers left-to-right · #79 www domain and direct-host migrations · #78 per-branch permissions · #77 scrypt parameters · #76 CSP and HSTS · #74 immutable payments and closed cash sessions.
