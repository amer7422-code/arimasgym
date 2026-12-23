# SUB-TRANSFER-02: approval of transfers between members

Second part of section 3 "التحويل بين الأعضاء" of the subscription settings (SUB-TRANSFER-01). The owner's reference
screen asked for "transfer needs approval, with an optional first approver and a final approver"; the owner agreed to
build it in a second PR and said "ابدأ" on Dec 23.

## 1. Behaviour

| Setting | Default | Behaviour |
|---|---|---|
| `transferApprovalRequired` | off | Staff without `subscription.transfer.approve` send a transfer request instead of transferring. Holders of the final approval still transfer directly |
| `transferApprovalFirstStep` | off | A request first needs `subscription.transfer.approve_first`, then the final approval. Shown only while approval is on, and turned off with it |

- **Request** (`POST /subscriptions/{id}/transfer-requests`): every transfer rule is checked when the request is sent, so
  a transfer that cannot happen is refused at once. Nothing moves yet. One request waits per subscription; a direct
  transfer is refused while one waits.
- **First approval**: status `PENDING_FIRST` → `PENDING_FINAL`.
- **Final approval**: the transfer happens in the same transaction, with every rule checked again. The transfer row
  records the requester as the one who made it (and the staff member credited when fees count for the transfer staff).
  Rules the requester passed with `subscription.transfer.override` pass again; others need the approver's own override.
- **Reject** (reason 3 to 500 characters) or **withdraw**: the subscription stays as it was.
- Nobody approves or rejects their own request, and the first and final approvals come from two people. With the first
  step on, someone besides the final approver needs `subscription.transfer.approve_first` (set in Roles).

## 2. Where staff see it

- The giver's subscription card on the member profile shows the waiting request, with approve, reject and withdraw
  buttons for those allowed. The transfer form says that it sends a request.
- Notification cards `subscriptions.transfer_first_pending` and `subscriptions.transfer_pending` (subscriptions switch)
  reach holders of the step's approval in the giver's branch, and open the giver's profile.
- Activity timeline: `SUBSCRIPTION_TRANSFER_REQUESTED`, `_FIRST_APPROVED`, `_REJECTED`, `_REQUEST_CANCELLED`, then the
  transfer's own rows.

## 3. Permissions

| Code | Level | Default roles | What it allows |
|---|---|---|---|
| `subscription.transfer.approve_first` | BRANCH | Owner only | First approval or rejection of a request |
| `subscription.transfer.approve` | BRANCH | Owner only | Final approval (makes the transfer), rejection, withdrawal; transfers directly while approval is on |

## 4. API

| Route | Access | |
|---|---|---|
| `POST /subscriptions/{id}/transfer-requests` | `subscription.transfer` | New, Idempotency-Key required |
| `POST /subscriptions/transfer-requests/{requestId}/approve` | staff; the step's permission in the giver's branch | New, Idempotency-Key required |
| `POST /subscriptions/transfer-requests/{requestId}/reject` | staff; an approver of the step | New, body `{ note }` |
| `POST /subscriptions/transfer-requests/{requestId}/cancel` | staff; the requester or a final approver | New |
| `POST /subscriptions/{id}/transfer` | as before | 409 while approval is required for the caller, or a request waits |
| `GET /subscriptions/transfer-rules` | as before | Adds `approvalRequired`, `approvalFirstStep` |
| `GET /members/{id}` | as before | Each subscription adds `pendingTransfer` |

## 5. Database

Migration `20261222230000_sub_transfer_02_approval`: two columns on `subscription_settings`, the table
`subscription_transfer_requests` (status check, approved ⇔ transfer set), and two permission catalog rows. No existing
row changes. Rollback steps are in the migration header.

## 6. Not built

- Requests that expire after a number of days.
- A WhatsApp message on a request or its decision.
- Transfer requests from the member app.
