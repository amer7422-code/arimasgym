# BR-LINK-01: The subscription follows a member who changes branch

Found in the owner's branch review of 2026-12-25 («راجع جيدا الاقسام و الوظائف و الفروع حتي يترابط النظام»).

## What was wrong

«نقل إلى فرع آخر» changed the member's home branch only. A subscription of a package for the home branch keeps the list of
branches it opens from the day it was sold, so after a move it still opened the old branch. The new branch's door refused
the member.

## What it does now

- Current, frozen and coming subscriptions of home-branch packages move with the member and open the new branch only.
- The move form has a switch, «نقل اشتراك الفرع الأساسي معه», on by default. Turned off, the subscription stays at the
  old branch, and the form says so. It shows only when the member has such a subscription.
- Packages for selected branches or for every branch do not change.
- Price, dates, sessions, balance, invoices and the branch that sold it do not change.
- The audit entry of the move lists the subscriptions that moved.

## Permission and switches

The move's own permission and the button's switch in Settings > تخصيص شاشة الأعضاء, as before.

## Data and API

No migration. `POST /members/:id/transfer` takes an optional `moveSubscriptions` (default true).

## Members moved before this

Their subscriptions are not changed by the release. How many there are needs a read of the club's data, with the owner's yes.

## Rollback

Revert the code. Subscriptions already moved keep the new branch.
