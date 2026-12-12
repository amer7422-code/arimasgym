# ARIMAS GYM — Dashboard and Product Architecture Direction

**Date:** 2026-12-07 · **Source:** owner direction in chat (19:17 Cairo), recorded verbatim in substance.  
**Status:** DIRECTION RECORDED; review below. **Nothing here is implemented.** The current console is `admin/` (one 1,300-line vanilla-JS file, Arabic RTL, strict CSP), described screen by screen in [DASHBOARD-SCREEN-MAP.md](DASHBOARD-SCREEN-MAP.md).  
**Process:** every UI phase below goes through the [Feature Development Lifecycle](FEATURE-DEVELOPMENT-LIFECYCLE.md) (#87).

## 1. Principle

**One Core – Modular Domains – Unified Experience – Contextual AI**

- One shared core.
- Functionally separate, connected domains.
- One interface with a clear menu.
- Pages follow business domains, not table names.
- One central member profile.
- Permissions per action, branch and data.
- AI is an assisting layer, never a replacement for system rules.
- A design that grows without rebuilding the whole UI.

## 2. Growth tree

```
ARIMAS CORE: identity · permissions · branches · settings · audit · integration engine
 ├─ Member Management          ├─ Classes & Scheduling     ├─ Reports & Analytics
 ├─ Membership & Sales         ├─ Training & Fitness       └─ AI Intelligence
 ├─ Finance                    ├─ Retail & Inventory
 ├─ Access & Attendance        └─ Staff & HR
Workflow & integration layer: business rules · events · notifications · tasks · audit · APIs
Smart UI: dashboard · module pages · tables · forms · details · actions
```

Each feature descends through the same chain before it gets a screen:

1. Domain
2. Module
3. Functions
4. Relations
5. Business rules
6. API and database
7. UI: list → profile → detail tabs → actions

A screen never owns data that another module owns without an explicit integration contract.

## 3. Navigation (information model, not final)

Collapsible side menu, grouped by function. Not every function goes in the main menu.

| Group | Items |
|---|---|
| Dashboard | Overview: home, KPIs, alerts, tasks |
| Club management | Members · Subscriptions · Plans & prices · Sales & registration |
| Daily operations | Attendance & access · Classes & schedules · Trainers & training · Branches & opening hours |
| Finance | Overview · Invoices & collection · Cash boxes & accounts · Expenses & journals · Financial reports |
| Retail & inventory | POS · Products · Stock & warehouses · Purchasing & suppliers |
| Team | Staff · Roles & permissions · Attendance & shifts |
| Intelligence & analytics | ARIMAS AI assistant · Club analytics · Forecasts & recommendations |
| System | Club settings · Branch settings · Audit log · Integrations & devices |
| Account | Role, permissions, branch |

## 4. Page template

| Layer | Purpose |
|---|---|
| Page header | Page name, description, current branch |
| KPI cards | The module's key indicators |
| Toolbar | Search, filters, commands |
| Main content | Table, cards or calendar |
| Detail view | The full record |
| Action panel | Add, edit, actions |
| Activity timeline | History of events and changes |
| Related records | Links to other modules |

A page uses only the layers its job needs.

## 5. AI in the dashboard

AI works in five layers:
1. **AI dashboard:** summaries and patterns.
2. **Contextual AI:** help inside the page the user is on.
3. **Predictive AI:** expirations, crowding, stock.
4. **Operational AI:** suggested tasks, with human approval.
5. **Management copilot:** answers within the user's permissions.

It starts read-only. It cannot collect money, change a balance, post a journal or grant entry. It cannot see branches outside the user's scope. The system works if the provider is down. Governed by [AI-ARCHITECTURE-AND-GOVERNANCE-v1.0.md](AI-ARCHITECTURE-AND-GOVERNANCE-v1.0.md) (#83).

## 6. One reference record per entity

The member profile is the single reference. Subscriptions, finance, attendance and training display it; none copies it. Activity, notifications, reports and analytics hang off one event history.

Example, a subscription sale:
1. Select the member.
2. Validate the plan and the branch price.
3. Create the subscription and the invoice.
4. Record collection when it happens.
5. Post the journal entries.
6. Update entitlement.
7. Show the sale in the member profile and the branch reports.
8. AI analyses it afterwards.

Transaction and consistency boundaries are decided in design; this is not one database transaction.

## 7. Role workspaces

| Role | Home page |
|---|---|
| Owner | Overall performance, branches, revenue, risks |
| Branch manager | Operations, members, staff, performance |
| Reception | Register, renew, search, check-in |
| Accountant | Invoices, collection, cash boxes, reports |
| Trainer | Classes, training schedule, permitted client files |
| Inventory | Products, sales, stock, suppliers |
| System admin | Users, roles, settings, audit |

All roles use the same modules and data, differing by permission and branch scope. There are no separate internal apps.

## 8. Global patterns to emulate (not copy)

- Navigation by domain
- Role-based workspace
- Unified member profile
- Contextual actions
- Global search
- Configurable dashboard
- Activity timeline
- Progressive disclosure
- AI copilot
- Responsive design

## 9. Phases

| Phase | Work | Gate |
|---|---|---|
| UI-00 | Audit every current screen and function | Current-state map |
| UI-01 | Information architecture | Dashboard map |
| UI-02 | Design system | Component library |
| UI-03 | App shell | Navigation and permissions |
| UI-04 | Dashboard | Correct, scoped KPIs |
| UI-05 | Members and subscriptions | Integrated with the core |
| UI-06 | Finance and collection | Financial data integrity |
| UI-07 | Attendance and operations | Permissions and access integrity |
| UI-08 | Retail, staff, reports | Module integration |
| UI-09 | AI experience | Safety and accuracy |
| UI-10 | Responsive and accessibility | Device tests |
| UI-11 | Gradual release | Monitoring and final acceptance |

Next step: **UI-00 Dashboard & Feature Architecture Audit**. It maps the current system from the database through services, API, screens and buttons to actions, and compares it with this target. The result is the **ARIMAS Dashboard Blueprint**, built on the current repository and with no duplicated functions.

---

## 10. Implementer review (Claude, 2026-12-07)

**Agreed:**
- Domain navigation.
- A single member profile.
- Role workspaces on shared data.
- AI as a read-only, scoped layer.
- Phase-by-phase delivery through the FDL.
- Starting with an audit rather than a redesign.

These match the existing architecture rules: a modular monolith, one owner per table, and authorization on the server.

**Points to settle, from the current repository:**

| # | Point | Recommendation |
|---|---|---|
| R1 | The new UI is in practice the **React migration** that is still undecided (D-C in the plan; master plan §11 "React migration timing"). | Decide the stack in UI-02/UI-03 (proposal: React + TypeScript + Vite, built to static files served by the same NestJS app, so the strict CSP and single deploy stay). |
| R2 | Big-bang replacement would put working screens at risk. | **Strangler approach.** The new shell is served next to `admin/`. Modules move one at a time, each with its old screen kept until the new one passes acceptance. Then the old screen is removed. |
| R3 | The menu lists domains that do not exist (POS, inventory, HR, AI, classes). | The menu shows **only implemented modules the user has permission for**. No "coming soon" entries, which would suggest features that are not there. |
| R4 | Hiding a menu item is not authorization. | Unchanged rule: the server decides. The menu is derived from `/auth/me` branch permissions (per-branch, #78). |
| R5 | Dashboard KPIs and role home pages need data that partly exists (`/reports/summary`, expiring, debtors, trial balance). | KPIs come from **server-side aggregates in branch scope**, never computed in the browser. UI-04 lists the new report endpoints it needs. |
| R6 | Global search and the activity timeline have **no backend** today. | Global search: a new scoped search endpoint, designed in UI-03/04. Timeline: built from `audit_logs` plus domain events, with privacy rules (who may see which events). |
| R7 | Arabic-only today; F-12 asks for English/LTR. | Design system with RTL first and LTR from the start (logical CSS properties). The dark theme waits until the component library exists. |
| R8 | Phone use. | The dashboard is responsive. Member and staff mobile apps stay separate products (F-26, F-103) on the same API. |
| R9 | UI-00 should not redo work already recorded. | Start from `DASHBOARD-SCREEN-MAP.md`, `ADMIN-ACTION-CATALOG.md`, `API-CONTRACT-CATALOG.md`, `openapi.json` and the RBAC matrix. Verify them against the code, then add the missing layers: button → route → service → table. |
| R10 | Released features (F-52, F-53) and F-54 (awaiting release) sit in "Branches & opening hours" and "Plans & prices". | They stay as they are now and move into the new shell in UI-05/UI-07. |

**Decisions needed from the owner before UI-02:** R1 (stack), R2 (strangler), R3 (only built modules in the menu).
