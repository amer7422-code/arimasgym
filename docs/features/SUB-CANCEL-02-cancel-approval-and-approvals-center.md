# SUB-CANCEL-02 and APPROVALS-01: cancel approval and the approvals center

Second part of section 5 "الاسترداد والإلغاء" of the subscription settings (SUB-CANCEL-01), and a new screen. The
owner chose cancel approval next ("1", Dec 24), approved the design and added the center in the same message: "نعم و
ضيف مركّز الموافقات يشمل كل موافقات النظام", with a screenshot of the screen.

## 1. Cancel approval

| Setting | Default | Behaviour |
|---|---|---|
| `cancelApprovalRequired` | off | Staff without `subscription.cancel.approve` send a cancel request instead of cancelling. Holders of the final approval still cancel directly |
| `cancelApprovalFirstStep` | off | A request first needs `subscription.cancel.approve_first`, then the final approval. Shown only while approval is on, and turned off with it |

- **Request** (`POST /subscriptions/{id}/cancel-requests`, `subscription.cancel`, Idempotency-Key): the reason and the
  cancel rules are checked when the request is sent, so a cancel that cannot happen is refused at once. The request keeps
  the day's estimate (credit and fee). **The subscription stays as it is**: the member keeps coming in until approval.
  One request waits per subscription; a direct cancel is refused while one waits.
- **First approval**: status `PENDING_FIRST` → `PENDING_FINAL`.
- **Final approval**: the cancel happens in the same transaction with the settings of the approval day (credit, fee,
  refund offer), the same code as a direct cancel (`SubscriptionsService.cancelWithin`). Rules the requester passed with
  `subscription.cancel.override` pass again; new ones need the approver's own override. The cancel's audit row carries
  the request id. A subscription that ended another way meanwhile closes the request as withdrawn.
- **Reject** (reason 3 to 500 characters) or **withdraw** (`/withdraw`): the subscription stays as it was.
- Nobody approves or rejects their own request, and the first and final approvals come from two people (the same rule
  as transfer requests, `requestDecision`).
- The member profile shows the waiting request on the subscription card (estimate, step, buttons for who may act), and
  hides the cancel button while it waits. The cancel form says that it sends a request.
- Bell cards `subscriptions.cancel_first_pending` and `subscriptions.cancel_pending` (subscriptions switch) reach holders
  of the step's approval in the member's branch, and open the profile or the approvals center.
- Permissions `subscription.cancel.approve_first` and `subscription.cancel.approve` (BRANCH): owner only until given in Roles.

## 2. The approvals center (`#/system/approvals`, `GET /approvals`)

The owner's screen: tabs معلق (with a count) / معتمد / مرفوض / ملغية, a search by name or request number, a type filter,
dates from and to, and a table الطلب / طلب بواسطة / التاريخ / الحالة / الإجراءات, with the empty state "لا توجد طلبات."

| Type | Shown to | Decided from the center |
|---|---|---|
| Subscription transfer | `subscription.transfer.approve_first` / `.approve` in the branch, and the requester | Approve, reject, withdraw (their own routes) |
| Subscription cancel | `subscription.cancel.approve_first` / `.approve` in the branch, and the requester | Approve, reject, withdraw |
| Leave | `hr.leaves.approve` in the branch | Approve, reject (nobody decides their own) |
| Attendance correction | `hr.attendance.correct` in the branch | Approve, reject (nobody decides their own) |
| Contract version | `hr.contracts.approve`, organization-wide | Opens the employee file |
| Payroll period | `hr.payroll.review` in the branch (review), `hr.payroll.approve` organization-wide (approval) | Opens the payroll screen |

- The center only reads. Every button calls the feature's own route, which checks the permission and the rules again.
  Contracts and payroll post money or need their own screen, so the center opens them there.
- The pending count is what waits for the caller's decision. Each type shows its 200 newest requests; the screen says
  when there were more. Dates are the request day in the club's time zone.
- Built with the shared kit (`PageHeader`, `Tabs` as a segmented control, `FilterBar`, `DataTable`, `Button`, `Modal`,
  `EmptyState`) and the icon registry (`approvals`), following the owner's Apple-style direction. No shared style changed.

## 3. Not built

- Member-app cancel requests (no member app in this repo yet).
- Freeze, upgrade and other requests that do not need approval today; they join the center when they do.

## 4. Rollback

See the migration `20261224140000_sub_cancel_02_approvals`. The center has no table.
