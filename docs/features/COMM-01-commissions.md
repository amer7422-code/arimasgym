# COMM-01: commissions on collected money

Owner's choice (2027-01-01): «ابنِ العمولة عند التحصيل», picked from three rule sets (on collection, on sale, with the monthly
target) and given for the code only, new tables included. Pushing, merging and applying the migration to production each
need their own yes.

## The rule

- **Money that came in earns, not a sale.** A percentage of each amount collected, for the person the sellers report names:
  the subscription's seller, the shop's cashier, whoever made the service's invoice. An instalment earns when it is paid.
- **A trainer session earns a fixed amount**, for the trainer written on it.
- **What goes back takes its commission back.** A cancellation or a credit note releases the payment, and the release gives
  back exactly what the payment gave, whatever the rates are by then. So does a session that is taken back.
- **Renewals have a rate of their own.** It works only while the subscription settings mark renewals; until then every
  subscription earns the rate of new ones, and the rates window says so.
- **Rates are the owner's, by branch, from a month on.** Everything starts off and empty. One person can have other rates, or
  none. A month that is over keeps its rates. Nobody sets their own exception.
- **Nothing old is touched.** What was sold before the first month of commissions earns nothing, also when it is paid later.
- The rate is that of the month the money was paid in. The month an amount belongs to follows the branch's own clock.

## From a commission to the salary

- Calculating a payroll month puts everything its people earned on **one line of the payslip, «عمولة»**: the month's, and
  older ones up to a year back that no payslip holds. An earlier month that is not approved yet keeps its own.
- From every branch the person sold or trained at, in the payroll's currency.
- Each payment and each session is paid for once: a unique index holds it, whoever calculates and however often.
- The line can be negative when more went back than came in. It can be left out with a reason, like any automatic line; it
  then stays out, and a later release of the same money takes nothing.
- Approving the month freezes what the line is made of. What comes later goes into the next payslip.
- **The ledger is the payroll's**: approval posts the salary with its commission (debit 5100, credit 2100) and the payment
  settles it, both through LedgerService as before. This feature writes no entry of its own.

## The page (`#/commissions`, beside Payroll)

- One month at a time. A seller or a trainer sees **my commission**: the sum, what it comes from, how much is on a payslip,
  their rates, and every payment and session behind it.
- Whoever may sees the whole branch: the sum, each person, their details, and a download.
- **Commissions that wait for somebody**: people who earned but have no payslip, with what to do: no employee file, no
  approved monthly salary, a contract that is not monthly or in another currency. Nothing is lost while it waits.

## Permissions and settings

| Permission | Default roles |
|---|---|
| `commission.own`: what one earned oneself | Owner, branch manager, receptionist, trainer |
| `commission.read`: everybody's at the branch | Owner |
| `commission.manage`: the rates, and everybody's | Owner |

Settings > Staff > Customise commissions hides the two buttons and each part of the page. It changes nothing that is counted.

## Linked to the rest

- **Payroll**: the line, with a link to what it is made of. **Sellers report**, **sales targets** and the **trainer's
  workspace**: a button to the page.
- **Package change**: the new subscription's seller follows «تسجيل الاشتراك الجديد باسم» of the change settings.
- **Changing a sale's seller** moves what no payslip holds yet; what a payslip holds stays with whoever got it.
- **Handing a seller's customers over** (SALES-TEAM-01) moves nothing that was collected before it: that stays with whoever
  looked after the subscription then. What is collected later is the new seller's.
- **Trainer sessions taken at the door** now keep the trainer of the day, so moving a member later moves no finished session.
  The trainers page and the trainer's file count them the same way.
- **Staff app**: every step uses routes that a later staff app can call as they are. The page can be a default home page.

## Data and API

- Migration `20270102010000_comm_01_commissions`: tables `commission_rates` and `commission_entries`, the line kind
  `COMMISSION`, which may be negative, and three permission rows. No existing row changes; the rollback is at the top of it.
- `GET /commissions`, `GET /commissions/detail`, `GET /commissions/rates`, `PUT /commissions/rates`.
- Audit `COMMISSION_RATES_SET`, with the rates before.

## Limits

- Only people with an approved monthly salary in the payroll get a payslip, so only they are paid.
- A payslip whose deductions are more than its pay is not approved, as before. When a large amount goes back, leave the line
  out or add an adjustment.
- After part of an invoice is credited, the part that stays follows the seller of today.
- The specialist of a service booking earns nothing for the session; whoever made the invoice earns the services rate.

## Not built

- Rates in steps, and a share between two people.
- Built later: a bonus for a reached sales target (SALES-TEAM-01), trainers' targets with a bonus (TRN-TARGETS-01), salary advances (ADV-01), and fixed allowances and overtime
  pay (PAY-EXTRAS-01).

Tests: `src/commissions/commissions.rules.spec.ts`, `src/hr/payroll-math.spec.ts`, `test/commissions.e2e-spec.ts`,
`CommissionsPage.test.tsx`. Verification pending: none of them was run before the first push.
