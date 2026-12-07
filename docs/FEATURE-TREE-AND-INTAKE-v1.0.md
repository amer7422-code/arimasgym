# ARIMAS GYM — Complete Feature Tree and Feature Intake Process v1.0

**Date:** 2026-12-07  
**Status:** TARGET CATALOGUE. Lists what a complete gym management system needs. "Built" means present and tested in `main @ 343d243`; everything else is planned or a candidate. Listing a feature here is **not** approval to build it.  
**Relation to other documents:** [MASTER-FEATURE-CATALOG.md](MASTER-FEATURE-CATALOG.md) keeps evidence for F-01…F-51 and stays authoritative for status. This tree reuses those IDs and adds candidates F-52 onward. Delivery order is set by [MASTER-DELIVERY-AND-ARCHITECTURE-PLAN-v1.0.md](MASTER-DELIVERY-AND-ARCHITECTURE-PLAN-v1.0.md) §5 (phases P0–P8). Open-source references are from [OPEN-SOURCE-SURVEY.md](OPEN-SOURCE-SURVEY.md) (codes G1–G19, W1–W4, D1–D3).

## Sources

- **Open source (survey of 2026-12-04):** Gymie (G1, MIT), LaraGym (G2, MIT), GymOS (G4, GPL-3.0, broadest list incl. Arabic/RTL and access devices), studio-os (G5, MIT, booking/waitlist), Tandava (G6, AGPL), ActioLift (G7, MIT, POS/stock), gymdesk (G11, MIT), Dojo (G12, AGPL), wger (W1, AGPL), workout-cool (W2, MIT), openGym (W3, AGPL), Odoo gym modules.
- **Commercial products (feature lists only, public marketing and review pages):** Mindbody, ABC Glofox, PushPress, Wodify, Zen Planner, WellnessLiving, Zenoti, GymMaster, TeamUp, Gym Engine (Optimum). Their claims were not verified against a running product.
- **Owner material:** `docs/plan/` package and the Gym Engine comparison of 2026-12-07.

Status key: **Built** · **Partial** · **Planned** (in master plan/backlog) · **Candidate** (not yet committed) · **Decision** (needs an owner/legal decision first).  
Phase key: P0–P8 as in the master plan (P2 core, P3 experience/clients, P4 scheduling/PT, P5 commerce, P6 HR, P7 engagement/analytics, P8 devices/offline/AI).

## 1. Feature tree

### 1.1 Organization and branches
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-01 | Branches: details, time zone, currency, activate/deactivate | Built | — | — |
| F-52 | Branch opening hours, holidays and closures (affect access and booking) | Candidate | P2 | G4 |
| F-53 | Branch-level price and policy overrides under organization defaults | Candidate | P3 | Glofox multi-location |
| F-54 | Rooms, zones and resources (studios, courts, pools) | Planned | P4 | G5, Mindbody |
| F-55 | Facility services catalogue (lockers, towels, parking, sauna) | Candidate | P5 | G4 |

### 1.2 Identity, security and staff access
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-02 | Staff roles and per-branch assignments, per-branch permissions | Built | — | — |
| F-56 | Staff MFA (TOTP), recovery codes, owner recovery | Partial (local branch, unpushed) | P1 | G12 |
| F-57 | Session list and remote sign-out; idle timeout | Candidate | P3 | G12 |
| F-58 | Custom roles built from permissions | Candidate | P3 | G1 |
| F-59 | Feature switches per branch (module activation) | Planned | P3 | G12, master plan §4.9 |
| F-10 | Append-only audit log | Built | — | — |

### 1.3 Members and CRM
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-03 | Member profiles, search, transfer between branches | Built | — | — |
| F-39 | Emergency contacts and member alerts (medical/behaviour flags) | Partial | P2 | G12 |
| F-60 | Family/household accounts, guardians for minors, shared payer | Candidate | P3 | G12, Mindbody |
| F-61 | Member photo and identity check at reception | Candidate | P3 | GymMaster |
| F-62 | Member documents and attachments | Candidate | P3 | master plan §4.6 |
| F-32 | Leads and follow-ups | Built | — | G1 |
| F-63 | Lead pipeline stages, sources, conversion reporting | Candidate | P7 | TeamUp, PushPress |
| F-64 | Trial / intro offers tied to leads | Candidate | P3 | Glofox |
| F-40 | Public/QR self-registration with staff approval | Planned | P3 | G4, G12 |
| F-38 | Risk and profile-completeness indicators | Planned | P7 | G4, G12 |
| F-65 | Referrals and referral rewards | Candidate | P7 | Mindbody, PushPress |
| F-66 | Member notes, tags and segments | Candidate | P3 | TeamUp |
| F-67 | Corporate/group memberships with billing contact | Candidate | P5 | Zenoti |

### 1.4 Membership products and subscriptions
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-04 | Plans, branch availability, access level | Built | — | — |
| F-05 | Sale, renewal, freeze, unfreeze, cancel | Built | — | — |
| F-18 | Trial memberships and day passes | Planned | P2 | G4 |
| F-31 | Class packs / session bundles | Planned | P4 | G5 |
| F-68 | Guest passes and bring-a-friend | Candidate | P3 | Mindbody |
| F-69 | Contracts: minimum term, notice period, cancellation fee | Decision | P3 | Glofox, ABC |
| F-70 | Recurring billing and auto-renewal (needs payment gateway) | Planned | P5 | G4, G11 |
| F-71 | Upgrades/downgrades with proration | Candidate | P3 | Mindbody |
| F-72 | Off-peak / time-restricted plans | Candidate | P3 | GymMaster |
| F-73 | Gift cards and vouchers | Candidate | P5 | Mindbody, Zenoti |
| F-74 | Promotions and discount codes with limits | Candidate | P3 | Glofox |

### 1.5 Access and attendance
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-07 | Manual check-in with ALLOWED/DENIED reasons | Built | — | — |
| F-08 | Signed short-lived member QR | Built | — | — |
| F-37 | Outstanding-balance access policy | Built | — | G4 |
| F-42 | Kiosk attendance mode | Partial | P3 | G6 |
| F-36 | Live occupancy and peak-hour maps | Planned | P7 | G4, G8 |
| F-20 | Turnstiles, face, fingerprint (device gateway) | Planned | P8 | G4 (ZKTeco) |
| F-44 | NFC/RFID member cards | Planned | P8 | G8 |
| F-75 | Check-out and visit duration | Candidate | P7 | G8 |
| F-76 | Access zones per plan (pool, spa, ladies' hours) | Candidate | P3 | GymMaster |

### 1.6 Scheduling, classes and personal training
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-29 | Class timetable, recurring classes, instructor substitution | Planned | P4 | G5 (MIT), G6 |
| F-30 | Capacity, waitlist, automatic promotion, cancellation window | Planned | P4 | G5 (MIT) |
| F-77 | Late-cancel and no-show penalties | Candidate | P4 | Mindbody |
| F-16 | Personal-training packages and appointments | Planned | P4 | G4 |
| F-43 | Trainer portal: schedule, clients, notes | Planned | P4 | G5, G15 |
| F-78 | Trainer availability and booking rules | Candidate | P4 | G6 |
| F-79 | Court/resource booking (e.g. squash, padel) | Candidate | P4 | Zenoti |
| F-80 | Events, workshops and challenges with tickets | Candidate | P7 | G6 |

### 1.7 Training and wellness
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-46 | Workout programs with progression | Planned | P7 | W1, W2 (MIT), W3 |
| F-47 | Arabic exercise library (own content; licensed media) | Planned | P7 | D1–D3 (licence limits) |
| F-45 | Body measurements and progress photos | Planned | P7 | W1, G8 |
| F-17 | Nutrition plans | Planned | P7 | W1 |
| F-81 | Fitness assessments and health screening (PAR-Q) | Decision | P4 | Mindbody; health-data consent |
| F-82 | Workout logging and leaderboards | Candidate | P7 | Wodify, PushPress |
| F-83 | Wearables/InBody import | Candidate | P8 | Zenoti |

### 1.8 Finance
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-06 | Payments, refunds, cash sessions, invoices, credit notes, allocations | Built/Partial | P2 | — |
| F-84 | Revenue recognition policy (deferred vs sale-time) | Decision | P2 | CORE-FIN-001 |
| F-85 | Tax/VAT rates and e-invoicing where legally required | Decision | P2 | local law |
| F-21 | Online payment gateways and payment links | Planned | P5 | G12 |
| F-86 | Dunning: failed-payment retries and arrears reminders | Candidate | P5 | G12, Glofox |
| F-33 | Expenses and petty cash | Planned | P5 | G1 |
| F-87 | Bank deposit and reconciliation | Candidate | P5 | — |
| F-88 | Accounting export (chart of accounts mapping) | Candidate | P5 | Mindbody |
| F-24 | CSV/XLSX/PDF export, printable receipts | Partial | P3 | — |

### 1.9 Commerce, POS and inventory
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-19 | POS sales at reception, barcode scanning, receipts | Planned | P5 | G4, G7 (MIT) |
| F-89 | Product catalogue, variants, prices per branch | Planned | P5 | G7 |
| F-90 | Stock per branch, movements, counts, low-stock alerts | Planned | P5 | G7 |
| F-49 | Suppliers and purchase orders | Planned | P5 | G4 |
| F-91 | Café/bar menu and shift cash | Candidate | P5 | G4 |
| F-92 | Online shop for members | Candidate | P7 | Mindbody |

### 1.10 HR and operations
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-34 | Employee attendance and shifts | Planned | P6 | G1 |
| F-25 | Leave and advances | Planned | P6 | G1 |
| F-22 | Trainer commissions and payroll | Decision | P6 | G6, G10 |
| F-93 | Staff certifications and expiry tracking | Candidate | P6 | G12 |
| F-48 | Equipment register and maintenance work orders | Planned | P6 | G9 |
| F-94 | Incidents and accident reports | Candidate | P6 | — |
| F-95 | Cleaning and opening/closing checklists | Candidate | P6 | — |
| F-96 | Lost and found | Candidate | P6 | — |

### 1.11 Communication and engagement
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-15 | Renewal reminders | Planned | P3 | G1 |
| F-35 | Message templates and automation rules | Planned | P7 | G1, G4 |
| F-51 | WhatsApp messaging automation | Decision | P7 | G4 |
| F-97 | SMS and e-mail channels with consent and opt-out | Planned | P3 | — |
| F-98 | Push notifications to member app | Planned | P3 | Glofox |
| F-50 | Internal announcements | Planned | P7 | G10 |
| F-99 | Surveys and NPS | Candidate | P7 | Zenoti |
| F-100 | Loyalty points, badges, milestone celebrations | Candidate | P7 | PushPress |
| F-101 | Marketing campaigns and win-back lists | Candidate | P7 | Mindbody, TeamUp |

### 1.12 Client applications
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-14 | Staff web console (current) | Built | — | — |
| F-102 | Admin dashboard in React + TypeScript (gradual) | Planned | P3 | master plan |
| F-13 | Member API (OTP, profile, QR, visits) | Partial | P3 | — |
| F-26 | Branded member mobile app | Planned | P3 | G4 PWA, Glofox |
| F-103 | Staff mobile app (reception, trainer) | Planned | P3 | G4 |
| F-27 | Public website, branch pages, online join | Candidate | P7 | — |
| F-12 | Arabic/English, RTL/LTR | Partial | P3 | G4 |

### 1.13 Compliance and data
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-41 | Digital waiver and signed consent | Planned | P3 | G5, G12 |
| F-104 | Data retention, export and deletion requests | Decision | P3 | master plan §4.6 |
| F-11 | CSV import with dry run | Built | — | G5 |
| F-105 | Import from other gym systems (mapping templates) | Candidate | P3 | G6 |

### 1.14 Reporting and analytics
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-09 | Summary, expiring, debtors, trial balance | Built | — | — |
| F-23 | Churn, retention and peak-usage analytics | Planned | P7 | G4 |
| F-106 | Sales, class attendance and trainer performance reports | Candidate | P7 | Mindbody |
| F-107 | Owner dashboard with KPIs per branch | Planned | P3 | Zenoti |
| F-108 | Scheduled report e-mails | Candidate | P7 | — |

### 1.15 Platform, devices and AI
| ID | Feature | Status | Phase | Reference |
|---|---|---|---|---|
| F-109 | Outbox, background jobs and retries | Planned | P3 | master plan §4.5 |
| F-110 | Public API and webhooks for integrations | Candidate | P7 | PushPress |
| F-111 | Device gateway (QR readers, turnstiles, printers, scanners) | Planned | P8 | G4 |
| F-112 | Offline reception mode with sync | Planned | P8 | G17 |
| F-28 | Management AI assistant (read-only first) | Planned | P8 | AI architecture doc |
| F-113 | Backup, restore drill, monitoring | Partial (local branch, unpushed) | P1 | — |

## 2. Feature intake: "develop feature X"

When the owner asks for a feature, the agent runs these steps in one PR per feature. No step is skipped because the request is short.

1. **Locate.** Find the feature in §1 (or add it with a new F-ID). Read its row in MASTER-FEATURE-CATALOG and the backlog task; check open PRs and local branches for overlap.
2. **Specify.** Write the brief in the PR: user stories, business rules, data, API, screens, permissions and branch scope, audit events, finance/ledger effects, acceptance tests. List open questions; questions that only the owner can answer (money, law, privacy) stop the work until answered.
3. **Research current sources** (on the day of the request, never from memory):
   - Re-check the open-source references in §1: latest release/commit, licence file, maintenance activity.
   - For libraries, look up the latest stable version and its documentation (npm registry, GitHub releases, Context7), changelog and breaking changes, open security advisories.
   - Compare at least two commercial products' public descriptions of the feature for missing rules.
4. **Licence gate** (from OPEN-SOURCE-SURVEY §1):

   | Licence | Allowed use |
   |---|---|
   | MIT, Apache-2.0, BSD, ISC | Depend on it; copy code with its licence notice kept |
   | MPL-2.0, LGPL | Depend on it unmodified; no copying into our files without review |
   | GPL, AGPL | Ideas and feature rules only; no code, no dependency |
   | No licence, "proprietary", "educational only" | Ideas only |
   | Data/media with separate terms | Not used until the owner accepts the terms |

5. **Dependency gate** for any new package: latest stable version pinned exactly; maintained (recent release, more than one maintainer or an organization); no high/critical advisory (`npm run audit:gate`); size and transitive dependencies acceptable; a short justification in the PR. Prefer the platform or an existing dependency over a new one.
6. **Adapt, do not paste.** Fit the feature to our rules: single organization with branches (no `tenant_id`), branch scope and per-branch permissions, append-only audit, idempotency on money writes, the ledger as the only financial truth, expand-only migrations first.
7. **Build with tests.** Unit, e2e (including a negative cross-branch test), browser test for new screens, OpenAPI and `api:verify` for new routes, RBAC matrix, event catalogue, feature catalogue, backlog and this tree updated in the same PR.
8. **Verify and hand over.** Full CI green; for migrations, a Neon backup branch and rehearsal before merge; a PR summary with sources consulted (URL, version, date, licence), decisions taken, and what was not verified. No merge or deploy without the owner's approval.

### What "latest version" means here

- For a **library**: the newest stable release on the day of intake, checked against its changelog for breaking changes, and pinned. Dependabot proposes later updates.
- For an **open-source product** used as a reference: its newest release or default-branch commit on the day of intake, used for ideas and rules within the licence gate; we never vendor a whole product into this system.
- Every source used is recorded in the PR with its version and the date it was checked.
