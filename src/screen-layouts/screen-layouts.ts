import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Permission } from '../common/permissions';

// UI-KIT-02 (owner's rule, Dec 17: "اجعل كل زر قابل للتخصيص و في الاضافات المستقبلية"): one place where the club
// decides, per screen, which fields show and which must be filled, and which buttons and table columns show.
// A screen registers its items here; Settings lists them by itself, so a feature added later only adds a line.
//
// Stored as one JSON object per screen in screen_layouts.layout. A missing row or key keeps its default, so a new
// screen or an empty table is today's screen. Only what a screen marks REQUIRED is enforced by that screen's own
// service; hiding is display only and never a permission (the routes still check those).
//
// The add-member screen keeps its own layout (subscription_settings.add_member_layout, MEM-ADD-005), which came
// first; Settings links both.

export type FieldMode = 'HIDDEN' | 'OPTIONAL' | 'REQUIRED';
export type ShowMode = 'SHOWN' | 'HIDDEN';

const FIELD_MODES: readonly FieldMode[] = ['HIDDEN', 'OPTIONAL', 'REQUIRED'];
const SHOW_MODES: readonly ShowMode[] = ['SHOWN', 'HIDDEN'];

export interface FieldSpec { modes: readonly FieldMode[]; default: FieldMode }
export interface ShowSpec { default: ShowMode }

export interface ScreenSpec {
  // The existing organization-level permission that already guards this screen's settings. No new permission.
  manage: Permission;
  fields: Record<string, FieldSpec>;
  buttons: Record<string, ShowSpec>;
  columns: Record<string, ShowSpec>;
}

export const SCREENS = {
  // Leads (#/leads). Name and phone are always shown and required; the status column and the row's own
  // follow-up form are not optional parts of the screen.
  leads: {
    manage: 'subscription.settings.manage',
    fields: {
      source: { modes: FIELD_MODES, default: 'OPTIONAL' },
      nextFollowUpAt: { modes: FIELD_MODES, default: 'OPTIONAL' },
      // LEADS-02: who looks after the lead.
      assignedTo: { modes: FIELD_MODES, default: 'OPTIONAL' },
    },
    buttons: {
      followUp: { default: 'SHOWN' },
      convert: { default: 'SHOWN' },
      markLost: { default: 'SHOWN' },
      // LEADS-01: leads from a file; the button also needs import.run.
      importLeads: { default: 'SHOWN' },
      // LEADS-02: take a lead, or give several to a staff member (that needs lead.assign).
      assign: { default: 'SHOWN' },
    },
    columns: {
      // LEADS-01: the other ways to look at the list.
      board: { default: 'SHOWN' },
      calendar: { default: 'SHOWN' },
      funnel: { default: 'SHOWN' },
      source: { default: 'SHOWN' },
      followDate: { default: 'SHOWN' },
      // SUB-INVITES-01: who invited the friend, and the pass's state.
      invite: { default: 'SHOWN' },
      // LEADS-02: the staff member's column with its filter, and the comparison of staff in the report.
      assignedTo: { default: 'SHOWN' },
      staffReport: { default: 'SHOWN' },
    },
  },
  // SET-LAYOUT-02: members (#/members). Name and member number always show; the profile's other cards keep their
  // own permissions. Display only, so no field is listed and no service enforces anything.
  members: {
    manage: 'subscription.settings.manage',
    fields: {},
    buttons: {
      quickAdd: { default: 'SHOWN' },
      edit: { default: 'SHOWN' },
      branchTransfer: { default: 'SHOWN' },
      statement: { default: 'SHOWN' },
      // TRN-SESS-01: record a completed trainer session from the member's file.
      trainerSession: { default: 'SHOWN' },
      // SMALL-01: the list as a file, and the review of duplicates. Each still needs its own permission.
      exportMembers: { default: 'SHOWN' },
      duplicates: { default: 'SHOWN' },
    },
    columns: {
      phone: { default: 'SHOWN' },
      branch: { default: 'SHOWN' },
      // SMALL-01: files closed by a merge, found when somebody searches for them.
      mergedFiles: { default: 'SHOWN' },
    },
  },
  // SET-LAYOUT-02: staff directory (#/staff). The Add to HR button (HR-ENROLL-07, PR 237) gets its switch here, so no
  // separate setting or table is needed. Each button still needs its own permission.
  staff: {
    manage: 'hr.screens.manage',
    fields: {},
    buttons: {
      addToHr: { default: 'SHOWN' },
      resetPassword: { default: 'SHOWN' },
      toggleStatus: { default: 'SHOWN' },
    },
    columns: {
      staffType: { default: 'SHOWN' },
      jobAndTeams: { default: 'SHOWN' },
      status: { default: 'SHOWN' },
      joined: { default: 'SHOWN' },
    },
  },
  // SET-LAYOUT-04: reception (#/reception). The scan box, the result and its reason always show. Hiding a line only
  // hides it on screen: the server still decides entry the same way. Owned by the membership policy holder.
  reception: {
    manage: 'membership.policy.manage',
    fields: {},
    buttons: {},
    columns: {
      subscription: { default: 'SHOWN' },
      balance: { default: 'SHOWN' },
      reason: { default: 'SHOWN' },
    },
  },
  // SET-LAYOUT-04: point of sale (#/pos). Pay, the cart and the totals always show. Each part still needs its own
  // permission (a discount needs pos.discount), and a held order that already carries a customer or a discount shows
  // that part whatever the layout says.
  pos: {
    manage: 'role.manage',
    fields: {},
    buttons: {
      hold: { default: 'SHOWN' },
      clear: { default: 'SHOWN' },
      orders: { default: 'SHOWN' },
    },
    columns: {
      customer: { default: 'SHOWN' },
      discount: { default: 'SHOWN' },
    },
  },
  // SET-LAYOUT-04: invoices (#/invoices). Number, total and the detail button always show; the printed invoice is
  // never changed by this layout.
  invoices: {
    manage: 'role.manage',
    fields: {},
    buttons: {
      print: { default: 'SHOWN' },
    },
    columns: {
      member: { default: 'SHOWN' },
      date: { default: 'SHOWN' },
      outstanding: { default: 'SHOWN' },
      currency: { default: 'SHOWN' },
    },
  },
  // DASH-LOOK-01: the dashboard. Every part still needs its own permission (the revenue card needs report.view, each
  // button and number needs its screen's permission); this layout only hides a part for the whole club.
  dashboard: {
    manage: 'role.manage',
    fields: {},
    buttons: {
      addMember: { default: 'SHOWN' },
      newSubscription: { default: 'SHOWN' },
      checkIn: { default: 'SHOWN' },
      payment: { default: 'SHOWN' },
    },
    columns: {
      revenueGlance: { default: 'SHOWN' },
      cardNumbers: { default: 'SHOWN' },
      alertsPanel: { default: 'SHOWN' },
      // DASH-LOOK-02: white glass and vivid colours on the dashboard, in the liquid glass colour style.
      brightColours: { default: 'SHOWN' },
    },
  },
  // REP-LISTS-01: the report lists (#/reports/lists). Hiding a list or the download button is display only: the lists
  // still need report.view, and the sellers list a sales permission.
  reportLists: {
    manage: 'role.manage',
    fields: {},
    buttons: {
      export: { default: 'SHOWN' },
    },
    columns: {
      instalments: { default: 'SHOWN' },
      absent: { default: 'SHOWN' },
      refunds: { default: 'SHOWN' },
      sellers: { default: 'SHOWN' },
      subscriptions: { default: 'SHOWN' },
      phone: { default: 'SHOWN' },
    },
  },
  // TRN-TEAM-01: the trainers page (#/hr/trainers). Display only: the page and the move need subscription.edit.
  // TRN-FILE-01: a trainer's file, schedule and report (#/hr/trainers/<id>), and where the schedule shows elsewhere.
  trainers: {
    manage: 'role.manage',
    fields: {
      bio: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      experienceSince: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      certificateIssuer: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      certificateDates: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      sessionNote: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
    },
    buttons: {
      move: { default: 'SHOWN' },
      export: { default: 'SHOWN' },
      plan: { default: 'SHOWN' },
      repeat: { default: 'SHOWN' },
      decide: { default: 'SHOWN' },
      makeUp: { default: 'SHOWN' },
      print: { default: 'SHOWN' },
    },
    columns: {
      load: { default: 'SHOWN' },
      unassigned: { default: 'SHOWN' },
      today: { default: 'SHOWN' },
      schedule: { default: 'SHOWN' },
      sessions: { default: 'SHOWN' },
      missed: { default: 'SHOWN' },
      hours: { default: 'SHOWN' },
      compare: { default: 'SHOWN' },
      profile: { default: 'SHOWN' },
      certificates: { default: 'SHOWN' },
      report: { default: 'SHOWN' },
      workspace: { default: 'SHOWN' },
      memberFile: { default: 'SHOWN' },
    },
  },
  // INV-01: the inventory page (#/store/inventory). The three fields belong to the purchase form, and PurchasesService
  // enforces what is required. The rest is display only: each part keeps its own permission.
  inventory: {
    manage: 'role.manage',
    fields: {
      supplier: { modes: FIELD_MODES, default: 'REQUIRED' },
      supplierInvoiceNo: { modes: FIELD_MODES, default: 'OPTIONAL' },
      note: { modes: FIELD_MODES, default: 'OPTIONAL' },
    },
    buttons: {
      buy: { default: 'SHOWN' },
      pay: { default: 'SHOWN' },
      send: { default: 'SHOWN' },
      count: { default: 'SHOWN' },
      setCost: { default: 'SHOWN' },
      export: { default: 'SHOWN' },
    },
    columns: {
      stock: { default: 'SHOWN' },
      value: { default: 'SHOWN' },
      purchases: { default: 'SHOWN' },
      suppliers: { default: 'SHOWN' },
      transfers: { default: 'SHOWN' },
      profit: { default: 'SHOWN' },
    },
  },
  // HR-PEOPLE-09: the staff affairs page (#/hr/people). The fields are enforced by the hiring, documents and warnings
  // services. The rest is display only: each part keeps its own permission.
  people: {
    manage: 'hr.screens.manage',
    fields: {
      applicantEmail: { modes: FIELD_MODES, default: 'OPTIONAL' },
      applicantSource: { modes: FIELD_MODES, default: 'OPTIONAL' },
      applicantCv: { modes: FIELD_MODES, default: 'OPTIONAL' },
      documentFile: { modes: FIELD_MODES, default: 'OPTIONAL' },
      warningAction: { modes: FIELD_MODES, default: 'OPTIONAL' },
      warningEndsOn: { modes: FIELD_MODES, default: 'OPTIONAL' },
    },
    buttons: {
      addOpening: { default: 'SHOWN' },
      addApplicant: { default: 'SHOWN' },
      hire: { default: 'SHOWN' },
      addDocument: { default: 'SHOWN' },
      issueWarning: { default: 'SHOWN' },
      assignTraining: { default: 'SHOWN' },
      publish: { default: 'SHOWN' },
      export: { default: 'SHOWN' },
    },
    columns: {
      hiring: { default: 'SHOWN' },
      documents: { default: 'SHOWN' },
      warnings: { default: 'SHOWN' },
      training: { default: 'SHOWN' },
      announcements: { default: 'SHOWN' },
    },
  },
  // FIT-PLANS-01: workouts and nutrition (#/fitness). The fields belong to a member's plan and are enforced by
  // FitnessPlansService. The rest is display only: each part keeps its own permission.
  fitness: {
    manage: 'role.manage',
    fields: {
      goal: { modes: FIELD_MODES, default: 'OPTIONAL' },
      note: { modes: FIELD_MODES, default: 'OPTIONAL' },
      endsOn: { modes: FIELD_MODES, default: 'OPTIONAL' },
    },
    buttons: {
      assign: { default: 'SHOWN' },
      addTemplate: { default: 'SHOWN' },
      addToLibrary: { default: 'SHOWN' },
      importLibrary: { default: 'SHOWN' },
      print: { default: 'SHOWN' },
      copy: { default: 'SHOWN' },
    },
    columns: {
      workouts: { default: 'SHOWN' },
      meals: { default: 'SHOWN' },
      plans: { default: 'SHOWN' },
      without: { default: 'SHOWN' },
      templates: { default: 'SHOWN' },
      library: { default: 'SHOWN' },
      // FIT-PLANS-02.
      figures: { default: 'SHOWN' },
      analytics: { default: 'SHOWN' },
      moreFilters: { default: 'SHOWN' },
      weight: { default: 'SHOWN' },
      rest: { default: 'SHOWN' },
      lineNote: { default: 'SHOWN' },
    },
  },
  // CARE-01: complaints and suggestions (#/feedback). FeedbackService enforces the fields on a staff member's form, and
  // memberApp (off until the owner turns it on) opens the member app's own routes. The rest is display only.
  feedback: {
    manage: 'role.manage',
    fields: {
      contactPhone: { modes: FIELD_MODES, default: 'OPTIONAL' },
      aboutStaff: { modes: FIELD_MODES, default: 'OPTIONAL' },
      assignee: { modes: FIELD_MODES, default: 'OPTIONAL' },
      dueOn: { modes: FIELD_MODES, default: 'OPTIONAL' },
    },
    buttons: {
      record: { default: 'SHOWN' },
      recordFromMember: { default: 'SHOWN' },
      rate: { default: 'SHOWN' },
      reopen: { default: 'SHOWN' },
      export: { default: 'SHOWN' },
    },
    columns: {
      figures: { default: 'SHOWN' },
      analytics: { default: 'SHOWN' },
      moreFilters: { default: 'SHOWN' },
      memberFile: { default: 'SHOWN' },
      memberApp: { default: 'HIDDEN' },
    },
  },
  // TASKS-01: team tasks (#/hr/tasks). TasksService enforces the fields when a task is written, and stepsFirst (off until
  // the owner turns it on): a task is then finished only after its steps. The rest is display only.
  tasks: {
    manage: 'role.manage',
    fields: {
      details: { modes: FIELD_MODES, default: 'OPTIONAL' },
      assignee: { modes: FIELD_MODES, default: 'OPTIONAL' },
      dueOn: { modes: FIELD_MODES, default: 'OPTIONAL' },
      repeat: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      steps: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      member: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
    },
    buttons: {
      add: { default: 'SHOWN' },
      addFromMember: { default: 'SHOWN' },
      addFromFeedback: { default: 'SHOWN' },
      reopen: { default: 'SHOWN' },
      export: { default: 'SHOWN' },
    },
    columns: {
      figures: { default: 'SHOWN' },
      team: { default: 'SHOWN' },
      moreFilters: { default: 'SHOWN' },
      memberFile: { default: 'SHOWN' },
      feedbackCase: { default: 'SHOWN' },
      stepsFirst: { default: 'HIDDEN' },
    },
  },
  // SHIFT-SWAP-01: shift swaps and time permits (#/hr/requests). The services enforce the reason and refuse a kind of
  // request whose button is hidden, so hiding one switches it off for a staff app too. The columns are display only.
  shiftRequests: {
    manage: 'role.manage',
    fields: {
      reason: { modes: FIELD_MODES, default: 'REQUIRED' },
    },
    buttons: {
      swap: { default: 'SHOWN' },
      cover: { default: 'SHOWN' },
      permitLate: { default: 'SHOWN' },
      permitEarly: { default: 'SHOWN' },
      permitOut: { default: 'SHOWN' },
      permitForOthers: { default: 'SHOWN' },
    },
    columns: {
      history: { default: 'SHOWN' },
      myAttendance: { default: 'SHOWN' },
      planner: { default: 'SHOWN' },
    },
  },
  // TARGETS-01: monthly sales targets (#/targets). TargetsService enforces the two fields, and branchForSellers (off until the
  // owner turns it on): every seller then sees the branch's target beside their own. The rest is display only.
  targets: {
    manage: 'role.manage',
    fields: {
      counts: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      // SALES-TEAM-01: hiding it keeps the bonuses that are written.
      bonus: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      note: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
    },
    buttons: {
      copy: { default: 'SHOWN' },
      export: { default: 'SHOWN' },
    },
    columns: {
      parts: { default: 'SHOWN' },
      pace: { default: 'SHOWN' },
      history: { default: 'SHOWN' },
      withoutTarget: { default: 'SHOWN' },
      dashboardCard: { default: 'SHOWN' },
      employeeFile: { default: 'SHOWN' },
      branchForSellers: { default: 'HIDDEN' },
    },
  },
  // REVIEWS-01: monthly reviews of the team (#/hr/reviews). ReviewsService enforces the fields (REQUIRED: a review cannot be
  // shared without it) and leaves out the figures of a hidden column. The buttons and the other parts are display only.
  reviews: {
    manage: 'role.manage',
    fields: {
      strengths: { modes: FIELD_MODES, default: 'OPTIONAL' },
      improvements: { modes: FIELD_MODES, default: 'OPTIONAL' },
      scoreNote: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      privateNote: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      reply: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
    },
    buttons: {
      export: { default: 'SHOWN' },
    },
    columns: {
      attendance: { default: 'SHOWN' },
      tasks: { default: 'SHOWN' },
      target: { default: 'SHOWN' },
      sessions: { default: 'SHOWN' },
      warnings: { default: 'SHOWN' },
      history: { default: 'SHOWN' },
      employeeFile: { default: 'SHOWN' },
      myRecords: { default: 'SHOWN' },
    },
  },
  // POINTS-01: points and badges of the staff (#/hr/points). PointsService sends the places of the others to the staff only
  // while rankForStaff is shown; the rest is display only.
  staffPoints: {
    manage: 'role.manage',
    fields: {},
    buttons: {
      give: { default: 'SHOWN' },
      export: { default: 'SHOWN' },
    },
    columns: {
      badges: { default: 'SHOWN' },
      history: { default: 'SHOWN' },
      employeeFile: { default: 'SHOWN' },
      myRecords: { default: 'SHOWN' },
      // Off until the owner wants the staff to see where each of them stands.
      rankForStaff: { default: 'HIDDEN' },
    },
  },
  // WA-010: the WhatsApp inbox (#/marketing/whatsapp/inbox). Display only: a hidden button is never a permission.
  whatsappInbox: {
    manage: 'role.manage',
    fields: {},
    buttons: {
      texts: { default: 'SHOWN' },
      assign: { default: 'SHOWN' },
      close: { default: 'SHOWN' },
      addLead: { default: 'SHOWN' },
    },
    columns: {
      branch: { default: 'SHOWN' },
      number: { default: 'SHOWN' },
      automatic: { default: 'SHOWN' },
      memberFile: { default: 'SHOWN' },
    },
  },
  // ACC-02: accounting (#/finance/accounting). OtherIncomeService enforces the two fields of the income form when they are
  // REQUIRED. The rest is display only: a hidden tab is never a permission.
  accounting: {
    manage: 'role.manage',
    fields: {
      payer: { modes: FIELD_MODES, default: 'OPTIONAL' },
      incomeNote: { modes: FIELD_MODES, default: 'OPTIONAL' },
      lineDescription: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
    },
    buttons: {
      export: { default: 'SHOWN' },
      openingBalances: { default: 'SHOWN' },
    },
    columns: {
      trend: { default: 'SHOWN' },
      cashAccounts: { default: 'SHOWN' },
      entriesTab: { default: 'SHOWN' },
      accountsTab: { default: 'SHOWN' },
      ledgerTab: { default: 'SHOWN' },
      statementsTab: { default: 'SHOWN' },
      incomeTab: { default: 'SHOWN' },
      monthsTab: { default: 'SHOWN' },
    },
  },
  // FIN-PAGES-01: matching the bank (#/finance/bank). Display only.
  bank: {
    manage: 'role.manage',
    fields: {
      description: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      reference: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      note: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
    },
    buttons: {
      autoMatch: { default: 'SHOWN' },
      importLines: { default: 'SHOWN' },
      bankCharge: { default: 'SHOWN' },
      offset: { default: 'SHOWN' },
      export: { default: 'SHOWN' },
    },
    columns: {
      balances: { default: 'SHOWN' },
    },
  },
  // FIN-PAGES-01: assets and depreciation (#/finance/assets). AssetsService enforces the fields when they are REQUIRED; the rest
  // is display only.
  assets: {
    manage: 'role.manage',
    fields: {
      serialNo: { modes: FIELD_MODES, default: 'OPTIONAL' },
      location: { modes: FIELD_MODES, default: 'OPTIONAL' },
      supplier: { modes: FIELD_MODES, default: 'OPTIONAL' },
      note: { modes: FIELD_MODES, default: 'OPTIONAL' },
    },
    buttons: {
      maintenance: { default: 'SHOWN' },
      export: { default: 'SHOWN' },
    },
    columns: {
      totals: { default: 'SHOWN' },
      location: { default: 'SHOWN' },
      cost: { default: 'SHOWN' },
      bookValue: { default: 'SHOWN' },
      monthly: { default: 'SHOWN' },
      depreciationTab: { default: 'SHOWN' },
    },
  },
  // FIN-PAGES-01: budgets (#/finance/budgets). Display only; expenseForm is what is left of the budget in the expense form.
  budgets: {
    manage: 'role.manage',
    fields: {},
    buttons: {
      copy: { default: 'SHOWN' },
      export: { default: 'SHOWN' },
    },
    columns: {
      waiting: { default: 'SHOWN' },
      previous: { default: 'SHOWN' },
      year: { default: 'SHOWN' },
      expenseForm: { default: 'SHOWN' },
    },
  },
  // SMALL-01: coupons and offers (#/plans/offers). Display only: couponInSale hides the code field of the two sale forms.
  offers: {
    manage: 'role.manage',
    fields: {
      note: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
    },
    buttons: {
      export: { default: 'SHOWN' },
      couponInSale: { default: 'SHOWN' },
    },
    columns: {
      uses: { default: 'SHOWN' },
      given: { default: 'SHOWN' },
    },
  },
  // SMALL-01: the library of how-to articles and videos (#/guides). Display only.
  guides: {
    manage: 'role.manage',
    fields: {
      section: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      videoUrl: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
    },
    buttons: {},
    columns: {
      updatedAt: { default: 'SHOWN' },
    },
  },
  // TRN-TARGETS-01: the trainers' targets. Hiding a field keeps what was written in it.
  trainerTargets: {
    manage: 'role.manage',
    fields: {
      renewal: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      bonus: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      note: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
    },
    buttons: {
      copy: { default: 'SHOWN' },
      export: { default: 'SHOWN' },
    },
    columns: {
      pace: { default: 'SHOWN' },
      ranking: { default: 'SHOWN' },
      history: { default: 'SHOWN' },
      withoutTarget: { default: 'SHOWN' },
      workspace: { default: 'SHOWN' },
      trainerFile: { default: 'SHOWN' },
      // Off until the owner wants trainers to see where each of them stands.
      rankingForTrainers: { default: 'HIDDEN' },
    },
  },
  // SALES-TEAM-01: the sales team (#/sales-team). Display only, but for rankingForSellers, which the server keeps.
  salesTeam: {
    manage: 'role.manage',
    fields: {},
    buttons: {
      handover: { default: 'SHOWN' },
      export: { default: 'SHOWN' },
    },
    columns: {
      ranking: { default: 'SHOWN' },
      sales: { default: 'SHOWN' },
      contacts: { default: 'SHOWN' },
      onTime: { default: 'SHOWN' },
      leads: { default: 'SHOWN' },
      tasks: { default: 'SHOWN' },
      review: { default: 'SHOWN' },
      attendance: { default: 'SHOWN' },
      history: { default: 'SHOWN' },
      // Off until the owner wants sellers to see where each of them stands.
      rankingForSellers: { default: 'HIDDEN' },
    },
  },
  // FOLLOW-UP-01: calls and follow-up (#/calls), with the form that records a contact on the leads, in the member's file and
  // in the follow-up list. Requiring the result or the note is checked by the server too (contact-fields.ts); the rest is
  // display only. Hiding a result takes it off the form and keeps what was recorded with it.
  followUp: {
    manage: 'role.manage',
    fields: {
      channel: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
      result: { modes: FIELD_MODES, default: 'OPTIONAL' },
      note: { modes: FIELD_MODES, default: 'OPTIONAL' },
      nextDate: { modes: ['HIDDEN', 'OPTIONAL'], default: 'OPTIONAL' },
    },
    buttons: {
      call: { default: 'SHOWN' },
      whatsapp: { default: 'SHOWN' },
      readyText: { default: 'SHOWN' },
      recordContact: { default: 'SHOWN' },
      startSteps: { default: 'SHOWN' },
    },
    columns: {
      log: { default: 'SHOWN' },
      templates: { default: 'SHOWN' },
      steps: { default: 'SHOWN' },
      onTime: { default: 'SHOWN' },
      funnel: { default: 'SHOWN' },
      answered: { default: 'SHOWN' },
      interested: { default: 'SHOWN' },
      callLater: { default: 'SHOWN' },
      visitBooked: { default: 'SHOWN' },
      notInterested: { default: 'SHOWN' },
      messageSent: { default: 'SHOWN' },
      noAnswer: { default: 'SHOWN' },
      wrongNumber: { default: 'SHOWN' },
    },
  },
  // COMM-01: commissions on collected money (#/commissions). Display only: what is earned follows the rates.
  commissions: {
    manage: 'role.manage',
    fields: {},
    buttons: {
      rates: { default: 'SHOWN' },
      export: { default: 'SHOWN' },
    },
    columns: {
      kinds: { default: 'SHOWN' },
      states: { default: 'SHOWN' },
      waiting: { default: 'SHOWN' },
      details: { default: 'SHOWN' },
      myRates: { default: 'SHOWN' },
    },
  },
  // ADV-01: salary advances (#/advances). Display only: what may be taken follows the branch's advance settings.
  advances: {
    manage: 'role.manage',
    fields: {},
    buttons: {
      record: { default: 'SHOWN' },
      ask: { default: 'SHOWN' },
    },
    columns: {
      mine: { default: 'SHOWN' },
      figures: { default: 'SHOWN' },
      requested: { default: 'SHOWN' },
      payslip: { default: 'SHOWN' },
    },
  },
  // PAY-EXTRAS-01: allowances and overtime (#/hr/pay-extras). Display only: what is counted and paid follows the branch's
  // settings.
  payExtras: {
    manage: 'role.manage',
    fields: {},
    buttons: {
      record: { default: 'SHOWN' },
    },
    columns: {
      mine: { default: 'SHOWN' },
      figures: { default: 'SHOWN' },
      clock: { default: 'SHOWN' },
      dayNight: { default: 'SHOWN' },
      decided: { default: 'SHOWN' },
      payslip: { default: 'SHOWN' },
    },
  },
} as const satisfies Record<string, ScreenSpec>;

export type ScreenKey = keyof typeof SCREENS;
export const SCREEN_KEYS = Object.keys(SCREENS) as ScreenKey[];

export interface ScreenLayout {
  screen: ScreenKey;
  fields: Record<string, FieldMode>;
  buttons: Record<string, ShowMode>;
  columns: Record<string, ShowMode>;
}

export function isScreenKey(value: string): value is ScreenKey {
  return Object.prototype.hasOwnProperty.call(SCREENS, value);
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

// Reads a stored layout. Unknown keys and values a field does not allow fall back to the default, so an old or
// hand-edited row can never break a screen.
export function readScreenLayout(screen: ScreenKey, stored: Prisma.JsonValue | Record<string, unknown> | null | undefined): ScreenLayout {
  const spec: ScreenSpec = SCREENS[screen];
  const raw = record(stored);
  const fieldsIn = record(raw.fields);
  const buttonsIn = record(raw.buttons);
  const columnsIn = record(raw.columns);
  const fields: Record<string, FieldMode> = {};
  for (const [key, field] of Object.entries(spec.fields)) {
    const value = fieldsIn[key];
    fields[key] = typeof value === 'string' && (field.modes as readonly string[]).includes(value) ? (value as FieldMode) : field.default;
  }
  const show = (specs: Record<string, ShowSpec>, input: Record<string, unknown>) => {
    const out: Record<string, ShowMode> = {};
    for (const [key, item] of Object.entries(specs)) {
      const value = input[key];
      out[key] = value === 'SHOWN' || value === 'HIDDEN' ? value : item.default;
    }
    return out;
  };
  return { screen, fields, buttons: show(spec.buttons, buttonsIn), columns: show(spec.columns, columnsIn) };
}

export interface LayoutChange { fields?: Record<string, unknown>; buttons?: Record<string, unknown>; columns?: Record<string, unknown> }

// Applies a change to the current layout. Refuses an unknown key or a mode the item does not allow, naming it,
// so the Settings page cannot save something the screen would ignore.
export function applyScreenLayout(current: ScreenLayout, change: LayoutChange): ScreenLayout {
  const spec: ScreenSpec = SCREENS[current.screen];
  const problems: string[] = [];
  const fields = { ...current.fields };
  for (const [key, value] of Object.entries(change.fields ?? {})) {
    const field = spec.fields[key];
    if (!field) problems.push(`fields.${key} is not on this screen`);
    else if (typeof value !== 'string' || !(field.modes as readonly string[]).includes(value)) problems.push(`fields.${key} must be one of ${field.modes.join(', ')}`);
    else fields[key] = value as FieldMode;
  }
  const show = (group: 'buttons' | 'columns') => {
    const out = { ...current[group] };
    for (const [key, value] of Object.entries(change[group] ?? {})) {
      if (!spec[group][key]) problems.push(`${group}.${key} is not on this screen`);
      else if (typeof value !== 'string' || !(SHOW_MODES as readonly string[]).includes(value)) problems.push(`${group}.${key} must be SHOWN or HIDDEN`);
      else out[key] = value as ShowMode;
    }
    return out;
  };
  const buttons = show('buttons');
  const columns = show('columns');
  if (problems.length > 0) throw new BadRequestException(problems);
  return { screen: current.screen, fields, buttons, columns };
}

type Db = Pick<Prisma.TransactionClient, 'screenLayout'>;

// For a screen's own service, inside its transaction, to enforce what the club made required.
export async function loadScreenLayout(db: Db, screen: ScreenKey): Promise<ScreenLayout> {
  const row = await db.screenLayout.findUnique({ where: { screenKey: screen }, select: { layout: true } });
  return readScreenLayout(screen, row?.layout);
}
