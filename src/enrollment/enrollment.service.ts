import {
  BadRequestException, ForbiddenException, Inject, Injectable, Logger, NotFoundException,
  type OnApplicationBootstrap, type OnModuleDestroy,
} from '@nestjs/common';
import { Prisma, type SubscriptionSettings } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../events/outbox.service';
import { findInvitedLeadByCode, linkInvitedLeadByCode } from '../members/referrals';
import { assertBranch, assertOrganizationLevel, hasPermission, type StaffContext } from '../auth/staff-scope';
import { addDays, isDateString, todayIn } from '../common/dates';
import { fmt, toMoney } from '../common/money';
import { FinanceService } from '../finance/finance.service';
import { LedgerService } from '../finance/ledger.service';
import { MembersService } from '../members/members.service';
import { takeCoupon } from '../offers/coupon.store';
import { discountFloor, fmtPercent, quotePrice, staffAtBranch } from '../subscriptions/sale-rules';
import { listPriceAt, SubscriptionsService } from '../subscriptions/subscriptions.service';
import { evenSchedule, readInstalmentSettings } from '../subscriptions/instalment-rules';
import { PrismaService } from '../prisma/prisma.service';
import { APP_ENV } from '../config/env.module';
import type { AppEnv } from '../config/env';
import { EMAIL_PATTERN, hasThreeWords, readLayout, writeLayout, type AddMemberLayout } from './add-member-layout';
import { checkEligibility, enforceEligibility, type EligibilityIssue, type EligibilityMember } from './eligibility';
import { healthCompletion } from '../member-care/health-profile';
import { MemberCareService } from '../member-care/member-care.service';
import type {
  CreateEnrollmentDto,
  EnrollmentQuoteDto,
  SaveEnrollmentDraftDto,
  SetPlanChangeDaysDto,
  UpdateEnrollmentDraftDto,
  UpdateSubscriptionSettingsDto,
} from './enrollment.dto';
import type {
  EnrollmentDraftDetail,
  EnrollmentDraftSummary,
  EnrollmentOptionsResponse,
  EnrollmentQuoteResponse,
  EnrollmentResponse,
  PlanChangeDaysResponse,
  SubscriptionSettingsResponse,
} from './enrollment.response';

const PLAN_INCLUDE = { allowedBranches: true, branchPrices: true, type: true } as const;
const DRAFT_DAYS = 30;
const DRAFT_MAX_BYTES = 60_000;
// The add-member save writes the member, the sale, its invoice and up to five payments in one transaction.
const ENROLL_TX = { timeout: 20_000, maxWait: 10_000 } as const;
// The registration sources the migration starts with; also used if the settings row has to be recreated.
const DEFAULT_SOURCES = ['زيارة مباشرة', 'ترشيح من صديق', 'إنستغرام', 'فيسبوك', 'واتساب', 'تيك توك', 'جوجل', 'أخرى'];
// SUB-FREEZE-01: the ready-made freeze reasons the migration starts with.
const DEFAULT_FREEZE_REASONS = ['سفر', 'مرض', 'إصابة', 'عمل', 'دراسة', 'أخرى'];
// SUB-TRANSFER-01: the ready-made transfer reasons the migration starts with.
const DEFAULT_TRANSFER_REASONS = ['سفر', 'انتقال السكن', 'هدية', 'ظروف صحية', 'ظروف العمل', 'أخرى'];
// SUB-CHANGE-01: the ready-made package-change reasons the migration starts with.
const DEFAULT_CHANGE_REASONS = ['رغبة العضو', 'تغيير الهدف التدريبي', 'عرض خاص', 'ظروف مادية', 'أخرى'];
// SUB-CANCEL-01: the ready-made cancellation reasons the migration starts with.
const DEFAULT_CANCEL_REASONS = ['انتقال أو سفر', 'ظروف صحية', 'ظروف مادية', 'عدم الرضا عن الخدمة', 'خطأ في التسجيل', 'أخرى'];

function settingsView(s: SubscriptionSettings): SubscriptionSettingsResponse {
  return {
    subscriptionOptional: s.subscriptionOptional,
    requireIdentity: s.requireIdentity,
    requireGuardianForMinors: s.requireGuardianForMinors,
    ptRequiresGymMembership: s.ptRequiresGymMembership,
    ptMinAge: s.ptMinAge,
    ptPlanTypeIds: s.ptPlanTypeIds,
    sources: s.sources,
    healthProfileMode: s.healthProfileMode as SubscriptionSettingsResponse['healthProfileMode'],
    defaultFollowUpDays: s.defaultFollowUpDays,
    helpVideoUrl: s.helpVideoUrl,
    trainerCapacity: s.trainerCapacity,
    freezeBackdateMaxDays: s.freezeBackdateMaxDays,
    expiringWindowDays: s.expiringWindowDays,
    requirePhoto: s.requirePhoto,
    requireGender: s.requireGender,
    requireBirthDate: s.requireBirthDate,
    requireEmergencyContact: s.requireEmergencyContact,
    inviteFriendEnabled: s.inviteFriendEnabled,
    inviteValidDays: s.inviteValidDays,
    referralRewardDays: s.referralRewardDays,
    invitePassEnabled: s.invitePassEnabled,
    inviteValidUnit: s.inviteValidUnit as SubscriptionSettingsResponse['inviteValidUnit'],
    inviteAnyBranch: s.inviteAnyBranch,
    guestInviteLimitEnabled: s.guestInviteLimitEnabled,
    guestInviteMax: s.guestInviteMax,
    guestInviteReset: s.guestInviteReset as SubscriptionSettingsResponse['guestInviteReset'],
    staffInviteLimitEnabled: s.staffInviteLimitEnabled,
    staffInviteMax: s.staffInviteMax,
    staffInvitePeriod: s.staffInvitePeriod as SubscriptionSettingsResponse['staffInvitePeriod'],
    staffReinviteBlock: s.staffReinviteBlock,
    inviteNationalIdPolicy: s.inviteNationalIdPolicy as SubscriptionSettingsResponse['inviteNationalIdPolicy'],
    inviteOverrideRequestsEnabled: s.inviteOverrideRequestsEnabled,
    pointsEnabled: s.pointsEnabled,
    pointsPerVisit: s.pointsPerVisit,
    pointsPerFreeDay: s.pointsPerFreeDay,
    pointsExpiryDays: s.pointsExpiryDays,
    pointsRenewalEnabled: s.pointsRenewalEnabled,
    pointsRenewalDays: s.pointsRenewalDays,
    pointsReminderEnabled: s.pointsReminderEnabled,
    pointsInviteEnabled: s.pointsInviteEnabled,
    pointsPerInvite: s.pointsPerInvite,
    memberPhotoSelfService: s.memberPhotoSelfService,
    addMemberLayout: readLayout(s.addMemberLayout, s),
    freezeDefaultMaxDays: s.freezeDefaultMaxDays,
    freezeMinDaysEnabled: s.freezeMinDaysEnabled,
    freezeMinDays: s.freezeMinDays,
    freezeMaxCount: s.freezeMaxCount,
    freezeBlockLastDays: s.freezeBlockLastDays,
    freezeReasonMode: s.freezeReasonMode as SubscriptionSettingsResponse['freezeReasonMode'],
    freezeReasons: s.freezeReasons,
    freezeBackdateReasonRequired: s.freezeBackdateReasonRequired,
    freezeExhaustedAlert: s.freezeExhaustedAlert,
    transferEnabled: s.transferEnabled,
    transferOtherBranch: s.transferOtherBranch,
    transferMinRemainingDays: s.transferMinRemainingDays,
    transferBlockDebt: s.transferBlockDebt,
    transferNoRetransfer: s.transferNoRetransfer,
    transferQueueAfterActive: s.transferQueueAfterActive,
    transferReasonMode: s.transferReasonMode as SubscriptionSettingsResponse['transferReasonMode'],
    transferReasons: s.transferReasons,
    transferMoveTrainerSessions: s.transferMoveTrainerSessions,
    transferMoveGuestPasses: s.transferMoveGuestPasses,
    transferMoveFreeze: s.transferMoveFreeze,
    transferMoveServices: s.transferMoveServices,
    transferKeepTrainer: s.transferKeepTrainer,
    transferFeeType: s.transferFeeType as SubscriptionSettingsResponse['transferFeeType'],
    transferFeeValue: fmt(s.transferFeeValue),
    transferFeeLocked: s.transferFeeLocked,
    transferFeePayer: s.transferFeePayer as SubscriptionSettingsResponse['transferFeePayer'],
    transferFeeCredit: s.transferFeeCredit as SubscriptionSettingsResponse['transferFeeCredit'],
    transferFeeInSalesTotal: s.transferFeeInSalesTotal,
    transferFeeBySeller: s.transferFeeBySeller,
    transferApprovalRequired: s.transferApprovalRequired,
    transferApprovalFirstStep: s.transferApprovalFirstStep,
    changeUpgradeEnabled: s.changeUpgradeEnabled,
    changeDowngradeEnabled: s.changeDowngradeEnabled,
    changeCreditMode: s.changeCreditMode as SubscriptionSettingsResponse['changeCreditMode'],
    changeTransferredCredit: s.changeTransferredCredit as SubscriptionSettingsResponse['changeTransferredCredit'],
    changeStartMode: s.changeStartMode as SubscriptionSettingsResponse['changeStartMode'],
    changeFee: fmt(s.changeFee),
    changeDowngradeExcess: s.changeDowngradeExcess as SubscriptionSettingsResponse['changeDowngradeExcess'],
    changeMaxCount: s.changeMaxCount,
    changeLockEdit: s.changeLockEdit,
    changeWindowEnabled: s.changeWindowEnabled,
    changeUpgradeDays: s.changeUpgradeDays,
    changeDowngradeDays: s.changeDowngradeDays,
    changeStageTypeIds: s.changeStageTypeIds,
    changeReasonMode: s.changeReasonMode as SubscriptionSettingsResponse['changeReasonMode'],
    changeReasons: s.changeReasons,
    changeCommission: s.changeCommission as SubscriptionSettingsResponse['changeCommission'],
    changeHistoryEnabled: s.changeHistoryEnabled,
    changeHistoryThreshold: s.changeHistoryThreshold,
    cancelCreditMode: s.cancelCreditMode as SubscriptionSettingsResponse['cancelCreditMode'],
    cancelFeeType: s.cancelFeeType as SubscriptionSettingsResponse['cancelFeeType'],
    cancelFeeValue: fmt(s.cancelFeeValue),
    cancelWindowEnabled: s.cancelWindowEnabled,
    cancelWindowDays: s.cancelWindowDays,
    cancelBlockAfterVisit: s.cancelBlockAfterVisit,
    cancelRefundNow: s.cancelRefundNow,
    cancelReasonMode: s.cancelReasonMode as SubscriptionSettingsResponse['cancelReasonMode'],
    cancelReasons: s.cancelReasons,
    cancelApprovalRequired: s.cancelApprovalRequired,
    cancelApprovalFirstStep: s.cancelApprovalFirstStep,
    startFutureMaxDays: s.startFutureMaxDays,
    startPastMaxDays: s.startPastMaxDays,
    firstVisitStart: s.firstVisitStart,
    firstVisitWaitDays: s.firstVisitWaitDays,
    firstVisitLapse: s.firstVisitLapse === 'START_LAST_DAY' ? 'START_LAST_DAY' : 'KEEP_ORIGINAL',
    noShowFollowUp: s.noShowFollowUp,
    noShowDays: s.noShowDays,
    planTypesFirst: s.planTypesFirst,
    overlapByType: s.overlapByType,
    visitDaysEnabled: s.visitDaysEnabled,
    assignPlanTemplates: s.assignPlanTemplates,
    memberAppFitnessPlans: s.memberAppFitnessPlans,
    discountReasonMode: s.discountReasonMode as SubscriptionSettingsResponse['discountReasonMode'],
    discountReasons: s.discountReasons,
    refundReasons: s.refundReasons,
    creditNoteReasons: s.creditNoteReasons,
    saleCancelReasons: s.saleCancelReasons,
    sellerChangeReasons: s.sellerChangeReasons,
    rescheduleReasonMode: s.rescheduleReasonMode as SubscriptionSettingsResponse['rescheduleReasonMode'],
    rescheduleReasons: s.rescheduleReasons,
    renewAutoTag: s.renewAutoTag,
    renewDashboardCard: s.renewDashboardCard,
    returningDays: s.returningDays,
    instalmentsEnabled: s.instalmentsEnabled,
    instalmentMaxCount: s.instalmentMaxCount,
    instalmentIntervalDays: s.instalmentIntervalDays,
    instalmentMinFirstType: s.instalmentMinFirstType as SubscriptionSettingsResponse['instalmentMinFirstType'],
    instalmentMinFirstValue: fmt(s.instalmentMinFirstValue),
    instalmentEarlyPay: s.instalmentEarlyPay,
    instalmentBell: s.instalmentBell,
    instalmentRemindDays: s.instalmentRemindDays,
    instalmentOverdueBanner: s.instalmentOverdueBanner,
    instalmentGraceDays: s.instalmentGraceDays,
    instalmentFollowUp: s.instalmentFollowUp,
    instalmentFollowUpDays: s.instalmentFollowUpDays,
    instalmentBookingBlock: s.instalmentBookingBlock,
    instalmentBookingBlockDays: s.instalmentBookingBlockDays,
    instalmentEntryStop: s.instalmentEntryStop,
    instalmentEntryStopDays: s.instalmentEntryStopDays,
    updatedAt: s.updatedAt.toISOString(),
  };
}

// The price rules throw RangeError for an impossible discount; the caller gets a 400 with the same words.
function quoteOrThrow(listPrice: Prisma.Decimal, discount: { percent?: string; amount?: string }) {
  try {
    return quotePrice(listPrice, discount);
  } catch (error) {
    if (error instanceof RangeError) throw new BadRequestException(error.message);
    throw error;
  }
}

// MEM-ADD-005: the owner's add-member layout. Fields made required come back as rules that the usual override
// (member.identity.override with a reason) can pass, like the other required details. A hidden money button
// (discount, installment, split payment) refuses the save outright, so it cannot be used around the screen.
function layoutIssues(layout: AddMemberLayout, dto: CreateEnrollmentDto): EligibilityIssue[] {
  const m = dto.member;
  const sub = dto.subscription;
  const issues: EligibilityIssue[] = [];
  const need = (field: keyof AddMemberLayout['fields'], filled: boolean, code: EligibilityIssue['code'], message: string) => {
    if (layout.fields[field] === 'REQUIRED' && !filled) issues.push({ code, overridable: true, message });
  };
  need('email', Boolean(m.email?.trim()), 'EMAIL_REQUIRED', 'Enter the email');
  need('notes', Boolean(m.notes?.trim()), 'NOTES_REQUIRED', 'Write the notes');
  if (sub) {
    need('seller', Boolean(sub.sellerId), 'SELLER_REQUIRED', 'Choose the seller');
    need('trainer', Boolean(sub.trainerId), 'TRAINER_REQUIRED', 'Choose the trainer');
    need('source', Boolean(sub.source?.trim()), 'SOURCE_REQUIRED', 'Choose the source');
  }
  if (layout.rules.threeWordName && !hasThreeWords(m.fullName)) {
    issues.push({ code: 'THREE_WORD_NAME', overridable: true, message: 'Write the full name in three words' });
  }
  if (sub) {
    const discounted = Boolean((sub.discountPercent && Number(sub.discountPercent) > 0) || (sub.discountAmount && Number(sub.discountAmount) > 0));
    if (discounted && layout.buttons.discount === 'HIDDEN') throw new BadRequestException('Discounts are turned off on the add-member screen');
    // Staff who may not take payments save with nothing paid; that is not an installment plan.
    if (sub.paymentMode === 'PARTIAL' && sub.payments.length > 0 && layout.buttons.installment === 'HIDDEN') throw new BadRequestException('Installments are turned off on the add-member screen');
    if (sub.payments.length > 1 && layout.buttons.splitPayment === 'HIDDEN') throw new BadRequestException('Split payments are turned off on the add-member screen');
  }
  if (m.email && !EMAIL_PATTERN.test(m.email.trim())) throw new BadRequestException('email is not a valid address');
  return issues;
}

// MEM-ADD-001: the two-step add-member flow. It reuses the existing writers: MembersService.create for the
// member (member.created), SubscriptionsService.sell for the sale, its invoice and ledger entry
// (membership.subscription.sold) and FinanceService.collect for each payment (finance.payment.collected),
// all in one transaction, so WhatsApp, the member code and reports see the same events as before.
// Expired drafts are deleted on this schedule, so their personal data does not stay after 30 days.
const DRAFT_SWEEP_MS = 60 * 60 * 1000;

@Injectable()
export class EnrollmentService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EnrollmentService.name);
  private sweepTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly members: MembersService,
    private readonly subscriptions: SubscriptionsService,
    private readonly finance: FinanceService,
    private readonly ledger: LedgerService,
    private readonly care: MemberCareService,
    private readonly outbox: OutboxService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.env.databaseConfigured) return;
    const sweep = () => this.purgeExpiredDrafts().catch((error: Error) => this.logger.warn(`draft sweep failed: ${error.message}`));
    void sweep();
    this.sweepTimer = setInterval(sweep, DRAFT_SWEEP_MS);
    this.sweepTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    this.sweepTimer = null;
  }

  // Returns how many expired drafts were deleted.
  async purgeExpiredDrafts(now: Date = new Date()): Promise<number> {
    const { count } = await this.prisma.memberEnrollmentDraft.deleteMany({ where: { expiresAt: { lte: now } } });
    return count;
  }

  // ---------- settings ----------

  private async loadSettings(db: Prisma.TransactionClient | PrismaService = this.prisma): Promise<SubscriptionSettings> {
    const row = await db.subscriptionSettings.findUnique({ where: { id: 1 } });
    if (row) return row;
    // The migration inserts the row; recreate it with the same defaults if it was ever removed.
    return db.subscriptionSettings.upsert({ where: { id: 1 }, create: { id: 1, sources: DEFAULT_SOURCES, freezeReasons: DEFAULT_FREEZE_REASONS, transferReasons: DEFAULT_TRANSFER_REASONS, changeReasons: DEFAULT_CHANGE_REASONS, cancelReasons: DEFAULT_CANCEL_REASONS }, update: {} });
  }

  async getSettings(staff: StaffContext): Promise<SubscriptionSettingsResponse> {
    assertOrganizationLevel(staff, 'subscription.settings.manage');
    return settingsView(await this.loadSettings());
  }

  async updateSettings(staff: StaffContext, dto: UpdateSubscriptionSettingsDto): Promise<SubscriptionSettingsResponse> {
    assertOrganizationLevel(staff, 'subscription.settings.manage');
    const sources = dto.sources === undefined ? undefined : [...new Set(dto.sources.map((s) => s.trim()).filter(Boolean))];
    const ptPlanTypeIds = dto.ptPlanTypeIds === undefined ? undefined : [...new Set(dto.ptPlanTypeIds)];
    const freezeReasons = dto.freezeReasons === undefined ? undefined : [...new Set(dto.freezeReasons.map((s) => s.trim()).filter(Boolean))];
    const transferReasons = dto.transferReasons === undefined ? undefined : [...new Set(dto.transferReasons.map((s) => s.trim()).filter(Boolean))];
    const changeReasons = dto.changeReasons === undefined ? undefined : [...new Set(dto.changeReasons.map((s) => s.trim()).filter(Boolean))];
    const changeStageTypeIds = dto.changeStageTypeIds === undefined ? undefined : [...new Set(dto.changeStageTypeIds)];
    const cancelReasons = dto.cancelReasons === undefined ? undefined : [...new Set(dto.cancelReasons.map((s) => s.trim()).filter(Boolean))];
    // SUB-REASONS-01: the same clean-up for each list of the reasons section.
    const list = (value: string[] | undefined) => (value === undefined ? undefined : [...new Set(value.map((s) => s.trim()).filter(Boolean))]);
    // MEM-ADD-005: a saved layout also sets the five "required" switches it covers.
    let layout: ReturnType<typeof writeLayout> | undefined;
    if (dto.addMemberLayout !== undefined) {
      try {
        layout = writeLayout(dto.addMemberLayout);
      } catch (error) {
        if (error instanceof RangeError) throw new BadRequestException(error.message);
        throw error;
      }
    }
    return this.prisma.$transaction(async (tx) => {
      if (ptPlanTypeIds && ptPlanTypeIds.length > 0) {
        const found = await tx.planType.count({ where: { id: { in: ptPlanTypeIds } } });
        if (found !== ptPlanTypeIds.length) throw new BadRequestException('Unknown package type');
      }
      if (changeStageTypeIds && changeStageTypeIds.length > 0) {
        const found = await tx.planType.count({ where: { id: { in: changeStageTypeIds } } });
        if (found !== changeStageTypeIds.length) throw new BadRequestException('Unknown package type');
      }
      const before = await this.loadSettings(tx);
      // SUB-TRANSFER-01: a percent fee is at most 100, checked against the type it will have after this save.
      const feeType = dto.transferFeeType ?? before.transferFeeType;
      const feeValue = dto.transferFeeValue === undefined ? before.transferFeeValue : new Prisma.Decimal(dto.transferFeeValue);
      if (feeType === 'PERCENT' && feeValue.greaterThan(100)) throw new BadRequestException('A percent transfer fee is at most 100');
      // SUB-CANCEL-01: the same for the cancellation fee.
      const cancelFeeType = dto.cancelFeeType ?? before.cancelFeeType;
      const cancelFeeValue = dto.cancelFeeValue === undefined ? before.cancelFeeValue : new Prisma.Decimal(dto.cancelFeeValue);
      if (cancelFeeType === 'PERCENT' && cancelFeeValue.greaterThan(100)) throw new BadRequestException('A percent cancellation fee is at most 100');
      const instalmentMinFirstType = dto.instalmentMinFirstType ?? before.instalmentMinFirstType;
      const instalmentMinFirstValue = dto.instalmentMinFirstValue === undefined ? before.instalmentMinFirstValue : new Prisma.Decimal(dto.instalmentMinFirstValue);
      if (instalmentMinFirstType === 'PERCENT' && instalmentMinFirstValue.greaterThan(100)) throw new BadRequestException('A percent minimum first payment is at most 100');
      // SUB-INVITES-01: a pass lasts up to 90 days, or up to 720 hours.
      const validUnit = dto.inviteValidUnit ?? before.inviteValidUnit;
      const validAmount = dto.inviteValidDays ?? before.inviteValidDays;
      if (validUnit !== 'HOURS' && validAmount > 90) throw new BadRequestException('An invitation pass lasts at most 90 days');
      const after = await tx.subscriptionSettings.update({
        where: { id: 1 },
        data: {
          subscriptionOptional: dto.subscriptionOptional,
          requireIdentity: dto.requireIdentity,
          requireGuardianForMinors: dto.requireGuardianForMinors,
          ptRequiresGymMembership: dto.ptRequiresGymMembership,
          ptMinAge: dto.ptMinAge,
          ptPlanTypeIds,
          sources,
          healthProfileMode: dto.healthProfileMode,
          defaultFollowUpDays: dto.defaultFollowUpDays,
          // An empty string clears the video link.
          helpVideoUrl: dto.helpVideoUrl === undefined ? undefined : dto.helpVideoUrl?.trim() || null,
          trainerCapacity: dto.trainerCapacity,
          freezeBackdateMaxDays: dto.freezeBackdateMaxDays,
          expiringWindowDays: dto.expiringWindowDays,
          requirePhoto: dto.requirePhoto,
          requireGender: dto.requireGender,
          requireBirthDate: dto.requireBirthDate,
          requireEmergencyContact: dto.requireEmergencyContact,
          inviteFriendEnabled: dto.inviteFriendEnabled,
          inviteValidDays: dto.inviteValidDays,
          referralRewardDays: dto.referralRewardDays,
          invitePassEnabled: dto.invitePassEnabled,
          inviteValidUnit: dto.inviteValidUnit,
          inviteAnyBranch: dto.inviteAnyBranch,
          guestInviteLimitEnabled: dto.guestInviteLimitEnabled,
          guestInviteMax: dto.guestInviteMax,
          guestInviteReset: dto.guestInviteReset,
          staffInviteLimitEnabled: dto.staffInviteLimitEnabled,
          staffInviteMax: dto.staffInviteMax,
          staffInvitePeriod: dto.staffInvitePeriod,
          staffReinviteBlock: dto.staffReinviteBlock,
          inviteNationalIdPolicy: dto.inviteNationalIdPolicy,
          inviteOverrideRequestsEnabled: dto.inviteOverrideRequestsEnabled,
          pointsEnabled: dto.pointsEnabled,
          pointsPerVisit: dto.pointsPerVisit,
          pointsPerFreeDay: dto.pointsPerFreeDay,
          pointsExpiryDays: dto.pointsExpiryDays,
          pointsRenewalEnabled: dto.pointsRenewalEnabled,
          pointsRenewalDays: dto.pointsRenewalDays,
          pointsReminderEnabled: dto.pointsReminderEnabled,
          pointsInviteEnabled: dto.pointsInviteEnabled,
          pointsPerInvite: dto.pointsPerInvite,
          memberPhotoSelfService: dto.memberPhotoSelfService,
          ...(layout ? { addMemberLayout: layout.json, ...layout.required } : {}),
          freezeDefaultMaxDays: dto.freezeDefaultMaxDays,
          freezeMinDaysEnabled: dto.freezeMinDaysEnabled,
          freezeMinDays: dto.freezeMinDays,
          freezeMaxCount: dto.freezeMaxCount,
          freezeBlockLastDays: dto.freezeBlockLastDays,
          freezeReasonMode: dto.freezeReasonMode,
          freezeReasons,
          freezeBackdateReasonRequired: dto.freezeBackdateReasonRequired,
          freezeExhaustedAlert: dto.freezeExhaustedAlert,
          transferEnabled: dto.transferEnabled,
          transferOtherBranch: dto.transferOtherBranch,
          transferMinRemainingDays: dto.transferMinRemainingDays,
          transferBlockDebt: dto.transferBlockDebt,
          transferNoRetransfer: dto.transferNoRetransfer,
          transferQueueAfterActive: dto.transferQueueAfterActive,
          transferReasonMode: dto.transferReasonMode,
          transferReasons,
          transferMoveTrainerSessions: dto.transferMoveTrainerSessions,
          transferMoveGuestPasses: dto.transferMoveGuestPasses,
          transferMoveFreeze: dto.transferMoveFreeze,
          transferMoveServices: dto.transferMoveServices,
          transferKeepTrainer: dto.transferKeepTrainer,
          transferFeeType: dto.transferFeeType,
          transferFeeValue: dto.transferFeeValue === undefined ? undefined : feeValue,
          transferFeeLocked: dto.transferFeeLocked,
          transferFeePayer: dto.transferFeePayer,
          transferFeeCredit: dto.transferFeeCredit,
          transferFeeInSalesTotal: dto.transferFeeInSalesTotal,
          transferFeeBySeller: dto.transferFeeBySeller,
          transferApprovalRequired: dto.transferApprovalRequired,
          transferApprovalFirstStep: dto.transferApprovalFirstStep,
          changeUpgradeEnabled: dto.changeUpgradeEnabled,
          changeDowngradeEnabled: dto.changeDowngradeEnabled,
          changeCreditMode: dto.changeCreditMode,
          changeTransferredCredit: dto.changeTransferredCredit,
          changeStartMode: dto.changeStartMode,
          changeFee: dto.changeFee === undefined ? undefined : new Prisma.Decimal(dto.changeFee),
          changeDowngradeExcess: dto.changeDowngradeExcess,
          changeMaxCount: dto.changeMaxCount,
          changeLockEdit: dto.changeLockEdit,
          changeWindowEnabled: dto.changeWindowEnabled,
          changeUpgradeDays: dto.changeUpgradeDays,
          changeDowngradeDays: dto.changeDowngradeDays,
          changeStageTypeIds,
          changeReasonMode: dto.changeReasonMode,
          changeReasons,
          changeCommission: dto.changeCommission,
          changeHistoryEnabled: dto.changeHistoryEnabled,
          changeHistoryThreshold: dto.changeHistoryThreshold,
          cancelCreditMode: dto.cancelCreditMode,
          cancelFeeType: dto.cancelFeeType,
          cancelFeeValue: dto.cancelFeeValue === undefined ? undefined : cancelFeeValue,
          cancelWindowEnabled: dto.cancelWindowEnabled,
          cancelWindowDays: dto.cancelWindowDays,
          cancelBlockAfterVisit: dto.cancelBlockAfterVisit,
          cancelRefundNow: dto.cancelRefundNow,
          cancelReasonMode: dto.cancelReasonMode,
          cancelReasons,
          cancelApprovalRequired: dto.cancelApprovalRequired,
          cancelApprovalFirstStep: dto.cancelApprovalFirstStep,
          startFutureMaxDays: dto.startFutureMaxDays,
          startPastMaxDays: dto.startPastMaxDays,
          firstVisitStart: dto.firstVisitStart,
          firstVisitWaitDays: dto.firstVisitWaitDays,
          firstVisitLapse: dto.firstVisitLapse,
          noShowFollowUp: dto.noShowFollowUp,
          noShowDays: dto.noShowDays,
          planTypesFirst: dto.planTypesFirst,
          overlapByType: dto.overlapByType,
          visitDaysEnabled: dto.visitDaysEnabled,
          assignPlanTemplates: dto.assignPlanTemplates,
          memberAppFitnessPlans: dto.memberAppFitnessPlans,
          discountReasonMode: dto.discountReasonMode,
          discountReasons: list(dto.discountReasons),
          refundReasons: list(dto.refundReasons),
          creditNoteReasons: list(dto.creditNoteReasons),
          saleCancelReasons: list(dto.saleCancelReasons),
          sellerChangeReasons: list(dto.sellerChangeReasons),
          rescheduleReasonMode: dto.rescheduleReasonMode,
          rescheduleReasons: list(dto.rescheduleReasons),
          renewAutoTag: dto.renewAutoTag,
          renewDashboardCard: dto.renewDashboardCard,
          returningDays: dto.returningDays,
          instalmentsEnabled: dto.instalmentsEnabled,
          instalmentMaxCount: dto.instalmentMaxCount,
          instalmentIntervalDays: dto.instalmentIntervalDays,
          instalmentMinFirstType: dto.instalmentMinFirstType,
          instalmentMinFirstValue: dto.instalmentMinFirstValue === undefined ? undefined : instalmentMinFirstValue,
          instalmentEarlyPay: dto.instalmentEarlyPay,
          instalmentBell: dto.instalmentBell,
          instalmentRemindDays: dto.instalmentRemindDays,
          instalmentOverdueBanner: dto.instalmentOverdueBanner,
          instalmentGraceDays: dto.instalmentGraceDays,
          instalmentFollowUp: dto.instalmentFollowUp,
          instalmentFollowUpDays: dto.instalmentFollowUpDays,
          instalmentBookingBlock: dto.instalmentBookingBlock,
          instalmentBookingBlockDays: dto.instalmentBookingBlockDays,
          instalmentEntryStop: dto.instalmentEntryStop,
          instalmentEntryStopDays: dto.instalmentEntryStopDays,
          updatedById: staff.userId,
        },
      });
      await this.audit.record({
        action: 'SUBSCRIPTION_SETTINGS_UPDATED',
        entity: 'subscription_settings',
        entityId: null,
        data: { before: settingsView(before) as unknown as Prisma.InputJsonObject, after: settingsView(after) as unknown as Prisma.InputJsonObject },
      }, tx);
      return settingsView(after);
    });
  }

  // SUB-CHANGE-01: a package's own days for an upgrade or a downgrade after payment. null = the settings' days.
  async setPlanChangeDays(staff: StaffContext, dto: SetPlanChangeDaysDto): Promise<PlanChangeDaysResponse> {
    assertOrganizationLevel(staff, 'subscription.settings.manage');
    const planIds = [...new Set(dto.planIds)];
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.plan.count({ where: { id: { in: planIds } } });
      if (found !== planIds.length) throw new BadRequestException('Unknown package');
      const changed = await tx.plan.updateMany({
        where: { id: { in: planIds } },
        data: { changeUpgradeDays: dto.upgradeDays, changeDowngradeDays: dto.downgradeDays },
      });
      await this.audit.record({
        action: 'PLAN_CHANGE_DAYS_SET',
        entity: 'subscription_settings',
        entityId: null,
        data: { planIds, upgradeDays: dto.upgradeDays, downgradeDays: dto.downgradeDays },
      }, tx);
      return { updated: changed.count };
    });
  }

  // ---------- options for the screen ----------

  async options(staff: StaffContext, branchId: string): Promise<EnrollmentOptionsResponse> {
    assertBranch(staff, branchId);
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId }, select: { id: true, currency: true, timezone: true, isActive: true } });
    if (!branch?.isActive) throw new NotFoundException('Branch not found');
    const today = todayIn(branch.timezone);
    const canSell = hasPermission(staff, 'subscription.sell', branchId);
    const [settings, plans, types, staffRows, openSession] = await Promise.all([
      this.loadSettings(),
      canSell
        ? this.prisma.plan.findMany({
            where: { isActive: true, archivedAt: null, OR: [{ branchId: null }, { branchId }] },
            include: PLAN_INCLUDE,
            orderBy: [{ price: 'asc' }, { name: 'asc' }],
          })
        : Promise.resolve([]),
      this.prisma.planType.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.prisma.staffAssignment.findMany({
        where: { OR: [{ branchId: null }, { branchId }], role: { not: 'KIOSK' }, user: { status: 'ACTIVE' } },
        select: { role: true, user: { select: { id: true, fullName: true, phone: true, staffClassifications: true } } },
      }),
      this.prisma.cashSession.findFirst({ where: { branchId, closedAt: null }, select: { id: true } }),
    ]);

    const sellable = plans
      .map((plan) => ({ plan, price: listPriceAt(plan, branch) }))
      .filter((row): row is { plan: (typeof plans)[number]; price: NonNullable<ReturnType<typeof listPriceAt>> } => row.price !== null)
      .filter(({ plan }) => (!plan.saleStartsOn || plan.saleStartsOn.toISOString().slice(0, 10) <= today) && (!plan.saleEndsOn || plan.saleEndsOn.toISOString().slice(0, 10) >= today));

    // HR-STAFF-02: the add-staff screen's classifications feed these lists. A trainer has the trainer role or is
    // classified as a trainer; staff classified as sales come first in the seller list, and everyone else stays in it.
    const people = new Map<string, { id: string; name: string; trainer: boolean; sales: boolean }>();
    for (const row of staffRows) {
      const current = people.get(row.user.id) ?? {
        id: row.user.id,
        name: row.user.fullName ?? row.user.phone,
        trainer: row.user.staffClassifications.includes('TRAINER'),
        sales: row.user.staffClassifications.includes('SALES'),
      };
      if (row.role === 'TRAINER') current.trainer = true;
      people.set(row.user.id, current);
    }
    const trainerIds = [...people.values()].filter((p) => p.trainer).map((p) => p.id);
    const loads = trainerIds.length
      ? await this.prisma.subscription.groupBy({
          by: ['trainerId'],
          where: { trainerId: { in: trainerIds }, status: 'ACTIVE', endDate: { gte: new Date(`${today}T00:00:00.000Z`) } },
          _count: { _all: true },
        })
      : [];
    const loadOf = new Map(loads.map((l) => [l.trainerId as string, l._count._all]));
    const trainers = trainerIds
      .map((id) => ({ id, name: people.get(id)!.name, activeMembers: loadOf.get(id) ?? 0, capacity: settings.trainerCapacity }))
      .sort((a, b) => a.activeMembers - b.activeMembers || a.name.localeCompare(b.name));
    // The least busy trainer who still has room; none when every trainer is full.
    const suggested = trainers.find((t) => t.activeMembers < t.capacity) ?? null;

    const typeCounts = new Map<string | null, number>();
    for (const { plan } of sellable) typeCounts.set(plan.typeId, (typeCounts.get(plan.typeId) ?? 0) + 1);

    return {
      branchId,
      currency: branch.currency,
      today,
      settings: settingsView(settings),
      capabilities: {
        canSell,
        canDiscount: hasPermission(staff, 'discount.apply', branchId),
        unlimitedDiscount: hasPermission(staff, 'discount.unlimited', branchId),
        canOverride: hasPermission(staff, 'member.identity.override', branchId),
        canCollect: hasPermission(staff, 'payment.collect', branchId),
        canManageSettings: hasPermission(staff, 'subscription.settings.manage', branchId),
        canFollowUp: hasPermission(staff, 'member.followup.manage', branchId),
        canWriteHealth: hasPermission(staff, 'member.health.write', branchId),
        canSellInstalments: hasPermission(staff, 'subscription.instalment.sell', branchId),
      },
      cashSessionOpen: openSession !== null,
      packageTypes: [
        ...types.map((t) => ({ id: t.id, name: t.name, planCount: typeCounts.get(t.id) ?? 0, isPersonalTraining: settings.ptPlanTypeIds.includes(t.id) })),
        ...(typeCounts.has(null) ? [{ id: null, name: 'أخرى', planCount: typeCounts.get(null)!, isPersonalTraining: false }] : []),
      ],
      plans: sellable.map(({ plan, price }) => ({
        id: plan.id,
        name: plan.name,
        typeId: plan.typeId,
        durationDays: plan.durationDays,
        sessions: plan.sessions,
        price: fmt(price.price),
        currency: price.currency,
        maxDiscountPercent: plan.maxDiscountPercent === null ? null : fmtPercent(plan.maxDiscountPercent),
        eligibleGender: plan.eligibleGender,
        minAge: plan.minAge,
        maxAge: plan.maxAge,
        guardianRequired: plan.guardianRequired,
      })),
      sellers: [...people.values()]
        .sort((a, b) => Number(b.sales) - Number(a.sales) || a.name.localeCompare(b.name))
        .map((p) => ({ id: p.id, name: p.name, sales: p.sales })),
      trainers,
      suggestedTrainerId: suggested?.id ?? null,
      currentUserId: staff.userId,
    };
  }

  // ---------- price and rules ----------

  private async planAt(db: Prisma.TransactionClient | PrismaService, planId: string, branchId: string) {
    const [plan, branch] = await Promise.all([
      db.plan.findUnique({ where: { id: planId }, include: PLAN_INCLUDE }),
      db.branch.findUnique({ where: { id: branchId }, select: { id: true, currency: true, timezone: true, isActive: true } }),
    ]);
    if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
    if (!plan?.isActive || plan.archivedAt || (plan.branchId && plan.branchId !== branchId)) throw new BadRequestException('Plan is not sold at this branch');
    const list = listPriceAt(plan, branch);
    if (!list) throw new BadRequestException('Plan has no price in this branch currency');
    return { plan, branch, list };
  }

  async quote(staff: StaffContext, dto: EnrollmentQuoteDto): Promise<EnrollmentQuoteResponse> {
    assertBranch(staff, dto.branchId);
    if (!hasPermission(staff, 'subscription.sell', dto.branchId)) throw new ForbiddenException('Selling a subscription needs subscription.sell');
    const { plan, branch, list } = await this.planAt(this.prisma, dto.planId, dto.branchId);
    const today = todayIn(branch.timezone);
    const startDate = dto.startDate ?? today;
    if (!isDateString(startDate)) throw new BadRequestException('startDate is not a valid date');
    const priced = quoteOrThrow(list.price, { percent: dto.discountPercent, amount: dto.discountAmount });
    const settings = await this.loadSettings();
    const issues = checkEligibility(settings, {
      gender: dto.gender ?? null,
      birthDate: dto.birthDate?.slice(0, 10) ?? null,
      hasIdentity: dto.hasIdentity ?? false,
      hasGuardian: dto.hasGuardian ?? false,
      hasGymMembership: false,
    }, plan, startDate);
    const discounted = priced.discountAmount.greaterThan(0);
    const aboveCap = plan.maxDiscountPercent !== null && priced.finalPrice.lessThan(discountFloor(list.price, plan.maxDiscountPercent));
    return {
      planId: plan.id,
      currency: list.currency,
      listPrice: fmt(priced.listPrice),
      discountPercent: fmtPercent(priced.discountPercent),
      discountAmount: fmt(priced.discountAmount),
      finalPrice: fmt(priced.finalPrice),
      startDate,
      endDate: addDays(startDate, plan.durationDays - 1),
      maxDiscountPercent: plan.maxDiscountPercent === null ? null : fmtPercent(plan.maxDiscountPercent),
      discountAllowed: !discounted || (hasPermission(staff, 'discount.apply', dto.branchId) && (!aboveCap || hasPermission(staff, 'discount.unlimited', dto.branchId))),
      discountAboveCap: aboveCap,
      issues,
    };
  }

  // ---------- save ----------

  async enroll(staff: StaffContext, dto: CreateEnrollmentDto): Promise<EnrollmentResponse> {
    assertBranch(staff, dto.branchId);
    const sub = dto.subscription;
    if (sub) {
      if (!hasPermission(staff, 'subscription.sell', dto.branchId)) throw new ForbiddenException('Selling a subscription needs subscription.sell');
      if (sub.payments.length > 0 && !hasPermission(staff, 'payment.collect', dto.branchId)) throw new ForbiddenException('Taking a payment needs payment.collect');
    }
    if (dto.followUp && !hasPermission(staff, 'member.followup.manage', dto.branchId)) throw new ForbiddenException('Planning a follow-up needs member.followup.manage');
    if (dto.healthProfile && !hasPermission(staff, 'member.health.write', dto.branchId)) throw new ForbiddenException('The sport and health profile needs member.health.write');
    const overrideReason = dto.overrideReason?.trim() || undefined;

    return this.prisma.$transaction(async (tx) => {
      const settings = await this.loadSettings(tx);
      if (!sub && !settings.subscriptionOptional) throw new BadRequestException('A subscription is required when adding a member');

      const planInfo = sub ? await this.planAt(tx, sub.planId, dto.branchId) : null;
      const branch = planInfo?.branch ?? (await tx.branch.findUnique({ where: { id: dto.branchId }, select: { id: true, currency: true, timezone: true, isActive: true } }));
      if (!branch?.isActive) throw new BadRequestException('Unknown or inactive branch');
      const today = todayIn(branch.timezone);
      const startDate = sub?.startDate ?? today;

      // Rules first, before anything is written.
      const m = dto.member;
      const eligibilityMember: EligibilityMember = {
        gender: m.gender ?? null,
        birthDate: m.birthDate?.slice(0, 10) ?? null,
        hasIdentity: Boolean(m.identityType && m.identityNumber?.trim()),
        hasGuardian: Boolean(m.guardianName?.trim() && m.guardianPhone?.trim()),
        hasGymMembership: false,
        hasPhoto: Boolean(m.photo),
        hasEmergencyContact: Boolean(m.emergencyContactName?.trim() && m.emergencyContactPhone?.trim()),
      };
      const issues = checkEligibility(settings, eligibilityMember, planInfo?.plan ?? null, startDate, { registration: true });
      const layout = readLayout(settings.addMemberLayout, settings);
      issues.push(...layoutIssues(layout, dto));
      const phone = m.phone?.trim() || undefined;
      if (!phone && layout.fields.phone === 'REQUIRED') throw new BadRequestException('Enter the phone number');
      // The invite code is checked before anything is written, so a wrong code stops the save.
      const invitedLead = m.inviteCode ? await findInvitedLeadByCode(tx, m.inviteCode) : null;
      if (dto.healthProfile && settings.healthProfileMode === 'OFF') throw new BadRequestException('The sport and health profile is turned off in the subscription settings');
      if (settings.healthProfileMode === 'REQUIRED' && !healthCompletion(dto.healthProfile ?? {}).healthQuestionsAnswered) {
        issues.push({ code: 'HEALTH_PROFILE_REQUIRED', overridable: false, message: 'Answer the five health questions (injuries, conditions, medicines, allergies, doctor\'s clearance)' });
      }
      const overridden = this.applyOverride(staff, dto.branchId, issues, overrideReason);

      // The price comes from the server, never from the screen.
      let finalPrice: Prisma.Decimal | null = null;
      // SMALL-01: what staff charge before the coupon; the sale takes the coupon off it again, under the same lock.
      let quoted: Prisma.Decimal | null = null;
      if (sub && planInfo) {
        quoted = quoteOrThrow(planInfo.list.price, { percent: sub.discountPercent, amount: sub.discountAmount }).finalPrice;
        finalPrice = quoted;
        if (sub.couponCode) {
          const coupon = await takeCoupon(tx, {
            code: sub.couponCode, memberId: null, today, planId: sub.planId, branchId: dto.branchId, currency: planInfo.list.currency,
            price: quoted, discounted: quoted.lessThan(planInfo.list.price),
          });
          finalPrice = quoted.minus(coupon.discount);
        }
        const paid = sub.payments.reduce((sum, p) => sum.plus(toMoney(p.amount)), new Prisma.Decimal(0));
        if (sub.payments.some((p) => toMoney(p.amount).isZero())) throw new BadRequestException('Each payment must be more than zero');
        if (sub.paymentMode === 'FULL' && !paid.equals(finalPrice)) throw new BadRequestException(`Full payment must add up to the final price ${fmt(finalPrice)}`);
        if (sub.paymentMode === 'PARTIAL' && !paid.lessThan(finalPrice)) throw new BadRequestException('A partial payment must be less than the final price');
        if (sub.sellerId && !(await staffAtBranch(tx, sub.sellerId, dto.branchId))) throw new BadRequestException('The seller is not active staff at this branch');
      }

      const member = await this.members.create(staff, {
        fullName: m.fullName,
        phone,
        email: m.email,
        homeBranchId: dto.branchId,
        gender: m.gender,
        birthDate: m.birthDate,
        emergencyContactName: m.emergencyContactName,
        emergencyContactPhone: m.emergencyContactPhone,
        notes: m.notes,
        identityType: m.identityType,
        identityNumber: m.identityNumber,
        guardianName: m.guardianName,
        guardianPhone: m.guardianPhone,
        guardianRelation: m.guardianRelation,
        photo: m.photo,
      }, tx, { rulesChecked: true, skipInvitedLeadLink: invitedLead !== null });
      // REF-001 / MEM-ADD-005: linked before the sale below, so the inviter's reward follows the first paid subscription.
      if (invitedLead) await linkInvitedLeadByCode(tx, invitedLead, member.id, this.audit, this.outbox);

      let subscription: EnrollmentResponse['subscription'] = null;
      const payments: EnrollmentResponse['payments'] = [];
      if (sub && planInfo && finalPrice && quoted) {
        // SUB-INST-01: the payment now is the first instalment; the rest is split equally. sell() checks the settings,
        // the permission and the minimum first payment.
        let instalments: { dueDate: string; amount: string }[] | undefined;
        if (sub.instalmentCount) {
          if (sub.paymentMode !== 'PARTIAL' || sub.payments.length === 0) throw new BadRequestException('A sale on instalments needs a partial first payment now');
          const instalmentSettings = await readInstalmentSettings(tx);
          const branchRow = await tx.branch.findUniqueOrThrow({ where: { id: dto.branchId }, select: { timezone: true } });
          const firstPayment = sub.payments.reduce((sum, p) => sum.plus(toMoney(p.amount)), new Prisma.Decimal(0));
          instalments = evenSchedule(finalPrice, sub.instalmentCount, todayIn(branchRow.timezone), instalmentSettings.intervalDays, firstPayment)
            .map((row) => ({ dueDate: row.dueDate, amount: fmt(row.amount) }));
        }
        const sale = await this.subscriptions.sell(staff, {
          memberId: member.id,
          planId: sub.planId,
          branchId: dto.branchId,
          startDate,
          price: fmt(quoted),
          couponCode: sub.couponCode,
          sellerId: sub.sellerId,
          trainerId: sub.trainerId,
          source: sub.source,
          preferredTime: sub.preferredTime,
          trainerNote: sub.trainerNote,
          instalments,
          startOnFirstVisit: sub.startOnFirstVisit,
          discountReason: sub.discountReason,
        }, tx, { rulesChecked: true, overrideReason: overridden.length ? overrideReason : undefined });
        subscription = sale;
        for (const payment of sub.payments) {
          const paid = await this.finance.collect(staff, {
            memberId: member.id,
            branchId: dto.branchId,
            amount: payment.amount,
            method: payment.method,
            subscriptionId: sale.id,
            reference: payment.reference,
            note: sub.paymentNote,
          }, tx);
          payments.push({ id: paid.id, receiptNo: paid.receiptNo, amount: paid.amount, method: paid.method, currency: paid.currency });
        }
      }

      const followUp = dto.followUp ? await this.care.create(staff, member.id, dto.followUp, tx) : null;
      const health = dto.healthProfile ? await this.care.saveHealth(staff, member.id, dto.healthProfile, tx) : null;

      if (dto.draftId) await tx.memberEnrollmentDraft.deleteMany({ where: { id: dto.draftId, branchId: dto.branchId, createdById: staff.userId } });
      await this.audit.record({
        action: 'MEMBER_ENROLLED',
        entity: 'member',
        entityId: member.id,
        branchId: dto.branchId,
        data: {
          subscriptionId: subscription?.id ?? null,
          paymentIds: payments.map((p) => p.id),
          paymentMode: sub?.paymentMode ?? null,
          ...(overridden.length ? { overridden: overridden.map((i) => i.code), overrideReason: overrideReason ?? null } : {}),
        },
      }, tx);

      const currency = subscription?.currency ?? branch.currency;
      return {
        member,
        subscription,
        payments,
        balance: fmt(await this.ledger.memberBalance(member.id, currency, tx)),
        balanceCurrency: currency,
        overridden: overridden.map((i) => i.code),
        followUpId: followUp?.id ?? null,
        healthProfile: health ? { answered: health.answered, total: health.total } : null,
      };
    }, ENROLL_TX);
  }

  // Refuses a rule that has no override, or one with an override the caller may not use or gave no reason for.
  // Returns the rules that were passed by override.
  private applyOverride(staff: StaffContext, branchId: string, issues: EligibilityIssue[], reason: string | undefined): EligibilityIssue[] {
    return enforceEligibility(issues, hasPermission(staff, 'member.identity.override', branchId), reason);
  }

  // ---------- drafts ----------

  private draftSize(data: Record<string, unknown>): void {
    if (Buffer.byteLength(JSON.stringify(data), 'utf8') > DRAFT_MAX_BYTES) throw new BadRequestException('The draft is too large');
  }

  async listDrafts(staff: StaffContext, branchId: string): Promise<EnrollmentDraftSummary[]> {
    assertBranch(staff, branchId);
    const rows = await this.prisma.memberEnrollmentDraft.findMany({
      // A draft holds personal data typed by one staff member, so only that person sees it.
      where: { branchId, createdById: staff.userId, expiresAt: { gt: new Date() } },
      select: { id: true, title: true, updatedAt: true, expiresAt: true, createdBy: { select: { id: true, fullName: true, phone: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      updatedAt: r.updatedAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
      createdBy: { id: r.createdBy.id, name: r.createdBy.fullName ?? r.createdBy.phone },
    }));
  }

  private async loadDraft(staff: StaffContext, id: string) {
    const draft = await this.prisma.memberEnrollmentDraft.findUnique({ where: { id } });
    if (!draft || draft.expiresAt <= new Date() || draft.createdById !== staff.userId) throw new NotFoundException('Draft not found');
    assertBranch(staff, draft.branchId);
    return draft;
  }

  async getDraft(staff: StaffContext, id: string): Promise<EnrollmentDraftDetail> {
    const d = await this.loadDraft(staff, id);
    return { id: d.id, branchId: d.branchId, title: d.title, data: d.data as Record<string, unknown>, updatedAt: d.updatedAt.toISOString(), expiresAt: d.expiresAt.toISOString() };
  }

  async createDraft(staff: StaffContext, dto: SaveEnrollmentDraftDto): Promise<EnrollmentDraftDetail> {
    assertBranch(staff, dto.branchId);
    this.draftSize(dto.data);
    const now = new Date();
    const d = await this.prisma.memberEnrollmentDraft.create({
      data: {
        branchId: dto.branchId,
        createdById: staff.userId,
        title: dto.title.trim(),
        data: dto.data as Prisma.InputJsonObject,
        expiresAt: new Date(now.getTime() + DRAFT_DAYS * 86_400_000),
      },
    });
    return { id: d.id, branchId: d.branchId, title: d.title, data: d.data as Record<string, unknown>, updatedAt: d.updatedAt.toISOString(), expiresAt: d.expiresAt.toISOString() };
  }

  async updateDraft(staff: StaffContext, id: string, dto: UpdateEnrollmentDraftDto): Promise<EnrollmentDraftDetail> {
    await this.loadDraft(staff, id);
    this.draftSize(dto.data);
    const d = await this.prisma.memberEnrollmentDraft.update({
      where: { id },
      data: { title: dto.title.trim(), data: dto.data as Prisma.InputJsonObject, expiresAt: new Date(Date.now() + DRAFT_DAYS * 86_400_000) },
    });
    return { id: d.id, branchId: d.branchId, title: d.title, data: d.data as Record<string, unknown>, updatedAt: d.updatedAt.toISOString(), expiresAt: d.expiresAt.toISOString() };
  }

  async deleteDraft(staff: StaffContext, id: string): Promise<void> {
    await this.loadDraft(staff, id);
    await this.prisma.memberEnrollmentDraft.delete({ where: { id } });
  }
}
