# FOLLOW-UP-01: calls and follow-up

Owner's choice (2027-01-01): «ابنِ المكالمات أولاً», the first of two batches of the sales and follow-up plan, given for the
code only, new tables included. Pushing, merging and applying the migration to production each need their own yes. The second
batch (moving a seller's leads, the performance card, the team page, the leaderboard, a bonus for a sales target) is not part
of this.

Six pages of the plan became one page with five tabs, `#/calls` in Club management, and one place in Settings.

## Contacts

- **There is no second call log.** A contact stays where it was always kept: `lead_follow_ups` for a lead, and a closed
  `member_follow_ups` row for a member. Both gained a channel or a result, and the log reads the two together.
- One form records every contact, from the leads, from a member's file and from the follow-up list: how, what came of it, a
  note and the next date. It opens the phone, or WhatsApp with a ready text in it.
- **The system sends nothing by itself.** The WhatsApp link opens the staff member's own WhatsApp, and they press send.
- Eight results: answered, interested, asked for later, visit arranged, not interested, message sent, no answer, wrong number.
  "No answer" and "wrong number" leave a new lead new; every other contact moves it to "contacted", as before.
- A contact that nobody had planned can be recorded with a member too. It never counts as on time or late.
- Contacts recorded before this feature stay in the log, without a result, and a lead's without a channel.

## Ready texts

Written by situation (new enquiry, no answer, after a trial, ending soon, ended, absent, general). `{name}`, `{first_name}`,
`{staff}`, `{branch}` and `{club}` are filled in on the screen; any other word between braces is refused on saving. The list
starts empty, and six suggested Arabic texts can be added with one button.

## Steps

- A sequence is up to twelve steps: a day counted from the start, a channel, a ready text and a line on what to do. It is for
  leads or for members, at one branch or at every branch.
- **One follow-up is open at a time.** A lead's step is the lead's own follow-up date; a member's is a follow-up in their
  file. Recording the contact, or cancelling a member's step, opens the next one. A date that staff choose wins over the
  step's day.
- Steps for leads can start by themselves for a new enquiry that was given no date. Enquiries from before, and the ones
  imported from a file, never start by themselves.
- They stop by themselves when the lead becomes a member or is lost, and when the member subscribes, receives a transferred
  subscription or is merged into another file. Staff can stop them at any time; the follow-up that is open then stays.
- A run keeps its own copy of the steps, so a change is for whoever starts later.
- Nothing starts before the owner writes the first steps.

## The two reports

- **On time**: of the contacts that were due in the period, how many were made by the end of their day, in the branch's own
  time, with the days of grace that Settings allow. A member's follow-up counts for whoever it was given to, a lead's contact
  for whoever made it, and an open lead past its date for whoever looks after it. Cancelled follow-ups do not count.
  Members' follow-ups count from the beginning; **leads count from the day this is installed**, because a lead's date was not
  kept once the contact was made.
- **Sales funnel**: of the leads recorded in the period, how many were contacted, came for a trial and became members, where
  the others stopped, and half of them took how long. A database trigger writes the moment a lead first reaches each stage;
  the migration fills the past from the activity log, the follow-ups and the visits of guests, and leaves a moment empty where
  nothing tells it.

## Permissions and settings

| Permission | Default roles |
|---|---|
| `lead.manage`, `member.followup.manage` (as before): record contacts, use the texts and the steps, and see one's own in the log and in the on-time report | As before |
| `followup.log.view`: everybody's contacts at the branch | Owner, branch manager |
| `followup.report.view`: everybody's on-time figures, and the funnel | Owner, branch manager |
| `followup.template.manage`: write the ready texts (organization) | Owner |
| `followup.settings.manage`: write the steps and the rules (organization) | Owner |

Settings > Customers and registration:

- **Calls and follow-up**: for each branch, the days allowed after a date (0 to 7) and a share to reach, which only colours
  the report and never touches pay.
- **Customise calls and follow-up**: each field (the result and the note can be required), button, tab and result.

## Linked to the rest

- **Leads** (list, stages and calendar), **member's file** and **member follow-ups** open the same form, and link to the page.
- **Bell**: the cards for a lead's and a member's follow-up cover the steps, so there is no new card.
- **Activity log**: every text, sequence, run and setting, and each contact.
- **Staff app**: every step uses routes that a later staff app can call as they are. The page can be a default home page.

## What it does not do

It makes no calls, records no sound, and does not know whether a call was made or a message was sent: it keeps what the staff
member says.

## Data

Migration `20270102050000_follow_up_01_calls_templates_steps`: tables `follow_up_templates`, `follow_up_sequences`,
`follow_up_runs` and `follow_up_settings`; columns on `lead_follow_ups` (channel, result, due_at), `member_follow_ups`
(result, planned, run_id, run_step) and `leads` (contacted_at, trial_at, converted_at, lost_at) with the trigger
`leads_stage_times`; four permissions. No existing value is changed. The notes for taking it back are in the file.

## Checks

Tests are written and have not been run: `src/follow-up/follow-up.rules.spec.ts`, `test/follow-up.e2e-spec.ts`,
`CallsPage.test.tsx` and `LeadsPage.test.tsx`. Verification pending.
