# RBAC Permission Matrix

**Version:** 1.1  
**Date:** 2026-12-15 (SEC-RBAC-01 PR 1) — note (`2026-12-30`): `src/common/permissions.ts` now defines **159** permissions on `main @ 6fa1b61`; verify newer domain permissions directly in code and [`openapi.json`](./openapi.json).  
**Source of truth:** `src/common/permissions.ts`, `src/auth/auth.guard.ts`, controller decorators and service-level branch-scope checks.  
**Model:** one organization with multiple branches. The table below is the code default of each system role. Since SEC-RBAC-01 PR 1 the owner (or a holder of `role.manage` for all branches) can switch a permission on or off per role, organization-wide or per branch for BRANCH-level permissions, and create custom roles (§5). With no settings rows, access is exactly this table. Tenant isolation is not implemented.

## 1. Role-to-permission matrix

| Permission | OWNER | BRANCH_MANAGER | RECEPTIONIST | ACCOUNTANT | TRAINER | KIOSK |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| `branch.manage` | ✓ | — | — | — | — | — |
| `staff.manage` (assignments; base for the four staff actions below) | ✓ | ✓ | — | — | — | — |
| `staff.read` (list staff; HR-RBAC-01) | ✓ | ✓ | — | — | — | — |
| `staff.create` (with `staff.manage`; HR-RBAC-01) | ✓ | ✓ | — | — | — | — |
| `staff.update` (with `staff.manage`; HR-RBAC-01) | ✓ | ✓ | — | — | — | — |
| `staff.password.reset` (with `staff.manage`; HR-RBAC-01) | ✓ | ✓ | — | — | — | — |
| `staff.status` (disable/enable, with `staff.manage`; HR-RBAC-01) | ✓ | ✓ | — | — | — | — |
| `hr.teams.read` (staff teams of a branch; HR-STAFF-02) | ✓ | ✓ | — | — | — | — |
| `hr.teams.manage` (create, rename, archive teams, set members and leads; HR-STAFF-02) | ✓ | ✓ | — | — | — | — |
| `hr.shifts.read` (shift templates, weekly plan, attendance settings; HR-SHIFTS-03) | ✓ | ✓ | — | — | — | — |
| `hr.shifts.manage` (create and edit templates, plan and clear shifts, rotations, grace settings; HR-SHIFTS-03) | ✓ | ✓ | — | — | — | — |
| `hr.attendance.read` (staff attendance records and correction requests of a branch; HR-SHIFTS-03) | ✓ | ✓ | — | — | — | — |
| `hr.attendance.record` (clock someone in or out at the moment; ask for a correction of someone else's record; HR-SHIFTS-03) | ✓ | ✓ | — | — | — | — |
| `hr.attendance.correct` (correct someone else's record at once; approve or reject correction requests; HR-SHIFTS-03) | ✓ | ✓ | — | — | — | — |
| `hr.attendance.scan` (scan a staff member's one-minute attendance code at reception; HR-SHIFTS-03) | ✓ | ✓ | ✓ | — | — | ✓ |
| `hr.leaves.read` (leave requests filed at a branch and the yearly balances of its staff; HR-LEAVES-04) | ✓ | ✓ | — | — | — | — |
| `hr.leaves.approve` (approve, refuse or cancel someone else's leave; add leave for an employee, approved at once; HR-LEAVES-04) | ✓ | ✓ | — | — | — | — |
| `hr.leaves.manage` (leave types and each employee's own days a year; organization-level; HR-LEAVES-04) | ✓ | — | — | — | — | — |
| `hr.payroll.read` (monthly payroll of a branch and its payslips with amounts; HR-PAYROLL-05) | ✓ | — | — | — | — | — |
| `hr.payroll.calculate` (calculate a month, add or remove lines, waive an automatic deduction with a reason; HR-PAYROLL-05) | ✓ | — | — | — | — | — |
| `hr.payroll.review` (review a calculated month or return a reviewed one; never one's own calculation or a month with one's own payslip; HR-PAYROLL-05) | ✓ | — | — | — | — | — |
| `hr.payroll.approve` (approve a reviewed month after it ends; freezes it and posts it to the ledger; organization-level; HR-PAYROLL-05) | ✓ | — | — | — | — | — |
| `hr.payroll.disburse` (pay approved payslips by cash, bank transfer or wallet, once each; never one's own; HR-PAYROLL-05) | ✓ | — | — | — | — | — |
| `hr.payroll.manage` (payroll settings; organization-level; HR-PAYROLL-05) | ✓ | — | — | — | — | — |
| `hr.screens.manage` (show or hide employee-file tabs, staff reports and the trainer workspace for everyone; organization-level; HR-SCREENS-06) | ✓ | — | — | — | — | — |
| `hr.hiring.read` (vacancies, applicants and their CVs; HR-PEOPLE-09) | ✓ | ✓ | — | — | — | — |
| `hr.hiring.manage` (add and close vacancies, add, move and hire applicants; HR-PEOPLE-09) | ✓ | ✓ | — | — | — | — |
| `hr.documents.read` (staff papers and their files; every opened file is logged; HR-PEOPLE-09) | ✓ | — | — | — | — | — |
| `hr.documents.manage` (add and remove staff papers, and the club's kinds of document; HR-PEOPLE-09) | ✓ | — | — | — | — | — |
| `hr.warnings.read` (warnings of a branch's staff; HR-PEOPLE-09) | ✓ | ✓ | — | — | — | — |
| `hr.warnings.manage` (issue and withdraw warnings, never one's own; HR-PEOPLE-09) | ✓ | ✓ | — | — | — | — |
| `hr.training.read` (courses and who takes them; HR-PEOPLE-09) | ✓ | ✓ | — | — | — | — |
| `hr.training.manage` (courses, giving them to staff and confirming, never one's own; HR-PEOPLE-09) | ✓ | ✓ | — | — | — | — |
| `hr.announcements.manage` (announcements for the staff and who read them; every branch at once needs it organization-wide; HR-PEOPLE-09) | ✓ | ✓ | — | — | — | — |
| `expense.read` (expenses of a branch, their totals and the form's choices; EXP-01) | ✓ | ✓ | — | ✓ | — | — |
| `expense.record` (record an expense; withdraw one's own while it waits; EXP-01) | ✓ | ✓ | — | ✓ | — | — |
| `expense.approve` (approve or reject an expense above the branch's limit, never one's own; one's own is posted at once; EXP-01) | ✓ | — | — | — | — | — |
| `expense.reverse` (take back an approved expense with a reason; EXP-01) | ✓ | — | — | — | — | — |
| `expense.settings.manage` (each branch's expense rules and the club's categories; organization-level; EXP-01) | ✓ | — | — | — | — | — |
| `notify.expenses` (bell card for expenses waiting for approval; needs `expense.approve` too; EXP-01) | ✓ | — | — | — | — | — |
| `accounting.read` (the accounting page: entries, accounts, ledger, statements, other income and months of a branch; ACC-02) | ✓ | — | — | — | — | — |
| `accounting.accounts.manage` (add, rename, move and switch accounts; organization-level; ACC-02) | ✓ | — | — | — | — | — |
| `accounting.journal.create` (write a journal or the opening balances; withdraw one's own while it waits; ACC-02) | ✓ | — | — | — | — | — |
| `accounting.journal.approve` (approve or refuse a journal, never one's own; one's own is posted at once unless the branch asks for a second person; ACC-02) | ✓ | — | — | — | — | — |
| `accounting.journal.reverse` (take a posted journal back with a reason; ACC-02) | ✓ | — | — | — | — | — |
| `accounting.income.record` (record other income; ACC-02) | ✓ | — | — | — | — | — |
| `accounting.income.reverse` (take other income back with a reason; ACC-02) | ✓ | — | — | — | — | — |
| `accounting.month.close` (close a finished month of a branch; ACC-02) | ✓ | — | — | — | — | — |
| `accounting.month.reopen` (open the latest closed month again with a reason; ACC-02) | ✓ | — | — | — | — | — |
| `accounting.settings.manage` (each branch's accounting rules; organization-level; ACC-02) | ✓ | — | — | — | — | — |
| `notify.accounting` (bell card for journals waiting for approval; needs `accounting.journal.approve` too; ACC-02) | ✓ | — | — | — | — | — |
| `bank.read` (the bank matching page of a branch: statements, what they are in the books and what is left; FIN-PAGES-01) | ✓ | — | — | — | — | — |
| `bank.reconcile` (write a statement, tie its lines, post a bank charge, close and reopen it; FIN-PAGES-01) | ✓ | — | — | — | — | — |
| `asset.read` (the assets of a branch with their value and depreciation; FIN-PAGES-01) | ✓ | — | — | — | — | — |
| `asset.manage` (add, change and remove an asset, and write its maintenance; out of an expense it needs `expense.read` too; FIN-PAGES-01) | ✓ | — | — | — | — | — |
| `asset.dispose` (sell an asset or write it off, and take that back; FIN-PAGES-01) | ✓ | — | — | — | — | — |
| `asset.depreciate` (post a month's depreciation and take the latest one back; FIN-PAGES-01) | ✓ | — | — | — | — | — |
| `budget.read` (the budgets of a branch beside what was spent; FIN-PAGES-01) | ✓ | — | — | — | — | — |
| `budget.manage` (write and copy budgets; FIN-PAGES-01) | ✓ | — | — | — | — | — |
| `finance.settings.manage` (kinds of assets, the least cost of an asset and when a budget warns; organization-level; FIN-PAGES-01) | ✓ | — | — | — | — | — |
| `invoice.template.manage` (how each branch prints its invoices; organization-level; FIN-PAGES-01) | ✓ | — | — | — | — | — |
| `member.read` | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `member.finance.read` | ✓ | ✓ | ✓ | ✓ | — | — |
| `member.write` | ✓ | ✓ | ✓ | — | — | — |
| `member.merge` (find members entered twice, mark them as two people, and merge one into the other; SMALL-01) | ✓ | — | — | — | — | — |
| `member.export` (the members list as a file; SMALL-01) | ✓ | — | — | — | — | — |
| `lead.manage` | ✓ | ✓ | ✓ | — | — | — |
| `lead.assign` (give a lead to another staff member; LEADS-02) | ✓ | ✓ | — | — | — | — |
| `followup.log.view` (everybody's contacts with leads and members at the branch; one's own need only `lead.manage` or `member.followup.manage`; FOLLOW-UP-01) | ✓ | ✓ | — | — | — | — |
| `followup.report.view` (everybody's on-time figures, and the sales funnel; FOLLOW-UP-01) | ✓ | ✓ | — | — | — | — |
| `followup.template.manage` (write the ready texts; organization; FOLLOW-UP-01) | ✓ | — | — | — | — | — |
| `followup.settings.manage` (write the steps of follow-up and a branch's days of grace and goal; organization; FOLLOW-UP-01) | ✓ | — | — | — | — | — |
| `lead.invite.override` (SUB-INVITES-01: record an invitation past the guest or staff limits, with a reason) | ✓ | — | — | — | — | — |
| `plan.manage` | ✓ | — | — | — | — | — |
| `coupon.manage` (write the club's coupons and see their uses; organization level; SMALL-01) | ✓ | — | — | — | — | — |
| `membership.policy.manage` | ✓ | — | — | — | — | — |
| `product.read` | ✓ | ✓ | ✓ | ✓ | — | — |
| `product.create` | ✓ | ✓ | — | — | — | — |
| `product.update` | ✓ | ✓ | — | — | — | — |
| `product.delete` | ✓ | ✓ | — | — | — | — |
| `category.manage` | ✓ | ✓ | — | — | — | — |
| `unit.manage` | ✓ | — | — | — | — | — |
| `stock.read` | ✓ | ✓ | ✓ | ✓ | — | — |
| `stock.adjust` | ✓ | ✓ | — | — | — | — |
| `stock.cost.read` (cost price, stock value and product profit; INV-01) | ✓ | ✓ | — | ✓ | — | — |
| `stock.transfer` (send goods to another branch, receive or cancel them; INV-01) | ✓ | ✓ | — | — | — | — |
| `purchase.read` (purchases, suppliers and what they are owed; INV-01) | ✓ | ✓ | — | ✓ | — | — |
| `purchase.record` (record goods received; INV-01) | ✓ | ✓ | — | ✓ | — | — |
| `purchase.cancel` (cancel a purchase with no standing payment; INV-01) | ✓ | ✓ | — | — | — | — |
| `supplier.manage` (add, change and switch off suppliers; one list for the club; INV-01) | ✓ | ✓ | — | ✓ | — | — |
| `pos.sell` | ✓ | ✓ | ✓ | — | — | — |
| `pos.discount` | ✓ | ✓ | — | — | — | — |
| `pos.cancel` | ✓ | ✓ | — | — | — | — |
| `order.read` | ✓ | ✓ | ✓ | ✓ | — | — |
| `subscription.sell` | ✓ | ✓ | ✓ | — | — | — |
| `subscription.freeze` | ✓ | ✓ | ✓ | — | — | — |
| `subscription.cancel` | ✓ | ✓ | — | — | — | — |
| `discount.apply` (MEM-ADD-001: within the plan's `max_discount_percent` when one is set) | ✓ | ✓ | — | — | — | — |
| `discount.unlimited` (MEM-ADD-001: a discount past the plan's cap; recorded in the sale's audit row) | ✓ | — | — | — | — | — |
| `member.identity.override` (MEM-ADD-001: save past an identity, birth-date or personal-training rule with a written reason; the plan's own age and gender rules and the guardian rule are never overridden) | ✓ | — | — | — | — | — |
| `member.contact.read` (MEM-ADD-001: guardian and emergency contact on the member profile; hidden and not editable without it) | ✓ | ✓ | ✓ | — | — | — |
| `member.identity.read` (MEM-ADD-001: see the identity document number on the member profile; others see only that one is on file) | ✓ | — | — | — | — | — |
| `subscription.settings.manage` (MEM-ADD-001: organization-wide subscription settings; organization-level) | ✓ | — | — | — | — | — |
| `member.followup.manage` (MEM-ADD-002: plan, complete and list member follow-ups in the branch) | ✓ | ✓ | ✓ | — | — | — |
| `member.health.read` (MEM-ADD-002: view the sport and health profile; sensitive health data) | ✓ | — | — | — | — | — |
| `member.health.write` (MEM-ADD-002: enter or change the sport and health profile; audit names changed fields, never values) | ✓ | — | — | — | — | — |
| `subscription.edit` (MEM-ADD-003: trainer, source, preferences, start date before first check-in; price never) | ✓ | ✓ | — | — | — | — |
| `subscription.seller.update` (MEM-ADD-003: change the seller with a reason) | ✓ | ✓ | — | — | — | — |
| `subscription.activation` (MEM-ADD-003: suspend and resume; SUSPENDED gives no entry) | ✓ | ✓ | — | — | — | — |
| `subscription.freeze.backdate` (MEM-ADD-003: freeze from a past date within the settings limit, no check-in since) | ✓ | — | — | — | — | — |
| `subscription.freeze.override` (SUB-FREEZE-01: freeze past the count, last-days and minimum rules, with a written reason) | ✓ | — | — | — | — | — |
| `subscription.transfer` (SUB-TRANSFER-01: move a subscription to another member, when transfers are on in the subscription settings) | ✓ | — | — | — | — | — |
| `subscription.transfer.override` (SUB-TRANSFER-01: transfer past the branch, remaining-days, debt and no-retransfer rules, with a written reason) | ✓ | — | — | — | — | — |
| `subscription.transfer.approve_first` (SUB-TRANSFER-02: first approval or rejection of a transfer request, when the settings ask for two approvals) | ✓ | — | — | — | — | — |
| `subscription.transfer.approve` (SUB-TRANSFER-02: final approval or rejection of a transfer request, which makes the transfer; holders transfer directly) | ✓ | — | — | — | — | — |
| `subscription.change` (SUB-CHANGE-01: upgrade or downgrade a subscription to another package, when the subscription settings allow it) | ✓ | — | — | — | — | — |
| `subscription.change.override` (SUB-CHANGE-01: change past the time-window, change-count and package-stage rules, with a written reason) | ✓ | — | — | — | — | — |
| `subscription.cancel.override` (SUB-CANCEL-01: cancel past the time-window and after-visit rules, with a written reason) | ✓ | — | — | — | — | — |
| `subscription.start.override` (SUB-START-01: sell a subscription that starts further ahead or further back than the start limits allow) | ✓ | — | — | — | — | — |
| `subscription.expiring.manage` (MEM-ADD-003: expiring and expired subscriptions list) | ✓ | ✓ | ✓ | — | — | — |
| `payment.collect` | ✓ | ✓ | ✓ | ✓ | — | — |
| `payment.refund` | ✓ | ✓ | — | ✓ | — | — |
| `payment.methods.manage` (switch the ways of paying of a branch and ask for a reference number; SMALL-01) | ✓ | — | — | — | — | — |
| `invoice.read` | ✓ | ✓ | ✓ | ✓ | — | — |
| `invoice.issue` | ✓ | ✓ | — | ✓ | — | — |
| `credit_note.issue` | ✓ | ✓ | — | ✓ | — | — |
| `payment.allocate` | ✓ | ✓ | — | ✓ | — | — |
| `cash.session` | ✓ | ✓ | ✓ | ✓ | — | — |
| `checkin.history.read` (branch and member visit history; no recording) | ✓ | ✓ | ✓ | — | — | — |
| `checkin.history.all_branches` (organization-level; view attendance history across every branch; no recording or editing) | ✓ | — | — | — | — | — |
| `attendance.analytics.read` (branch analytics; filtered cohorts below five and complementary gender groups suppressed; OWNER-only default) | ✓ | — | — | — | — | — |
| `attendance.analytics.all_branches` (organization-level branch comparison; OWNER-only default) | ✓ | — | — | — | — | — |
| `attendance.report.export` (branch export; OWNER-only default) | ✓ | — | — | — | — | — |
| `checkin.record` | ✓ | ✓ | ✓ | — | — | ✓ |
| `report.view` | ✓ | ✓ | — | ✓ | — | — |
| `import.run` | ✓ | ✓ | — | — | — | — |
| `audit.read` | ✓ | ✓ | — | ✓ | — | — |
| `role.manage` | ✓ | — | — | — | — | — |
| `staff.assign.manager` | ✓ | — | — | — | — | — |
| `staff.assign.accountant` | ✓ | — | — | — | — | — |
| `staff.self.update` (edit only your own name, phone and email through `PATCH /staff/me`; does not grant staff management) | ✓ | — | — | — | — | — |
| `whatsapp.template.manage` (WA-001: WhatsApp template library; organization-level; sends nothing) | ✓ | — | — | — | — | — |
| `whatsapp.settings.manage` (WA-001: WhatsApp Cloud API identifiers and default country code; WA-004: turn automatic messages on or off, pick their template and delay; organization-level) | ✓ | — | — | — | — | — |
| `whatsapp.account.manage` (WA-002: add, link by QR or pairing code, unlink and archive WhatsApp numbers; manual test message to a consenting number; organization-level) | ✓ | — | — | — | — | — |
| `whatsapp.consent.manage` (WA-002: record or withdraw a contact's service and marketing consent; organization-level; WA-005: no screen, a member's own number counts as consenting unless a stop word revoked it) | ✓ | — | — | — | — | — |
| `whatsapp.message.manage` (WA-003: queue a message to a consenting number, read the message log, release held messages or cancel them; organization-level) | ✓ | — | — | — | — | — |
| `whatsapp.inbox.read` (what the branch's members and leads write on WhatsApp, and the answers; a contact whose branch is not known yet is seen by everybody who holds it; WA-010) | ✓ | ✓ | ✓ | — | — | — |
| `whatsapp.inbox.reply` (answer a conversation, close it, give it to somebody, or move it to a branch where one answers; WA-010) | ✓ | ✓ | ✓ | — | — | — |
| `settings.view` (open the settings screen from the sidebar; each item inside keeps its own permission; owner decision 2026-12-16) | ✓ | ✓ | — | — | — | — |
| `branding.manage` (change the club name, logo, colours and the colour style every staff member sees; organization-level; owner decision 2026-12-16) | ✓ | — | — | — | — | — |
| `service.read` (services, categories, prices and a member's included-service balances; SRV-01) | ✓ | ✓ | ✓ | — | — | — |
| `service.manage` (a branch's own services; services for every branch and the categories are the owner's; SRV-01) | ✓ | ✓ | — | — | — | — |
| `service.redeem` (record one use of a service included in a subscription; SRV-01) | ✓ | ✓ | ✓ | — | — | — |
| `service.reverse` (give a wrong use or a wrongly recorded trainer session back once, with a reason; SRV-01, TRN-SESS-01) | ✓ | ✓ | — | — | — | — |
| `service.settings.manage` (turn services on or off and set the service form layout; organization-level; SRV-01) | ✓ | — | — | — | — | — |
| `service.booking.read` (see every booking at the branch and a member's bookings; SRV-02) | ✓ | ✓ | ✓ | — | — | — |
| `service.booking.own` (see and complete only the bookings where the caller is the specialist, and record completed trainer sessions of the caller's own members; SRV-02, TRN-SESS-01) | ✓ | — | — | — | ✓ | — |
| `fitness.library.manage` (the club's exercises, meals and ready plans; FIT-PLANS-01) | ✓ | ✓ | — | — | — | — |
| `fitness.plan.read` (the workout and meal plans of a branch's members; FIT-PLANS-01) | ✓ | ✓ | — | — | — | — |
| `fitness.plan.manage` (write and end the plans of a branch's members; FIT-PLANS-01) | ✓ | ✓ | — | — | — | — |
| `fitness.plan.own` (read, write and end the plans of the caller's own members: a running subscription names the caller as trainer; FIT-PLANS-01) | ✓ | — | — | — | ✓ | — |
| `trainer.profile.manage` (write trainers' files and certificates; TRN-FILE-01) | ✓ | — | — | — | — | — |
| `trainer.schedule.manage` (plan, change, decide and reopen the sessions of any trainer of the branch; TRN-FILE-01) | ✓ | ✓ | — | — | — | — |
| `trainer.schedule.own` (plan, change and decide the sessions of the caller's own members; TRN-FILE-01) | ✓ | — | — | — | ✓ | — |
| `feedback.create` (record a complaint or suggestion, follow one's own and work on what one was given; CARE-01) | ✓ | ✓ | ✓ | — | ✓ | — |
| `feedback.read` (the branch's complaints and suggestions and their figures, never one about oneself; CARE-01) | ✓ | ✓ | — | — | — | — |
| `feedback.manage` (classify, give, answer and reopen them; CARE-01) | ✓ | ✓ | — | — | — | — |
| `task.create` (write tasks for oneself or the team, work on one's own and take what nobody has; TASKS-01) | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `task.read` (the branch's tasks, their figures and the comparison of the team; TASKS-01) | ✓ | ✓ | — | — | — | — |
| `task.manage` (give tasks to anybody at the branch, change, cancel and reopen them; TASKS-01) | ✓ | ✓ | — | — | — | — |
| `hr.requests.create` (ask a colleague to exchange or cover one's own shift, answer a colleague, ask for a permit in one's own shift; SHIFT-SWAP-01) | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `hr.swaps.approve` (approve or refuse a swap both people agreed on, never one's own; SHIFT-SWAP-01) | ✓ | ✓ | — | — | — | — |
| `hr.permits.approve` (approve, refuse or cancel somebody else's permit, and write one for them, approved at once; SHIFT-SWAP-01) | ✓ | ✓ | — | — | — | — |
| `hr.reviews.own` (one's own monthly reviews once they are shared, and confirming that one read them; REVIEWS-01) | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `hr.reviews.read` (the branch's shared reviews, with the note for the management; REVIEWS-01) | ✓ | ✓ | — | — | — | — |
| `hr.reviews.write` (write, share and take back the reviews of a branch, never one's own; REVIEWS-01) | ✓ | ✓ | — | — | — | — |
| `hr.reviews.criteria` (the items every review scores, for the whole club; organization level; REVIEWS-01) | ✓ | — | — | — | — | — |
| `hr.points.own` (one's own points and badges; POINTS-01) | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `hr.points.read` (everybody's points at the branch, the points of their reviews included; POINTS-01) | ✓ | ✓ | — | — | — | — |
| `hr.points.give` (give a badge with a few points and take it back in the same month, never one's own; needs `hr.points.read` on the page; POINTS-01) | ✓ | ✓ | — | — | — | — |
| `hr.points.rules` (start and stop the points and what each thing is worth, for the whole club; organization level; POINTS-01) | ✓ | — | — | — | — | — |
| `guide.manage` (write the how-to library; organization level; SMALL-01) | ✓ | — | — | — | — | — |
| `target.own` (one's own monthly sales target and what was sold of it, with the branch's for whoever also has `report.view`; TARGETS-01) | ✓ | ✓ | ✓ | — | — | — |
| `target.read` (the branch's sales target and every seller's; TARGETS-01) | ✓ | — | — | — | — | — |
| `target.manage` (write, change, copy and take off sales targets and their bonuses, never a bonus of one's own, and read them all; TARGETS-01, SALES-TEAM-01) | ✓ | — | — | — | — | — |
| `sales.team.read` (every seller's month at the branch, the target in percent; amounts and each other figure need the permission of their own page; SALES-TEAM-01) | ✓ | ✓ | — | — | — | — |
| `sales.team.handover` (give a seller's customers, leads and follow-ups at the branch to others; SALES-TEAM-01) | ✓ | ✓ | — | — | — | — |
| `trainer.target.own` (one's own monthly target as a trainer, what was done of it and its bonus; TRN-TARGETS-01) | ✓ | — | — | — | ✓ | — |
| `trainer.target.read` (every trainer's target at the branch and where each stands, without the bonuses; TRN-TARGETS-01) | ✓ | ✓ | — | — | — | — |
| `trainer.target.manage` (write, change, copy and take off trainers' targets and bonuses, never one's own, and read them all; TRN-TARGETS-01) | ✓ | — | — | — | — | — |
| `commission.own` (what one earned oneself on collected money and on sessions, with one's rates; COMM-01) | ✓ | ✓ | ✓ | — | ✓ | — |
| `commission.read` (everybody's commissions at the branch; COMM-01) | ✓ | — | — | — | — | — |
| `commission.manage` (the commission rates of a branch and of one person, never one's own, and reading everybody's; COMM-01) | ✓ | — | — | — | — | — |
| `advance.own` (ask for part of one's own month's salary and follow it; ADV-01) | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `advance.read` (every salary advance of the branch; ADV-01) | ✓ | ✓ | — | — | — | — |
| `advance.record` (write a salary advance for an employee; ADV-01) | ✓ | ✓ | — | — | — | — |
| `advance.approve` (approve or refuse a salary advance, never one's own; ADV-01) | ✓ | — | — | — | — | — |
| `advance.pay` (pay an approved advance and take one back, never one's own; ADV-01) | ✓ | ✓ | — | — | — | — |
| `advance.settings.manage` (what each branch allows; organization level; ADV-01) | ✓ | — | — | — | — | — |
| `overtime.own` (one's own overtime and where it stands, with one's fixed allowances; PAY-EXTRAS-01) | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `overtime.approve` (see the branch's overtime and approve or refuse it, never one's own; PAY-EXTRAS-01) | ✓ | ✓ | — | — | — | — |
| `allowance.record` (write a fixed monthly allowance for an employee, never for oneself; PAY-EXTRAS-01) | ✓ | ✓ | — | — | — | — |
| `allowance.approve` (approve, refuse or stop a fixed allowance that somebody else wrote, never one's own; PAY-EXTRAS-01) | ✓ | — | — | — | — | — |
| `pay.extras.manage` (what each branch allows; organization level; PAY-EXTRAS-01) | ✓ | — | — | — | — | — |
| `service.booking.manage` (book, confirm app bookings, take payment, cancel an unpaid booking; SRV-02) | ✓ | ✓ | ✓ | — | — | — |
| `service.booking.complete` (mark any booking done or no-show, and record a completed trainer session of any member; SRV-02, TRN-SESS-01) | ✓ | ✓ | ✓ | — | — | — |
| `service.booking.refund` (cancel a paid booking: credit note and refund; SRV-02) | ✓ | ✓ | — | — | — | — |
| `service.sell` (sell a freeze-days service on its own: invoice, payment and a raised freeze limit; SRV-03) | ✓ | ✓ | ✓ | — | — | — |
| `notify.subscriptions` (receive subscription expiring/ended alerts; also needs `subscription.expiring.manage`; NOTIF-RBAC-01) | ✓ | ✓ | ✓ | — | — | — |
| `notify.feedback` (receive new and late complaints and suggestions with `feedback.read`, and one's own cases with `feedback.create`; CARE-01) | ✓ | ✓ | ✓ | — | ✓ | — |
| `notify.tasks` (receive one's own tasks with `task.create`, and the branch's overdue ones with `task.read`; TASKS-01) | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `notify.shifts` (receive what a colleague asks and the answers with `hr.requests.create`, the swaps waiting with `hr.swaps.approve`, and the permits waiting with `hr.permits.approve`; SHIFT-SWAP-01) | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `notify.targets` (one's own target reached or behind with `target.own`, the branch's with `target.read`, and a month without targets with `target.manage`; TARGETS-01; the same for trainers' targets with `trainer.target.own`, `trainer.target.read` and `trainer.target.manage`; TRN-TARGETS-01) | ✓ | ✓ | ✓ | — | ✓ | — |
| `notify.advances` (the answer to one's own advance with `advance.own`, the ones waiting for approval with `advance.approve`, and the ones to pay with `advance.pay`; ADV-01) | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `notify.overtime` (decisions on one's own overtime with `overtime.own`, the days waiting with `overtime.approve`, and the allowances waiting with `allowance.approve`; PAY-EXTRAS-01) | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `notify.reviews` (one's own review to read with `hr.reviews.own`; last month's missing reviews and the replies with `hr.reviews.write`; one's own new badge and the month that is complete with `hr.points.own`; REVIEWS-01, POINTS-01) | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `notify.leads` (receive lead follow-up alerts; also needs `lead.manage`; NOTIF-RBAC-01) | ✓ | ✓ | ✓ | — | — | — |
| `notify.cash` (receive cash-drawer-left-open alerts; also needs `cash.session`; NOTIF-RBAC-01) | ✓ | ✓ | ✓ | ✓ | — | — |
| `notify.whatsapp` (receive WhatsApp-number-disconnected alerts; also needs `whatsapp.account.manage`; organization-level; NOTIF-RBAC-01) | ✓ | — | — | — | — | — |
| `notify.inbox` (WhatsApp messages that waited longer for an answer than the settings allow; also needs `whatsapp.inbox.read`; WA-010) | ✓ | ✓ | ✓ | — | — | — |
| `notify.followups` (receive member follow-ups due today or overdue; also needs `member.followup.manage`; NOTIF-HUB-01) | ✓ | ✓ | ✓ | — | — | — |
| `notify.stock` (receive low or out-of-stock alerts; also needs `stock.read`; NOTIF-HUB-01) | ✓ | ✓ | ✓ | ✓ | — | — |
| `notify.bookings` (receive app bookings waiting for confirmation and today's bookings not yet marked; also needs `service.booking.read`; SRV-03) | ✓ | ✓ | ✓ | — | — | — |
| `notify.attendance` (receive late-clock-in and pending-correction alerts; also needs `hr.attendance.read`; HR-SHIFTS-03) | ✓ | ✓ | — | — | — | — |
| `notify.leaves` (receive leave-requests-waiting alerts; also needs `hr.leaves.read`; HR-LEAVES-04) | ✓ | ✓ | — | — | — | — |
| `notify.payroll` (receive payroll months waiting for review, approval or payment; also needs `hr.payroll.read`; HR-PAYROLL-05) | ✓ | — | — | — | — | — |
| `notify.contracts` (receive contract versions waiting for approval; organization-level; also needs `hr.contracts.approve` at organization level; HR-SCREENS-06) | ✓ | — | — | — | — | — |
| `notify.people` (receive new applicants, staff papers running out and training that is late or waits for a decision; each also needs its own read permission; HR-PEOPLE-09) | ✓ | ✓ | — | — | — | — |

`OWNER` receives every permission in every branch. **Permissions are held per branch** (owner decision 2026-12-07): a role assigned in one branch grants its permissions in that branch only. A branch-null assignment grants its role's permissions in every branch. A user who is `BRANCH_MANAGER` in KRT1 and `RECEPTIONIST` in OMD1 can refund, apply discounts, view reports and manage staff in KRT1 only, and has receptionist permissions in OMD1.

## 2. Controller operation policy

The global `AuthGuard` requires a valid staff token for all routes unless explicitly marked public or member-audience. Class-level permissions apply to every route in that controller unless a method declares its own permission set.

| API group / operation | Required permission or audience |
|---|---|
| `GET /health`, `GET /health/live`, `GET /health/ready` | Public health probes |
| `POST /auth/staff/login`, `POST /auth/refresh`, `POST /auth/logout` | Public; throttled where configured |
| `POST /auth/password`, `GET /auth/me` | Staff authentication; no additional permission code |
| `POST /member/auth/otp/*`, `POST /member/auth/refresh`, `POST /member/auth/logout` | Public member-auth endpoints |
| `GET /member/me`, `GET /member/me/qr`, `GET /member/me/visits` | Member audience; identity comes from the member token |
| `GET /branches` | Staff authentication; branch-filtered response |
| `POST /branches`, `PATCH /branches/:id` | `branch.manage` |
| `PUT /branches/:id/hours`, `POST /branches/:id/closures`, `DELETE /branches/:id/closures/:closureId` (F-52) | `branch.manage` + branch in scope |
| `GET /branches/:id/schedule` (F-52) | any staff with the branch in scope |
| `GET /staff` | `staff.read` (HR-RBAC-01) |
| `POST /staff` | `staff.create` + `staff.manage`; `staff.create` is checked in every branch the new account is given |
| `PATCH /staff/:userId` (another account only) | `staff.update` + `staff.manage`, both held in every branch of the target |
| `POST /staff/:userId/password` | `staff.password.reset` + `staff.manage`, both held in every branch of the target |
| `POST /staff/:userId/disable`, `enable` | `staff.status` + `staff.manage`, both held in every branch of the target |
| `GET`, `PUT /staff/:userId/notification-preferences` (another account only) | `staff.update` + `staff.manage`, both held in every branch of the target |
| `PUT /staff/:userId/assignments` | `staff.manage` |
| `PATCH /staff/me` | `staff.self.update` only; identity comes from the authenticated token; name, phone, email, gender and home page only (classifications are refused) |
| `GET /staff/role-access` (HR-STAFF-02) | `staff.create` + `staff.manage`; a non-owner asks only about a branch where they hold both |
| `GET /staff/:userId/photo` (HR-STAFF-02) | `staff.read`, target visible in the caller's staff list |
| `PUT`, `DELETE /staff/:userId/photo` (HR-STAFF-02) | `staff.update` + `staff.manage`, both held in every branch of the target |
| `PUT /staff/me/photo` (HR-STAFF-02) | `staff.self.update` |
| `GET /hr/teams` (HR-STAFF-02) | `hr.teams.read`, teams in the caller's branch scope |
| `POST /hr/teams`, `PATCH /hr/teams/:id`, `PUT /hr/teams/:id/members` (HR-STAFF-02) | `hr.teams.manage`, team branch in scope |
| `GET /hr/shift-templates`, `GET /hr/shifts`, `GET /hr/shifts/settings` (HR-SHIFTS-03) | `hr.shifts.read`, branch in scope |
| `POST /hr/shift-templates`, `PATCH`/`DELETE /hr/shift-templates/:id`, `POST /hr/shifts/assign`, `/clear`, `/rotation`, `PUT /hr/shifts/settings` (HR-SHIFTS-03) | `hr.shifts.manage`, branch in scope; planned people must work at the branch that day |
| `GET /hr/attendance`, `GET /hr/attendance/corrections` (HR-SHIFTS-03) | `hr.attendance.read`, branch in scope |
| `POST /hr/attendance/scan` (HR-SHIFTS-03, idempotent) | `hr.attendance.scan`, branch in scope, kiosk allowed; the code is signed and valid for 60 seconds |
| `POST /hr/attendance/events` (HR-SHIFTS-03, idempotent) | `hr.attendance.record`, branch in scope; never one's own record |
| `GET /hr/attendance/me`, `GET /hr/attendance/me/code` (HR-SHIFTS-03) | Staff authentication, own staff file only; refused for kiosk-only accounts |
| `POST /hr/attendance/corrections` (HR-SHIFTS-03) | Own record: staff authentication, waits for a decision. Someone else's: `hr.attendance.correct` (applied at once) or `hr.attendance.record` (waits) |
| `POST /hr/attendance/corrections/:id/approve`, `/reject` (HR-SHIFTS-03) | `hr.attendance.correct`; never about one's own record |
| `GET /hr/leave-types` (HR-LEAVES-04) | Staff authentication (the same types in every branch) |
| `POST /hr/leave-types`, `PATCH /hr/leave-types/:id`, `PUT /hr/leaves/allowances` (HR-LEAVES-04) | `hr.leaves.manage` at organization level |
| `GET /hr/leaves`, `GET /hr/leaves/balances` (HR-LEAVES-04) | `hr.leaves.read`, branch in scope |
| `GET /hr/leaves/me` (HR-LEAVES-04) | Staff authentication, own staff file only; refused for kiosk-only accounts |
| `POST /hr/leaves` (HR-LEAVES-04) | Own leave: staff authentication, waits for a decision. Someone else's: `hr.leaves.approve` at the branch, approved at once. The person must work at the branch on the first day |
| `POST /hr/leaves/:id/approve`, `/reject` (HR-LEAVES-04) | `hr.leaves.approve`, branch in scope; never one's own leave; a refusal needs a reason |
| `GET /hr/payroll/settings` (HR-PAYROLL-05) | Staff authentication (no amounts) |
| `PUT /hr/payroll/settings` (HR-PAYROLL-05) | `hr.payroll.manage` at organization level |
| `GET /hr/payroll/me` (HR-PAYROLL-05) | Staff authentication, own payslips of approved months only, and only while the settings let staff see them; refused for kiosk-only accounts |
| `GET /hr/payroll/periods`, `GET /hr/payroll/periods/:id` (HR-PAYROLL-05) | `hr.payroll.read`, branch in scope |
| `POST /hr/payroll/periods/calculate`, `/:id/lines`, `/:id/lines/:lineId/remove` (HR-PAYROLL-05) | `hr.payroll.read` and `hr.payroll.calculate`, branch in scope; never one's own payslip; only before review |
| `POST /hr/payroll/periods/:id/review`, `/return` (HR-PAYROLL-05) | `hr.payroll.read` and `hr.payroll.review`, branch in scope; review never by the calculator or by someone with a payslip in the month |
| `POST /hr/payroll/periods/:id/approve` (HR-PAYROLL-05) | `hr.payroll.approve` at organization level; never by the calculator, by the reviewer unless the settings allow it, or by someone with a payslip in the month; only after the month ends |
| `POST /hr/payroll/periods/:id/slips/:slipId/pay`, `/pay-all` (HR-PAYROLL-05) | `hr.payroll.read` and `hr.payroll.disburse`, branch in scope; never one's own payslip; each payslip once |
| `GET /hr/screen-settings` (HR-SCREENS-06) | Staff authentication (switches only) |
| `PUT /hr/screen-settings` (HR-SCREENS-06) | `hr.screens.manage` at organization level |
| `GET /service-settings` (SRV-01) | Any staff account |
| `PUT /service-settings` (SRV-01) | `service.settings.manage` at organization level |
| `GET /service-categories`, `GET /services`, `GET /services/summary`, `GET /services/:id` (SRV-01) | `service.read`, branch in scope; a branch's list holds its own services and those for every branch |
| `POST /service-categories`, `PATCH /service-categories/:id` (SRV-01) | `service.manage` at organization level |
| `POST /services`, `PATCH /services/:id` (SRV-01) | `service.manage`; a service for every branch needs the OWNER, a branch service needs the permission at its branch. Refused while services are off |
| `PUT`, `DELETE /services/:id/branch-prices/:branchId` (SRV-01) | `service.manage`, OWNER only, services for every branch only |
| `GET /plans/:id/services` (SRV-01) | Any staff account, package visible in scope |
| `PUT /plans/:id/services` (SRV-01) | `plan.manage` with the package rules (OWNER for packages of every branch); a package for every branch includes only services for every branch |
| `GET /fitness/exercises`, `GET /fitness/meals`, `GET /fitness/templates`, `/:id` (FIT-PLANS-01) | Staff authentication; in the service any of the four `fitness.*` permissions in some branch, anyone else 403 |
| `POST /fitness/exercises`, `/meals`, `/templates`, `PATCH /fitness/exercises/:id`, `/meals/:id`, `PUT /fitness/templates/:id` (FIT-PLANS-01) | `fitness.library.manage` in some branch; one library for the club; adding needs an Idempotency-Key |
| `POST /fitness/library/import` (FIT-PLANS-02) | `fitness.library.manage` and `import.run` in the same branch; one library for the club |
| `GET /fitness/plans`, `/members-without`, `/figures`, `/:id`, `GET /members/:id/fitness-plans` (FIT-PLANS-01) | Staff authentication; in the service `fitness.plan.read` or `.manage` at the member's home branch, or `fitness.plan.own` for the caller's own members; a member out of scope is 404 |
| `POST /fitness/plans`, `PUT /fitness/plans/:id`, `POST /fitness/plans/:id/end` (FIT-PLANS-01) | Staff authentication; in the service `fitness.plan.manage` at the member's home branch, or `fitness.plan.own` for the caller's own members; adding needs an Idempotency-Key |
| `GET/PUT /plans/:id/fitness-templates` (FIT-PLANS-01) | Reading: any staff account. Writing: `plan.manage` with the package rules |
| `GET /member/fitness-plans` (FIT-PLANS-01) | Member token, one's own plans only; 403 while the owner keeps `memberAppFitnessPlans` off |
| `GET /feedback`, `/feedback/:id`, `/staff`, `GET /members/:id/feedback` (CARE-01) | Staff authentication; the service returns the branch's cases with `feedback.read` or `.manage`, otherwise the caller's own, and never one about the caller (404) |
| `GET /feedback/figures` (CARE-01) | Staff authentication; in the service `feedback.read` or `.manage` at the branch |
| `POST /feedback` (CARE-01) | `feedback.create`, branch in scope, idempotent; giving it to somebody else also needs `feedback.manage` |
| `PATCH /feedback/:id`, `POST /feedback/:id/assign` (CARE-01) | `feedback.manage` at the case's branch, while it is open |
| `POST /feedback/:id/notes`, `/status`, `/rating` (CARE-01) | Staff authentication; in the service whoever recorded it (notes, rating), whoever has it, or `feedback.manage`; reopening only `feedback.manage` |
| `GET/POST /member/feedback`, `POST /member/feedback/:id/rating` (CARE-01) | Member token, one's own words only; 403 until the owner opens it in the screen's settings; at most 5 in 24 hours |
| `GET /tasks`, `/tasks/:id`, `/tasks/staff`, `/tasks/figures` (TASKS-01) | Staff authentication; the service returns the branch's tasks with `task.read` or `.manage`, otherwise the ones the caller wrote, was given or may take, and only the caller's own figures |
| `POST /tasks` (TASKS-01) | `task.create`, branch in scope, idempotent; giving it to somebody else also needs `task.manage` |
| `POST /tasks/:id/assign` (TASKS-01) | `task.manage` at the task's branch, while it is open |
| `PATCH /tasks/:id`, `POST /tasks/:id/notes`, `/status`, `/steps/:stepId` (TASKS-01) | Staff authentication; in the service whoever has it, whoever may take it, whoever wrote it until somebody else has it, or `task.manage` |
| `GET /hr/shift-requests` (SHIFT-SWAP-01) | Staff authentication, branch in scope; in the service the swaps with `hr.swaps.approve` and the permits with `hr.permits.approve`, 403 with neither |
| `GET /hr/shift-requests/me`, `/colleagues` (SHIFT-SWAP-01) | `hr.requests.create`; own staff file and own shifts only |
| `POST /hr/shift-swaps` (SHIFT-SWAP-01) | `hr.requests.create`, own shift that has not started, idempotent; the colleague needs an account with the same permission at the branch |
| `POST /hr/shift-swaps/:id/answer` (SHIFT-SWAP-01) | `hr.requests.create`; in the service only the colleague who was asked |
| `POST /hr/shift-swaps/:id/cancel` (SHIFT-SWAP-01) | Staff authentication; in the service only the one who asked, while it is open |
| `POST /hr/shift-swaps/:id/approve`, `/reject` (SHIFT-SWAP-01) | `hr.swaps.approve`, branch in scope; never either of the two people; a refusal needs a reason |
| `POST /hr/time-permits` (SHIFT-SWAP-01) | Staff authentication, idempotent; one's own shift with `hr.requests.create`, waits for a decision. Another person's shift: `hr.permits.approve` at the branch, approved at once |
| `POST /hr/time-permits/:id/approve`, `/reject` (SHIFT-SWAP-01) | `hr.permits.approve`, branch in scope; never one's own; a refusal needs a reason |
| `POST /hr/time-permits/:id/cancel` (SHIFT-SWAP-01) | Own waiting permit: staff authentication. An approved one of somebody else: `hr.permits.approve` |
| `GET /targets` (TARGETS-01) | Staff authentication, branch in scope, and one of `target.own`, `target.read`, `target.manage`; in the service one's own row, the branch's with `target.read`, `target.manage` or `report.view` (or the setting that opens it to every seller), everybody's with `target.read` or `target.manage` |
| `GET /targets/history` (TARGETS-01) | The same; another seller's months only with `target.read` or `target.manage` |
| `PUT /targets`, `POST /targets/copy` (TARGETS-01) | `target.manage`, branch in scope; this month or up to 12 months ahead; never a target of one's own that carries a bonus (SALES-TEAM-01) |
| `GET /sales-team`, `GET /sales-team/card` (SALES-TEAM-01) | Staff authentication, branch in scope, and one of `target.own`, `sales.team.read`, `sales.team.handover`; in the service one's own, everybody's only with `sales.team.read`, and each figure of somebody else only with the permission of its own page |
| `GET /sales-team/handover`, `POST /sales-team/handover`, `GET /sales-team/handovers` (SALES-TEAM-01) | `sales.team.handover`, branch in scope; to people who sell there and work on what they take |
| `GET /trainer-targets`, `GET /trainer-targets/history` (TRN-TARGETS-01) | Staff authentication, branch in scope, and one of `trainer.target.own`, `trainer.target.read`, `trainer.target.manage`; in the service one's own, everybody's with `trainer.target.read` or `trainer.target.manage`, and bonuses of others only with `trainer.target.manage` |
| `PUT /trainer-targets`, `POST /trainer-targets/copy` (TRN-TARGETS-01) | `trainer.target.manage`, branch in scope; this month or up to 12 months ahead, never one's own |
| `GET /commissions`, `GET /commissions/detail` (COMM-01) | Staff authentication, branch in scope, and one of `commission.own`, `commission.read`, `commission.manage`; in the service one's own, everybody's only with `commission.read` or `commission.manage` |
| `GET /advances/me`, `POST /advances/me` (ADV-01) | `advance.own`; always the caller's own, at the branch that pays them |
| `GET /advances`, `GET /advances/options` (ADV-01) | `advance.read`, branch in scope |
| `GET /advances/people`, `POST /advances` (ADV-01) | `advance.record`, branch in scope; what is left of a person's limit only with `hr.payroll.read` |
| `GET /advances/settings`, `PUT /advances/settings` (ADV-01) | `advance.settings.manage` at organization level |
| `POST /advances/{id}/approve`, `/reject` (ADV-01) | `advance.approve` at the advance's branch, never one's own |
| `POST /advances/{id}/withdraw` (ADV-01) | Staff authentication; in the service only the employee or whoever recorded it, before it is paid |
| `POST /advances/{id}/pay`, `/return` (ADV-01) | `advance.pay` at the advance's branch, never one's own |
| `GET /overtime/me` (PAY-EXTRAS-01) | `overtime.own`; always the caller's own |
| `GET /overtime` (PAY-EXTRAS-01) | `overtime.approve`, branch in scope; what it is worth only with `hr.payroll.read` |
| `GET /overtime/settings`, `PUT /overtime/settings` (PAY-EXTRAS-01) | `pay.extras.manage` at organization level |
| `POST /overtime/shifts/{shiftId}/approve`, `/reject`, `POST /overtime/{id}/undo` (PAY-EXTRAS-01) | `overtime.approve` at the shift's branch, never one's own |
| `GET /allowances` (PAY-EXTRAS-01) | Staff authentication, branch in scope, and `allowance.record` or `allowance.approve` |
| `GET /allowances/people`, `POST /allowances` (PAY-EXTRAS-01) | `allowance.record`, branch in scope, never for oneself |
| `POST /allowances/{id}/approve`, `/reject`, `/stop` (PAY-EXTRAS-01) | `allowance.approve` at the allowance's branch, never one's own; approving, never one the caller wrote |
| `POST /allowances/{id}/withdraw` (PAY-EXTRAS-01) | `allowance.record`; only whoever wrote it, before it is decided |
| `GET /commissions/rates`, `PUT /commissions/rates` (COMM-01) | `commission.manage`, branch in scope; this month or up to 12 months ahead, never an exception for oneself |
| `GET /hr/reviews` (REVIEWS-01) | Staff authentication, branch in scope, and `hr.reviews.read` or `hr.reviews.write`; a draft's average only for whoever writes |
| `GET /hr/reviews/one`, `GET /hr/reviews/history` (REVIEWS-01) | Staff authentication; one's own with `hr.reviews.own`, shared months only; anybody else's with `hr.reviews.read` (shared ones) or `hr.reviews.write`, branch in scope |
| `GET /hr/reviews/mine`, `GET /hr/reviews/mine/:id`, `POST /hr/reviews/:id/acknowledge` (REVIEWS-01) | `hr.reviews.own`, one's own shared reviews only |
| `PUT /hr/reviews`, `POST /hr/reviews/:id/reopen`, `DELETE /hr/reviews/:id` (REVIEWS-01) | `hr.reviews.write`, branch in scope, never one's own; this month or the 12 before it; taken back only until it is read; only a draft is deleted |
| `GET /hr/reviews/criteria` (REVIEWS-01) | Staff authentication |
| `PUT /hr/reviews/criteria` (REVIEWS-01) | `hr.reviews.criteria` at organization level |
| `GET /hr/points`, `GET /hr/points/one` (POINTS-01) | Staff authentication, branch in scope, and `hr.points.own` or `hr.points.read`; everybody's only with `hr.points.read`, and the ranking without it only while the screen's settings show it |
| `GET /hr/points/rules`, `PUT /hr/points/rules` (POINTS-01) | `hr.points.rules` at organization level |
| `GET /whatsapp/inbox`, `GET /whatsapp/inbox/:id` (WA-010) | `whatsapp.inbox.read`, branch in scope; a conversation of another branch is not found |
| `PATCH /whatsapp/inbox/:id`, `POST /whatsapp/inbox/:id/messages` (WA-010) | `whatsapp.inbox.reply` at the conversation's branch |
| `GET /whatsapp/inbox/settings`, `PUT /whatsapp/inbox/settings` (WA-010) | `whatsapp.settings.manage` at organization level |
| `POST /hr/points/awards`, `POST /hr/points/awards/:id/cancel` (POINTS-01) | `hr.points.give`, branch in scope, never for oneself; this month only |
| `GET /members/duplicates`, `POST /members/duplicates/dismiss`, `GET /members/merge-preview`, `POST /members/merge` (SMALL-01) | `member.merge`, both members in scope |
| `GET /members/subscription-overlaps` (SMALL-01) | `member.read`, members in scope |
| `GET /members/export` (SMALL-01) | `member.export`, members in scope; the e-mail only with `member.contact.read`, the balance only with `member.finance.read`; each export is in the activity log |
| `GET /payment-methods` (SMALL-01) | Staff authentication, branch in scope |
| `PUT /payment-methods` (SMALL-01) | `payment.methods.manage`, branch in scope |
| `GET/POST /coupons`, `PUT/DELETE /coupons/:id` (SMALL-01) | `coupon.manage` at organization level |
| `POST /coupons/check` (SMALL-01) | `subscription.sell`, branch in scope |
| `GET /guides` (SMALL-01) | Staff authentication; what is not published only with `guide.manage` |
| `POST /guides`, `PUT/DELETE /guides/:id` (SMALL-01) | `guide.manage` at organization level |
| `GET /members/:id/service-balances` (SRV-01) | `service.read`, branch in scope, member's home branch in scope |
| `POST /subscriptions/:id/service-uses` (SRV-01) | `service.redeem`, branch in scope, idempotent; valid today, not frozen, covers the branch, entry sessions left (PKG-02 D8, D13) |
| `POST /service-uses/:id/reverse` (SRV-01) | `service.reverse` at the use's branch; once, with a reason |
| `GET /members/:id/trainer-sessions` (TRN-SESS-01) | `member.read`, branch in scope, member's home branch in scope |
| `POST /subscriptions/:id/trainer-sessions` (TRN-SESS-01) | Staff authentication, branch in scope, idempotent; in the service `service.booking.complete` at the branch with the member's home branch in scope, or `service.booking.own` when the caller is the subscription's trainer; only packages that deduct on completion |
| `POST /trainer-sessions/:id/reverse` (TRN-SESS-01) | `service.reverse` at the session's branch; once, with a reason |
| `GET /service-bookings`, `GET /service-bookings/:id`, `GET /service-bookings/counts` (SRV-02) | Staff authentication; in the service: `service.booking.read` at the branch sees all, `service.booking.own` sees only the caller's own bookings, anyone else 403 |
| `GET /service-bookings/availability`, `POST /service-bookings`, `POST /service-bookings/:id/confirm`, `POST /service-bookings/:id/payments` (SRV-02) | `service.booking.manage`, branch in scope; create and pay are idempotent; a discount also needs `discount.apply`; refused while services are off |
| `POST /service-bookings/:id/complete` (SRV-02) | Staff authentication; in the service `service.booking.complete` at the branch, or `service.booking.own` when the caller is the booking's specialist |
| `POST /service-bookings/:id/cancel` (SRV-02) | Staff authentication; in the service `service.booking.manage` for an unpaid booking, `service.booking.refund` once anything was paid |
| `GET /service-bookings/report` (SRV-03) | `report.view`, branch in scope; in the service also `service.booking.read`; at most three months |
| `POST /subscriptions/:id/freeze-days` (SRV-03) | `service.sell`, branch in scope, idempotent; services on, sale button shown; a discount needs the discount button and `discount.apply`; payments equal the total |
| `GET /services/:id/specialists`, `GET /services/:id/specialist-ids` (SRV-02) | `service.read`, branch in scope |
| `PUT /services/:id/specialists` (SRV-02) | `service.manage` with the service's own rules (OWNER for services of every branch) |
| `GET /members/:id/service-bookings` (SRV-02) | `service.booking.read`, branch in scope, member's home branch in scope |
| `GET /hr/employees/:id/file` (HR-SCREENS-06) | `hr.employee.read` in a branch of the employee (else 404). Each tab also needs its switch on and its own permission together with `hr.employee.read` in a branch of the employee: employment (only the reader's branches), contract (`hr.contracts.read` at organization level; amounts only with `hr.compensation.read`), attendance (`hr.attendance.read`), shifts (`hr.shifts.read`), leave (`hr.leaves.read`), payslips (`hr.payroll.read`, approved months only), change log (`audit.read`; contract entries only with `hr.contracts.read`) |
| `POST /hr/placements/transfer` (HR-SCREENS-06) | `hr.employment.manage` in both the old and the new branch; closes the current main workplace and opens the new one in one transaction |
| `GET /hr/reports/headcount`, `/attendance`, `/leaves`, `/payroll-cost` (HR-SCREENS-06) | `report.view` and, respectively, `hr.employee.read`, `hr.attendance.read`, `hr.leaves.read`, `hr.payroll.read`, branch in scope; refused while the report's switch is off |
| `GET /hr/trainer/me` (HR-SCREENS-06) | Staff authentication with the TRAINER role or the trainer classification; own members only (no phone numbers or payments); refused while the switch is off |
| `GET /trainers/schedule`, `GET /trainers/hours`, `GET /trainers/missed`, `GET /trainers/today`, `GET /trainers/:id/file`, `GET /trainers/:id/report` (TRN-FILE-01) | Staff authentication, branch in scope; in the service `subscription.edit` with `member.read` for every trainer of the branch, or a trainer of the branch for themselves |
| `GET /trainers/appointments/member/:memberId` (TRN-FILE-01) | `member.read`, branch in scope, member's home branch in scope |
| `POST /trainers/appointments`, `POST /trainers/appointments/:id/move`, `/cancel`, `/missed`, `/done` (TRN-FILE-01) | Staff authentication, branch in scope; in the service `trainer.schedule.manage`, or `trainer.schedule.own` when the caller is the session's trainer; planning needs an Idempotency-Key |
| `POST /trainers/appointments/:id/reopen` (TRN-FILE-01) | `trainer.schedule.manage` at the session's branch |
| `PUT /trainers/:id/profile`, `POST /trainers/:id/certificates`, `PUT/DELETE /trainers/:id/certificates/:certificateId` (TRN-FILE-01) | `trainer.profile.manage`, branch in scope, the trainer one of that branch |
| `GET /hr/openings`, `GET /hr/applicants`, `/:id`, `/:id/cv` (HR-PEOPLE-09) | `hr.hiring.read`, branch in scope |
| `POST /hr/openings`, `PATCH /hr/openings/:id`, `POST /hr/applicants`, `PATCH /hr/applicants/:id`, `PUT /:id/cv`, `POST /:id/stage` (HR-PEOPLE-09) | `hr.hiring.manage`, branch in scope; adding needs an Idempotency-Key |
| `POST /hr/applicants/:id/hire` (HR-PEOPLE-09) | `hr.hiring.manage`, branch in scope; making an employee file without a login also needs `hr.employee.manage` there; Idempotency-Key |
| `GET /hr/document-types`, `GET /hr/documents`, `GET /hr/documents/:id/file` (HR-PEOPLE-09) | `hr.documents.read`; the employee is or was placed at a branch in scope (else 404); opening a file is logged |
| `POST /hr/document-types`, `PATCH /hr/document-types/:id`, `POST /hr/documents`, `POST /hr/documents/:id/remove` (HR-PEOPLE-09) | `hr.documents.manage`; same scope; the kinds are one list for the club |
| `GET /hr/warnings` (HR-PEOPLE-09) | `hr.warnings.read`, branch in scope |
| `GET /hr/warnings/staff`, `POST /hr/warnings`, `POST /hr/warnings/:id/withdraw` (HR-PEOPLE-09) | `hr.warnings.manage`, branch in scope; never to or for oneself; the employee works at the branch today |
| `GET /hr/courses`, `GET /hr/training` (HR-PEOPLE-09) | `hr.training.read`, branch in scope |
| `POST /hr/courses`, `PATCH /hr/courses/:id`, `GET /hr/training/staff`, `POST /hr/training`, `/:id/complete`, `/:id/cancel` (HR-PEOPLE-09) | `hr.training.manage`, branch in scope; never one's own training |
| `GET /hr/announcements`, `/:id/readers`, `POST /hr/announcements`, `/:id/archive` (HR-PEOPLE-09) | `hr.announcements.manage`, branch in scope; an announcement for every branch needs it at organization level |
| `GET /hr/my-records`, `POST /hr/my-records/announcements/:id/read`, `/warnings/:id/acknowledge`, `/training/:id/report` (HR-PEOPLE-09) | Staff authentication, one's own records only; refused for kiosk-only accounts |
| `POST /hr/leaves/:id/cancel` (HR-LEAVES-04) | Own waiting request: staff authentication. Someone else's request or any approved leave: `hr.leaves.approve`, never one's own |
| `GET /dashboard-customization/access` | Staff authentication; effective access resolved from role settings and optional employee override |
| `GET/PUT/DELETE /dashboard-customization/settings` | `staff.manage` plus OWNER-only service check; every change is audited |
| `GET /plans` | Staff authentication; global + visible-branch plans only |
| `POST /plans`, `PATCH /plans/:id` | `plan.manage`, plus in the service (SEC-PLAN-01): organization-wide plans and access beyond the home branch are OWNER-only; any other caller manages only plans of a branch in their scope |
| `POST /subscriptions` | `subscription.sell` |
| `GET /subscriptions/:id` | `member.finance.read` |
| `POST /subscriptions/:id/freeze`, `unfreeze` | `subscription.freeze` |
| `POST /subscriptions/:id/cancel` | `subscription.cancel` |
| `GET /members`, `GET /members/:id` | `member.read` (financial fields additionally require `member.finance.read`) |
| `GET /members/:id/statement` | `member.finance.read` |
| `POST /members`, `PATCH /members/:id`, `POST /members/:id/transfer` | `member.write` |
| All `/membership-policies/*` operations, including capability settings and version history | `membership.policy.manage` (OWNER only) + branch scope for branch-specific settings |
| `GET /catalog/units`, `GET /catalog/categories`, `GET /catalog/products`, `GET /catalog/products/:id`, `GET /catalog/products/:id/images/:imageId` | `product.read` + branch scope of the branch or record |
| `POST/PATCH /catalog/units` | `unit.manage` (OWNER only); system units cannot change |
| `POST /catalog/categories`, `PATCH /catalog/categories/:id`, `POST /catalog/categories/:id/archive` | `category.manage` + branch scope |
| `POST /catalog/products` | `product.create` + branch scope |
| `PATCH /catalog/products/:id`, barcode add/retire, image add/reorder/remove | `product.update` + branch scope |
| `POST /catalog/products/:id/archive`, `POST /catalog/products/:id/restore` | `product.delete` + branch scope |
| `GET /inventory/low-stock`, `GET /inventory/products/:id/movements`; `stock` field and `stock=` filter on product lists | `stock.read` + branch scope |
| `POST /inventory/products/:id/opening`, `POST /inventory/products/:id/adjustments`, `PUT /inventory/products/:id/threshold` | `stock.adjust` + branch scope; balance never below zero |
| `GET /inventory/stock` | `stock.read` + branch scope; costs, values and totals only with `stock.cost.read` there |
| `GET /inventory/profit`, `GET /inventory/products/:id/cost` | `stock.cost.read` + branch scope |
| `PUT /inventory/products/:id/cost` | `stock.adjust` and `stock.cost.read` + branch scope |
| `POST /inventory/counts` | `stock.adjust` + branch scope; Idempotency-Key |
| `GET /suppliers` | `purchase.read`; the amounts cover only the caller's branches |
| `POST /suppliers`, `PATCH /suppliers/:id` | `supplier.manage` |
| `GET /purchases`, `GET /purchases/:id` | `purchase.read` + branch scope |
| `POST /purchases` | `purchase.read` and `purchase.record` + branch scope; Idempotency-Key |
| `POST /purchases/:id/payments` | `purchase.read`, `expense.read` and `expense.record` + branch scope; Idempotency-Key; above the branch's expense limit it waits for approval |
| `POST /purchases/:id/cancel` | `purchase.read` and `purchase.cancel` + branch scope; refused while a payment stands; Idempotency-Key |
| `GET /stock-transfers`, `GET /stock-transfers/branches`, `GET /stock-transfers/:id` | `stock.transfer`; the caller's branch is one of the two |
| `POST /stock-transfers` | `stock.transfer` in the sending branch; Idempotency-Key |
| `POST /stock-transfers/:id/receive` | `stock.transfer` in the receiving branch; Idempotency-Key |
| `POST /stock-transfers/:id/cancel` | `stock.transfer` in either branch, while it is on its way; Idempotency-Key |
| `POST /pos/sales` | `pos.sell` + branch scope; a discount also needs `pos.discount` in the branch; linking a member needs the member's home branch in scope; Idempotency-Key |
| `GET /pos/sales`, `GET /pos/sales/:id` | `order.read` + branch scope |
| `POST /pos/sales/:id/cancel` | `pos.cancel` + branch scope; Idempotency-Key. Point-of-sale payments are refused by the manual refund, allocation and allocation-reversal routes |
| All `/leads/*` operations except conversion | `lead.manage` |
| `POST /leads/assign`, and `assignedToId` on `POST /leads` and `/leads/import` (LEADS-02) | `lead.manage`; giving a lead to anyone but oneself, or changing a colleague's, also needs `lead.assign` at the branch (checked in the service) |
| `GET /follow-up/contacts`, `GET /follow-up/on-time` (FOLLOW-UP-01) | Staff authentication, branch in scope, and `lead.manage` for leads or `member.followup.manage` for members; in the service one's own, everybody's only with `followup.log.view` and `followup.report.view` |
| `GET /follow-up/funnel` (FOLLOW-UP-01) | `followup.report.view`, branch in scope |
| `GET /follow-up/templates`, `GET /follow-up/sequences`, `GET /follow-up/settings` (FOLLOW-UP-01) | Staff authentication and one of `lead.manage`, `member.followup.manage`, or the permission that writes them; what is switched off only for whoever writes it |
| `POST`, `PUT`, `DELETE /follow-up/templates`, `POST /follow-up/templates/starters` (FOLLOW-UP-01) | `followup.template.manage` |
| `POST`, `PUT`, `DELETE /follow-up/sequences`, `PUT /follow-up/settings` (FOLLOW-UP-01) | `followup.settings.manage` |
| `GET`, `POST /follow-up/runs`, `POST /follow-up/runs/:id/stop` (FOLLOW-UP-01) | `lead.manage` for a lead, `member.followup.manage` for a member, at the person's branch (checked in the service) |
| `POST /members/:memberId/contacts` (FOLLOW-UP-01) | `member.followup.manage` at the member's home branch |
| `POST /leads/:id/convert` | `lead.manage` and `member.write` |
| All `/cash-sessions/*` operations | `cash.session` |
| `GET /expenses`, `GET /expenses/options`, `GET /expenses/categories` | `expense.read` + branch scope |
| `POST /expenses` | `expense.read` and `expense.record` + branch scope; Idempotency-Key; above the branch's limit it waits unless the caller holds `expense.approve` there |
| `POST /expenses/:id/approve`, `reject` | `expense.approve` + branch scope; never the caller's own; Idempotency-Key to approve |
| `POST /expenses/:id/withdraw` | `expense.record` + branch scope; only the person who recorded it, while it waits |
| `POST /expenses/:id/reverse` | `expense.reverse` + branch scope; Idempotency-Key |
| `GET/PUT /expenses/settings`, `POST /expenses/categories`, `PATCH /expenses/categories/:id`, `GET /expenses/accounts` | `expense.settings.manage` (organization-level) |
| `GET /accounting/overview`, `options`, `accounts`, `entries`, `entries/:id`, `ledger`, `statements/*`, `journals`, `income`, `months` (ACC-02) | `accounting.read` + branch scope; a member's name on an entry also needs `member.read` in that branch |
| `POST /accounting/journals` | `accounting.read` and `accounting.journal.create` + branch scope; Idempotency-Key; it waits unless the caller holds `accounting.journal.approve` there and the branch asks for no second person |
| `POST /accounting/journals/:id/approve`, `reject` | `accounting.journal.approve` + branch scope; never the caller's own; Idempotency-Key to approve |
| `POST /accounting/journals/:id/withdraw` | `accounting.journal.create` + branch scope; only the person who wrote it, while it waits |
| `POST /accounting/journals/:id/reverse` | `accounting.journal.reverse` + branch scope; Idempotency-Key |
| `POST /accounting/income`, `POST /accounting/income/:id/reverse` | `accounting.read` and `accounting.income.record`; `accounting.income.reverse`; branch scope; Idempotency-Key; cash needs an open drawer |
| `POST /accounting/months/close`, `reopen` | `accounting.read` with `accounting.month.close` or `accounting.month.reopen` + branch scope |
| `GET/PUT /accounting/settings`; `POST /accounting/accounts`, `PATCH /accounting/accounts/:code` | `accounting.settings.manage`; `accounting.accounts.manage` (both organization-level) |
| `GET /bank/options`, `GET /bank/statements`, `GET /bank/statements/:id` (FIN-PAGES-01) | `bank.read` + branch scope |
| `POST /bank/statements`, `PATCH`, `DELETE` and every step under `/bank/statements/:id` (FIN-PAGES-01) | `bank.read` and `bank.reconcile` (`bank.reconcile` alone to remove) + the statement's own branch; Idempotency-Key to write a statement or lines, and to tie or untie a line |
| `GET /assets`, `options`, `depreciation`, `GET /assets/:id` (FIN-PAGES-01) | `asset.read` + branch scope |
| `GET /assets/expenses` (FIN-PAGES-01) | `asset.manage` and `expense.read` + branch scope |
| `POST /assets`, `PATCH /assets/:id`, `remove`, `maintenance` (FIN-PAGES-01) | `asset.manage` (with `asset.read` where the answer shows more) + the asset's own branch; Idempotency-Key except to change |
| `POST /assets/:id/dispose`, `POST /assets/:id/disposal/reverse` (FIN-PAGES-01) | `asset.dispose` + branch scope; Idempotency-Key; cash needs an open drawer |
| `POST /assets/depreciation`, `POST /assets/depreciation/:id/reverse` (FIN-PAGES-01) | `asset.depreciate` (with `asset.read` to post) + branch scope; Idempotency-Key; the month and total that were read |
| `GET /budgets`; `PUT /budgets`, `POST /budgets/copy` (FIN-PAGES-01) | `budget.read`; with `budget.manage`; branch scope |
| `GET/PUT /finance-settings`, `/finance-settings/asset-categories` (FIN-PAGES-01) | `finance.settings.manage` (organization-level) |
| `GET /invoice-templates`; `PUT /invoice-templates` (FIN-PAGES-01) | `invoice.read` + branch scope; `invoice.template.manage` (organization-level) |
| `POST /payments`, `GET /payments`, `GET /payments/:id` | `payment.collect` |
| `POST /payments/:id/allocations`, `POST /payment-allocations/:id/reverse` | `payment.allocate` |
| `POST /payments/:id/refund` | `payment.refund` |
| All `/invoices/*` reads | `invoice.read` |
| `POST /check-ins` | `checkin.record` |
| `GET /check-ins` with `branchId` | `checkin.history.read` within the requested branch scope |
| `GET /check-ins` without `branchId` | `checkin.history.read` and `checkin.history.all_branches`, both held at organization level; returns all branches, including historical records for inactive branches |
| `GET /members/{id}/attendance-calendar` | `checkin.history.read` |
| `GET /attendance/analytics/summary`, `/by-gender`, `/trends`, `/period-comparison` | `attendance.analytics.read` (branch) |
| `GET /attendance/analytics/branches` | `attendance.analytics.all_branches` (ORG; no branch-only grants) |
| `GET /attendance/analytics/export` | `attendance.analytics.read` + `attendance.report.export` (both required; branch scope) |
| All `/reports/*` operations | `report.view` |
| `GET /audit-logs` | `audit.read` |
| `POST /imports/members` | `import.run` |
| All `/roles/*` operations (SEC-RBAC-01) | `role.manage` for all branches (organization level); the OWNER role and kiosk permissions outside the allow-list cannot be edited |
| `GET /outbox/dead-letters`, `POST /outbox/dead-letters/:eventId/replay` | `branch.manage` (OWNER only); listing omits event payloads, replay requires a controlled reason code and creates an audit row |
| `GET /outbox/workers` | `branch.manage` (OWNER only); bounded heartbeat metadata projection, no event payloads or member data |

The executable route-metadata test verifies that every registered controller handler is classified as public, member-audience, staff-auth-only (explicit allowlist), or permission-protected. A newly added handler cannot silently inherit an undocumented access policy.

## 3. Branch-scope policy

1. A staff user with an `OWNER` assignment or a branch-null assignment has all-branch base scope. Otherwise the base scope is the union of assigned branch IDs.
2. The global guard first requires every route permission to be held in at least one assignment, then narrows the request's branch scope to the branches where **all** route permissions are held (`narrowScopeToPermissions` in `src/auth/staff-scope.ts`). If no branch qualifies, the request is refused with 403. Every existing scope helper (`assertBranch`, `branchFilter`, `canAccessBranch`, `scopedBranchIds`) then works on the narrowed scope. A permission checked inside a service for a specific branch uses `hasPermission(staff, permission, branchId)` (for example `discount.apply` for the sale branch).
3. `GET /auth/me` returns `branchPermissions` (one entry per branch, `branchId: null` for every-branch grants); the staff console shows tabs and actions for the selected branch from it.
3. Named-branch writes use `assertBranch`; branch-owned list queries use `branchFilter` or a domain-specific equivalent before count/pagination.
4. Resource reads and mutations must verify the resource's branch and all linked resources (member home branch, subscription sold-at branch, invoice/payment branch) before exposing data or writing.
5. A manager's nested staff assignments are filtered to visible branches. Unfiltered plan lists include global plans and plans for visible branches only.
6. Member statements include only ledger rows whose journal-entry branch is visible to the caller. OWNER retains consolidated visibility. Running balances are recomputed over the visible rows and separately per currency.
7. Payment collection checks the selected collecting branch, member home branch, linked subscription branch, currency equality and optional invoice/member/subscription relationship before financial writes. No FX conversion is inferred.
8. Attendance may evaluate an out-of-home-branch member for an access decision only through the authorized check-in workflow; the response remains minimal and does not authorize general cross-branch profile access.
9. Member routes use the member JWT audience and derive member identity from the token. A caller-supplied member ID is not accepted as identity.
10. There is no PostgreSQL RLS in this release. Do not claim database-enforced branch isolation or add `tenant_id` to the operational core.

## 4. Verification and change control

- `test/permissions.spec.ts` locks the role matrix and ensures every registered controller route has an explicit access classification.
- `src/auth/staff-scope.spec.ts` and `test/permissions-per-branch.e2e-spec.ts` lock per-branch permission narrowing (reports, staff management, discounts, audit logs, `/auth/me`).
- `test/operations.e2e-spec.ts` and `test/auth.e2e-spec.ts` provide negative cross-branch, IDOR, role and token-audience coverage for concrete data workflows.
- Every new route must update this matrix, controller metadata tests, OpenAPI and the relevant branch-scope E2E case in the same change.
- This matrix documents current code; it does not substitute for service-level branch checks.
- `src/auth/permissions.spec.ts` also checks that every permission route declares a route scope (`branch`, `org` or `mixed`) that matches its permissions' levels; `src/auth/rbac-resolution.spec.ts`, `src/org/staff-rules.spec.ts` and `test/roles.e2e-spec.ts` lock the SEC-RBAC-01 rules.

## 5. Role settings and custom roles (SEC-RBAC-01)

1. **Levels.** Each permission has a level in `PERMISSION_LEVELS` and in the `permission_catalog` table, which the server checks at start-up. BRANCH permissions can be set per branch; ORG permissions (`branch.manage`, `unit.manage`, `role.manage`, `staff.assign.*`) are held only through an all-branch assignment; MIXED permissions (`plan.manage`, `membership.policy.manage`) act in a branch, and their organization-wide half needs an organization-level holding.
2. **Resolution.** For an assignment: OWNER holds everything; a branch setting, then the organization setting, then the code default (a custom role has no default: not granted). A kiosk never holds a permission outside `KIOSK_ALLOWED`.
3. **`all` scope** is given only through an organization-level grant that no branch setting removes; otherwise the guard builds an explicit list of branches.
4. **Staff rules.** Only an owner manages an owner, gives the owner role or gives an all-branch assignment, and the last owner cannot be removed. Giving or managing BRANCH_MANAGER or ACCOUNTANT needs `staff.assign.manager` / `staff.assign.accountant` (owner by default, as before). Other actors may give or manage only permissions they hold themselves in that branch. Refusals stay 404 on staff records, as before. A kiosk user holds no other assignment.
5. **Concurrency.** Role setting changes and staff assignment changes take one advisory lock and recompute the actor's permissions inside the transaction.
6. **History.** Every change is written to `role_permission_changes` (append-only) and audited.
7. **Groups and explanations.** `src/common/permission-info.ts` puts every permission in one of eight groups with an Arabic label and explanation; `GET /roles/permissions` returns them in screen order. Its `Record<Permission, …>` type means a new permission cannot be added without a group and an explanation, and the route-policy test means a new route cannot be added without a documented permission, so every future function is customizable and explained by construction.

| `PUT/DELETE /plans/:id/branch-prices/:branchId` (F-53) | `plan.manage` + branch in scope + OWNER (branch prices belong to organization-wide plans; SEC-PLAN-01) |

## HR-02C — Employee contracts and compensation

All eight permissions below are ORG-level and OWNER-only by default. They may be explicitly granted through the existing organization-level RBAC settings; branch-level assignments cannot satisfy them. Compensation access is separate from general contract access.

| Permission | OWNER default | Other system roles |
|---|:---:|:---:|
| `hr.contracts.read` | ✓ | — |
| `hr.contracts.create` | ✓ | — |
| `hr.contracts.update` | ✓ | — |
| `hr.contracts.submit` | ✓ | — |
| `hr.contracts.approve` | ✓ | — |
| `hr.contracts.terminate` | ✓ | — |
| `hr.compensation.read` | ✓ | — |
| `hr.compensation.manage` | ✓ | — |

The API omits compensation fields unless `hr.compensation.read` is held. Supplying or changing compensation requires `hr.compensation.manage`. Approving a version that contains compensation also requires compensation-read access.

## HR-RBAC-01 — Staff permission split (owner approval 2026-12-17)

- `staff.manage` is split by action. `staff.read` lists staff on its own; `staff.create`, `staff.update`, `staff.password.reset` and `staff.status` are switches on top of `staff.manage`, which keeps assignments and the right to give the RECEPTIONIST, TRAINER and KIOSK base roles.
- All five are BRANCH level and never held by the kiosk. Code defaults give them to OWNER and BRANCH_MANAGER, the same roles as `staff.manage`.
- Migration `20261217150000_hr_rbac_01_staff_permission_split` copies every existing `staff.manage` setting row (system or custom role, organization or branch) to the five codes with the same value, so no role gains or loses access on release.
- The service checks the action permission in every branch of the target account (refused as 404, like other staff refusals); owner protection, the all-branch rule and the subset rule are unchanged.
- HR contracts: nobody approves a contract version of their own employee profile, the owner included (in addition to the existing submitter rule).

## HR-STAFF-02 — Add-staff screen and teams (owner approval 2026-12-17)

- `POST /staff` can also save gender, classifications, the default home page, a photo, the HR profile (title, start date) and a team, in one transaction. The HR part needs `hr.employee.manage` in the employee's main branch, and the team part needs `hr.teams.manage` in the team's branch; if either is refused, nothing is saved. A kiosk account cannot be added to HR.
- Classifications (trainer, sales, admin, team lead, other) grant no permission. They decide the lists a person appears in: a trainer classification makes the person a trainer at their branches (enrollment trainer list and the subscription trainer check), sales staff come first in the seller list, and only staff classified as team lead can lead a team. Removing the team-lead classification removes the lead from their teams. Only whoever manages the account changes classifications.
- `hr.teams.read` and `hr.teams.manage` are BRANCH level, never the kiosk, and default to OWNER and BRANCH_MANAGER. Members of a team must work at the team's branch.

## NOTIF-RBAC-01 — Alert receive permissions (owner request 2026-12-17)

- New Roles group "الإشعارات والتنبيهات" with `notify.subscriptions`, `notify.leads`, `notify.cash` (BRANCH) and `notify.whatsapp` (ORG). They only decide which alerts reach the bell; none grants using a feature or approving a request.
- An alert shows in a branch only when the reader holds both its receive permission and the permission of the screen it opens there. The WhatsApp alert needs both at organization level.
- Code defaults follow the screen permission, and migration `20261217180000_notif_rbac_01_receive_permissions` copies every existing setting row of each screen permission to its receive code, so nobody's bell changes on release.
- Per-employee exceptions (`staff_notification_preferences`), set from the staff edit page, replace the receive permission for that employee in every branch (ON or OFF). An exception never replaces the screen permission. Changing one needs `staff.update` + `staff.manage` in every branch of the employee, is refused for one's own account, and is written to the audit log.

## HR-SHIFTS-03 — Shifts and staff attendance (owner approval 2026-12-17)

- Six BRANCH-level codes: `hr.shifts.read`, `hr.shifts.manage`, `hr.attendance.read`, `hr.attendance.record`, `hr.attendance.correct` and `hr.attendance.scan`. All default to OWNER and BRANCH_MANAGER; `hr.attendance.scan` also to RECEPTIONIST and KIOSK, and it is the kiosk's second allowed code (with `checkin.record`).
- `notify.attendance` joins the Roles group "الإشعارات والتنبيهات" (BRANCH; default OWNER and BRANCH_MANAGER). It shows the day's late clock-ins and pending corrections, only together with `hr.attendance.read`. Per-employee exceptions accept the new kind `attendance`.
- Clock-ins come from a staff member's own code, signed by the server and valid for 60 seconds, scanned at the club (reception or kiosk), or from a manager at the moment it happens. There is no clock-in from a phone away from the club. Anything in the past is a correction.
- Nobody records or decides about their own attendance. A correction of one's own record, or one asked by a holder of `hr.attendance.record` only, waits for a decision by a holder of `hr.attendance.correct`.

## HR-LEAVES-04 — Staff leave (owner approval 2026-12-17)

- Two BRANCH-level codes, `hr.leaves.read` and `hr.leaves.approve` (default OWNER and BRANCH_MANAGER), and one ORG-level code, `hr.leaves.manage` (OWNER only), for leave types and each employee's own days a year.
- `notify.leaves` joins the Roles group "الإشعارات والتنبيهات" (BRANCH; default OWNER and BRANCH_MANAGER). It shows the leave requests waiting at a branch, only together with `hr.leaves.read`. Per-employee exceptions accept the new kind `leaves`.
- Nobody decides or cancels their own approved leave. An employee may withdraw their own request while it waits.

## NOTIF-HUB-01 — Notification centre linked to the app (owner request 2026-12-17)

- Every feature's alerts come from one source file under `src/notifications/sources/`, listed in `sources/index.ts`. A source names its receive kind and the screen permission of the page its cards open; an organization-wide source needs both at organization level.
- New kinds: `notify.followups` (member follow-ups due) and `notify.stock` (low or out of stock), BRANCH level, defaults following `member.followup.manage` and `stock.read`; migration `20261217210000_notif_hub_01_feature_alerts` copies their setting rows. Failed WhatsApp messages join `notify.whatsapp` with `whatsapp.message.manage`.
- `notification-sources.spec.ts` fails the build when a kind has no switch in the alerts group, a switch has no source, a source opens no real screen, or a system role's default switch differs from whether it can open a screen of that kind. So every future feature with alerts appears in Roles by itself.

## SRV-01 — Services and services included in packages (owner approval 2026-12-17)

- New Roles group "الخدمات والحجوزات". `service.read`, `service.redeem` and `service.reverse` are BRANCH level; `service.manage` is MIXED like `plan.manage`; `service.settings.manage` is ORG level.
- Defaults (owner's "اعتمد التوصيات", PKG-02 D7 and D9): the OWNER everything; BRANCH_MANAGER reads, manages their own branch's services, records and reverses uses; RECEPTIONIST reads and records uses. No setting rows are added.
- Services are off until the owner turns them on in Settings. While off, setting services up and recording uses are refused; reading, and reversing a wrong use, still work, and no balance is lost.

## SRV-02 — Service bookings (owner approval 2026-12-17)

- Five BRANCH-level permissions in the Roles group "الخدمات والحجوزات": `service.booking.read`, `.own`, `.manage`, `.complete`, `.refund`.
- Defaults (owner's "اعتمد التوصيات", recommendation 6): the OWNER and BRANCH_MANAGER everything; RECEPTIONIST reads, books, cancels unpaid bookings and completes; TRAINER sees and completes only their own bookings. Cancelling a paid booking (credit note and refund) is the manager's (recommendation 3).
- The migration adds the five codes to `permission_catalog`; no role setting rows are added, so the defaults above apply until the owner changes them in Roles.

## SRV-03 — Services linked to the app (owner approval 2026-12-17)

- `service.sell` (BRANCH, Roles group "الخدمات والحجوزات"): sell a freeze-days service on its own. Default for the OWNER, BRANCH_MANAGER and RECEPTIONIST (recommendation 6: reception sells and redeems). A discount still needs `discount.apply`.
- `notify.bookings` (BRANCH, Roles group "الإشعارات والتنبيهات"): app bookings waiting and bookings not marked. Default where the role holds `service.booking.read` (OWNER, BRANCH_MANAGER, RECEPTIONIST).
- The bookings report uses the existing `report.view` and also needs `service.booking.read`.
- The migration adds both codes to `permission_catalog`; no role setting rows are added.

## SRV-04 — Booking services in the member app (owner approval 2026-12-17)

- No new staff permission. The six `/member/services` and `/member/service-bookings` routes take the member token only and act on that member; staff tokens are refused (401).
- Confirming an app booking stays `service.booking.manage`; the payment taken with it is checked like any booking payment.


## Unified Attendance Center — cross-branch history (owner approval 2026-12-19)

- The existing Roles group is renamed from “الحضور” to “سجل الحضور”; it is extended in place, never duplicated.
- `checkin.history.read` remains the independent BRANCH-level read permission. `checkin.record` remains separate and grants no history access.
- `checkin.history.all_branches` is an ORG-level permission, not granted by default to any non-owner role and never kiosk-allowed. It must be explicitly granted through the existing organization-level role settings.
- A cross-branch request (GET /check-ins without `branchId`) requires both `checkin.history.all_branches` and `checkin.history.read` at organization level. A branch-level assignment or branch override cannot widen the query.
- Branch-specific requests continue to call `assertBranch`; all-branch results include branch identity and use each branch's timezone when filtering a local calendar day.
