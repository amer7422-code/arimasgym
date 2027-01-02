import 'reflect-metadata';
import { PATH_METADATA } from '@nestjs/common/constants';
import { AttendanceController } from '../attendance/attendance.controller';
import { TrainerSessionsController } from '../attendance/trainer-sessions.controller';
import { EntrySettingsController } from '../attendance/entry-settings.controller';
import { DashboardCustomizationController } from '../dashboard-customization/dashboard-customization.controller';
import { BrandingController } from '../branding/branding.controller';
import { NotificationsController } from '../notifications/notifications.controller';
import { ApprovalsController } from '../approvals/approvals.controller';
import { AdvancesController } from '../advances/advances.controller';
import { AllowancesController, OvertimeController } from '../pay-extras/pay-extras.controller';
import { CounterCustomizationController } from '../dashboard-customization/counter-customization.controller';
import { AuthController } from './auth.controller';
import { CatalogCategoriesController, CatalogProductsController, CatalogUnitsController } from '../catalog/catalog.controller';
import { InventoryController } from '../catalog/inventory.controller';
import { PosSalesController } from '../pos/pos.controller';
import { IS_MEMBER_ROUTE, IS_PUBLIC, REQUIRED_PERMISSIONS, ROUTE_SCOPE } from './decorators';
import { RolesController } from '../roles/roles.controller';
import { assertBranch, branchFilter, canAccessBranch, resolveStaffContext, scopedBranchIds } from './staff-scope';
import { HealthController } from '../health/health.controller';
import { ShiftPlanController, ShiftTemplatesController } from '../hr/shifts.controller';
import { StaffAttendanceController } from '../hr/staff-attendance.controller';
import { LeaveTypesController, LeavesController } from '../hr/leaves.controller';
import {
  AnnouncementsController,
  DocumentTypesController,
  JobApplicantsController,
  JobOpeningsController,
  MyRecordsController,
  StaffDocumentsController,
  TrainingController,
  TrainingCoursesController,
  WarningsController,
} from '../hr/people/people.controller';
import { PayrollController } from '../hr/payroll.controller';
import { StaffScreensController } from '../hr/staff-screens.controller';
import {
  PlanServicesController, ServiceCategoriesController, ServiceSettingsController, ServiceUsesController, ServicesController,
} from '../services/services.controller';
import { ServiceBookingsController, ServiceSpecialistsController } from '../services/bookings.controller';
import { ServiceSalesController } from '../services/service-sales.controller';
import { MemberBookingsController } from '../services/member-bookings.controller';
import {
  ExercisesController, FitnessLibraryImportController, FitnessPlansController, FitnessTemplatesController, MealsController, MemberAppFitnessController, MemberFitnessPlansController,
  PackageTemplatesController,
} from '../fitness/fitness.controller';
import { FeedbackController, MemberAppFeedbackController, MemberFileFeedbackController } from '../feedback/feedback.controller';
import { TasksController } from '../team-tasks/tasks.controller';
import { ShiftRequestsController, ShiftSwapsController, TimePermitsController } from '../hr/requests/shift-requests.controller';
import { TargetsController } from '../targets/targets.controller';
import { TrainerTargetsController } from '../trainer-targets/trainer-targets.controller';
import { FollowUpController } from '../follow-up/follow-up.controller';
import { SalesTeamController } from '../sales-team/sales-team.controller';
import { CommissionsController } from '../commissions/commissions.controller';
import { ReviewsController } from '../hr/reviews/reviews.controller';
import { PointsController } from '../hr/points/points.controller';
import { PERMISSION_LEVELS, PERMISSIONS, ROLE_PERMISSIONS, permissionsFor, type Permission } from '../common/permissions';
import { CashSessionsController, PaymentsController } from '../finance/finance.controller';
import { InvoicesController, PaymentAllocationsController } from '../finance/invoices.controller';
import { ExpensesController } from '../finance/expenses.controller';
import { AccountingController } from '../accounting/accounting.controller';
import { AssetsController } from '../assets/assets.controller';
import { FinanceSettingsController } from '../assets/finance-settings.controller';
import { BankController } from '../bank/bank.controller';
import { BudgetsController } from '../budgets/budgets.controller';
import { InvoiceTemplatesController } from '../invoice-templates/invoice-templates.controller';
import { ImportsController } from '../imports/imports.controller';
import { OutboxWorkersController } from '../events/outbox-workers.controller';
import { OutboxDeadLettersController } from '../events/outbox.controller';
import { MemberAppController } from '../member-app/member-app.controller';
import { LeadsController, MembersController } from '../members/members.controller';
import { MemberMergeController } from '../members/member-merge.controller';
import { PaymentMethodsController } from '../finance/payment-methods.controller';
import { CouponsController } from '../offers/coupons.controller';
import { GuidesController } from '../guides/guides.controller';
import { InviteRatingsController } from '../members/invite-ratings.controller';
import { MemberPointsController } from '../members/points.controller';
import { PointRatesController } from '../members/point-rates.controller';
import { BranchesController, StaffController } from '../org/org.controller';
import { AuditLogsController, DashboardCardsController, ReasonsReportController, ReportListsController, ReportsController } from '../reports/reports.controller';
import { PlanTypesController, PlansController, SubscriptionsController } from '../subscriptions/subscriptions.controller';
import { PurchasesController, StockTransfersController, SuppliersController } from '../purchasing/purchasing.controller';
import { TrainersDeskController } from '../subscriptions/trainers-desk.controller';
import { TrainerFileController } from '../trainers/trainer-file.controller';
import { EnrollmentsController, SubscriptionSettingsController } from '../enrollment/enrollment.controller';
import { FinancialReasonsController } from '../subscriptions/financial-reasons.controller';
import { MemberCareController, MemberFollowUpsController } from '../member-care/member-care.controller';
import {
  WhatsappAccountsController,
  WhatsappAutomationsController,
  WhatsappConsentsController,
  WhatsappMessagesController,
  WhatsappSettingsController,
  WhatsappTemplatesController,
} from '../whatsapp/whatsapp.controller';
import { WhatsappInboxController } from '../whatsapp/inbox/inbox.controller';

const CONTROLLERS = [
  HealthController, AuthController, MemberAppController, BranchesController, StaffController,
  PlansController, PlanTypesController, SubscriptionsController, TrainersDeskController, TrainerFileController, MembersController, LeadsController, InviteRatingsController, MemberPointsController, PointRatesController,
  CashSessionsController, PaymentsController, InvoicesController, PaymentAllocationsController, ExpensesController, AccountingController,
  BankController, AssetsController, FinanceSettingsController, BudgetsController, InvoiceTemplatesController,
  SuppliersController, PurchasesController, StockTransfersController,
  AttendanceController, TrainerSessionsController, EntrySettingsController, ReportsController, ReasonsReportController, ReportListsController, DashboardCardsController, AuditLogsController, ImportsController, OutboxDeadLettersController, OutboxWorkersController, DashboardCustomizationController, CounterCustomizationController, BrandingController, NotificationsController, ApprovalsController,
  CatalogUnitsController, CatalogCategoriesController, CatalogProductsController, InventoryController, PosSalesController,
  RolesController, WhatsappTemplatesController, WhatsappSettingsController, WhatsappInboxController,
  WhatsappAccountsController,
  WhatsappConsentsController,
  WhatsappMessagesController,
  WhatsappAutomationsController,
  EnrollmentsController, SubscriptionSettingsController, FinancialReasonsController,
  MemberCareController, MemberFollowUpsController,
  ShiftTemplatesController, ShiftPlanController, StaffAttendanceController, LeaveTypesController, LeavesController, PayrollController,
  StaffScreensController,
  JobOpeningsController, JobApplicantsController, DocumentTypesController, StaffDocumentsController, WarningsController, TrainingCoursesController, TrainingController, AnnouncementsController, MyRecordsController,
  ServiceSettingsController, ServiceCategoriesController, ServicesController, PlanServicesController, ServiceUsesController,
  ServiceBookingsController, ServiceSpecialistsController, ServiceSalesController, MemberBookingsController,
  ExercisesController, MealsController, FitnessLibraryImportController, FitnessTemplatesController, FitnessPlansController, MemberFitnessPlansController, PackageTemplatesController, MemberAppFitnessController,
  FeedbackController, MemberFileFeedbackController, MemberAppFeedbackController,
  TasksController,
  ShiftRequestsController,
  ShiftSwapsController,
  TimePermitsController,
  TargetsController,
  TrainerTargetsController,
  FollowUpController,
  SalesTeamController,
  CommissionsController,
  AdvancesController,
  OvertimeController,
  AllowancesController,
  ReviewsController,
  PointsController,
  MemberMergeController,
  PaymentMethodsController,
  CouponsController,
  GuidesController,
];

const EXPECTED_ROUTE_POLICY: Record<string, { kind: 'public' | 'member' | 'staff' | 'permission'; permissions?: readonly string[] }> = {
  // HR-SHIFTS-03.
  'ShiftTemplatesController.list': { kind: 'permission', permissions: ['hr.shifts.read'] },
  'ShiftTemplatesController.create': { kind: 'permission', permissions: ['hr.shifts.manage'] },
  'ShiftTemplatesController.update': { kind: 'permission', permissions: ['hr.shifts.manage'] },
  'ShiftTemplatesController.remove': { kind: 'permission', permissions: ['hr.shifts.manage'] },
  'ShiftPlanController.plan': { kind: 'permission', permissions: ['hr.shifts.read'] },
  'ShiftPlanController.assign': { kind: 'permission', permissions: ['hr.shifts.manage'] },
  'ShiftPlanController.clear': { kind: 'permission', permissions: ['hr.shifts.manage'] },
  'ShiftPlanController.rotation': { kind: 'permission', permissions: ['hr.shifts.manage'] },
  'ShiftPlanController.settings': { kind: 'permission', permissions: ['hr.shifts.read'] },
  'ShiftPlanController.updateSettings': { kind: 'permission', permissions: ['hr.shifts.manage'] },
  'StaffAttendanceController.daily': { kind: 'permission', permissions: ['hr.attendance.read'] },
  'StaffAttendanceController.myCode': { kind: 'staff' },
  'StaffAttendanceController.mine': { kind: 'staff' },
  'StaffAttendanceController.scan': { kind: 'permission', permissions: ['hr.attendance.scan'] },
  'StaffAttendanceController.record': { kind: 'permission', permissions: ['hr.attendance.record'] },
  'StaffAttendanceController.createCorrection': { kind: 'staff' },
  'StaffAttendanceController.corrections': { kind: 'permission', permissions: ['hr.attendance.read'] },
  'StaffAttendanceController.approve': { kind: 'permission', permissions: ['hr.attendance.correct'] },
  'StaffAttendanceController.reject': { kind: 'permission', permissions: ['hr.attendance.correct'] },
  'LeaveTypesController.list': { kind: 'staff' },
  'LeaveTypesController.create': { kind: 'permission', permissions: ['hr.leaves.manage'] },
  'LeaveTypesController.update': { kind: 'permission', permissions: ['hr.leaves.manage'] },
  'LeavesController.list': { kind: 'permission', permissions: ['hr.leaves.read'] },
  'LeavesController.balances': { kind: 'permission', permissions: ['hr.leaves.read'] },
  'LeavesController.mine': { kind: 'staff' },
  'LeavesController.create': { kind: 'staff' },
  'LeavesController.approve': { kind: 'permission', permissions: ['hr.leaves.approve'] },
  'LeavesController.reject': { kind: 'permission', permissions: ['hr.leaves.approve'] },
  'LeavesController.cancel': { kind: 'staff' },
  'LeavesController.setAllowance': { kind: 'permission', permissions: ['hr.leaves.manage'] },
  // HR-PEOPLE-09.
  'JobOpeningsController.list': { kind: 'permission', permissions: ['hr.hiring.read'] },
  'JobOpeningsController.create': { kind: 'permission', permissions: ['hr.hiring.manage'] },
  'JobOpeningsController.update': { kind: 'permission', permissions: ['hr.hiring.manage'] },
  'JobApplicantsController.list': { kind: 'permission', permissions: ['hr.hiring.read'] },
  'JobApplicantsController.add': { kind: 'permission', permissions: ['hr.hiring.manage'] },
  'JobApplicantsController.get': { kind: 'permission', permissions: ['hr.hiring.read'] },
  'JobApplicantsController.update': { kind: 'permission', permissions: ['hr.hiring.manage'] },
  'JobApplicantsController.cv': { kind: 'permission', permissions: ['hr.hiring.read'] },
  'JobApplicantsController.setCv': { kind: 'permission', permissions: ['hr.hiring.manage'] },
  'JobApplicantsController.move': { kind: 'permission', permissions: ['hr.hiring.manage'] },
  'JobApplicantsController.hire': { kind: 'permission', permissions: ['hr.hiring.manage'] },
  'DocumentTypesController.list': { kind: 'permission', permissions: ['hr.documents.read'] },
  'DocumentTypesController.create': { kind: 'permission', permissions: ['hr.documents.manage'] },
  'DocumentTypesController.update': { kind: 'permission', permissions: ['hr.documents.manage'] },
  'StaffDocumentsController.overview': { kind: 'permission', permissions: ['hr.documents.read'] },
  'StaffDocumentsController.add': { kind: 'permission', permissions: ['hr.documents.manage'] },
  'StaffDocumentsController.file': { kind: 'permission', permissions: ['hr.documents.read'] },
  'StaffDocumentsController.remove': { kind: 'permission', permissions: ['hr.documents.manage'] },
  'WarningsController.list': { kind: 'permission', permissions: ['hr.warnings.read'] },
  'WarningsController.staff': { kind: 'permission', permissions: ['hr.warnings.manage'] },
  'WarningsController.issue': { kind: 'permission', permissions: ['hr.warnings.manage'] },
  'WarningsController.withdraw': { kind: 'permission', permissions: ['hr.warnings.manage'] },
  'TrainingCoursesController.list': { kind: 'permission', permissions: ['hr.training.read'] },
  'TrainingCoursesController.create': { kind: 'permission', permissions: ['hr.training.manage'] },
  'TrainingCoursesController.update': { kind: 'permission', permissions: ['hr.training.manage'] },
  'TrainingController.list': { kind: 'permission', permissions: ['hr.training.read'] },
  'TrainingController.staff': { kind: 'permission', permissions: ['hr.training.manage'] },
  'TrainingController.assign': { kind: 'permission', permissions: ['hr.training.manage'] },
  'TrainingController.complete': { kind: 'permission', permissions: ['hr.training.manage'] },
  'TrainingController.cancel': { kind: 'permission', permissions: ['hr.training.manage'] },
  'AnnouncementsController.list': { kind: 'permission', permissions: ['hr.announcements.manage'] },
  'AnnouncementsController.publish': { kind: 'permission', permissions: ['hr.announcements.manage'] },
  'AnnouncementsController.readers': { kind: 'permission', permissions: ['hr.announcements.manage'] },
  'AnnouncementsController.archive': { kind: 'permission', permissions: ['hr.announcements.manage'] },
  'MyRecordsController.get': { kind: 'staff' },
  'MyRecordsController.read': { kind: 'staff' },
  'MyRecordsController.acknowledge': { kind: 'staff' },
  'MyRecordsController.report': { kind: 'staff' },
  // HR-SCREENS-06.
  'StaffScreensController.settings': { kind: 'staff' },
  'StaffScreensController.updateSettings': { kind: 'permission', permissions: ['hr.screens.manage'] },
  'StaffScreensController.file': { kind: 'permission', permissions: ['hr.employee.read'] },
  'StaffScreensController.headcount': { kind: 'permission', permissions: ['report.view', 'hr.employee.read'] },
  'StaffScreensController.attendance': { kind: 'permission', permissions: ['report.view', 'hr.attendance.read'] },
  'StaffScreensController.leaves': { kind: 'permission', permissions: ['report.view', 'hr.leaves.read'] },
  'StaffScreensController.payrollCost': { kind: 'permission', permissions: ['report.view', 'hr.payroll.read'] },
  'StaffScreensController.trainer': { kind: 'staff' },
  'PayrollController.settings': { kind: 'staff' },
  'PayrollController.updateSettings': { kind: 'permission', permissions: ['hr.payroll.manage'] },
  'PayrollController.mine': { kind: 'staff' },
  'PayrollController.list': { kind: 'permission', permissions: ['hr.payroll.read'] },
  'PayrollController.calculate': { kind: 'permission', permissions: ['hr.payroll.read', 'hr.payroll.calculate'] },
  'PayrollController.get': { kind: 'permission', permissions: ['hr.payroll.read'] },
  'PayrollController.addLine': { kind: 'permission', permissions: ['hr.payroll.read', 'hr.payroll.calculate'] },
  'PayrollController.removeLine': { kind: 'permission', permissions: ['hr.payroll.read', 'hr.payroll.calculate'] },
  'PayrollController.review': { kind: 'permission', permissions: ['hr.payroll.read', 'hr.payroll.review'] },
  'PayrollController.returnToCalculation': { kind: 'permission', permissions: ['hr.payroll.read', 'hr.payroll.review'] },
  'PayrollController.approve': { kind: 'permission', permissions: ['hr.payroll.approve'] },
  'PayrollController.pay': { kind: 'permission', permissions: ['hr.payroll.read', 'hr.payroll.disburse'] },
  'PayrollController.payAll': { kind: 'permission', permissions: ['hr.payroll.read', 'hr.payroll.disburse'] },
  'HealthController.live': { kind: 'public' },
  'HealthController.ready': { kind: 'public' },
  'AuthController.login': { kind: 'public' },
  'AuthController.refresh': { kind: 'public' },
  'AuthController.logout': { kind: 'public' },
  'AuthController.changePassword': { kind: 'staff' },
  'AuthController.me': { kind: 'staff' },
  'MemberAppController.requestCode': { kind: 'public' },
  'MemberAppController.verify': { kind: 'public' },
  'MemberAppController.refresh': { kind: 'public' },
  'MemberAppController.logout': { kind: 'public' },
  'MemberAppController.me': { kind: 'member' },
  'MemberAppController.qr': { kind: 'member' },
  'MemberAppController.visits': { kind: 'member' },
  'MemberAppController.packages': { kind: 'member' },
  'MemberAppController.photo': { kind: 'member' },
  'MemberAppController.setPhoto': { kind: 'member' },
  'BranchesController.list': { kind: 'staff' },
  'BranchesController.create': { kind: 'permission', permissions: ['branch.manage'] },
  'BranchesController.update': { kind: 'permission', permissions: ['branch.manage'] },
  'BranchesController.getSchedule': { kind: 'staff' },
  'BranchesController.setHours': { kind: 'permission', permissions: ['branch.manage'] },
  'BranchesController.addClosure': { kind: 'permission', permissions: ['branch.manage'] },
  'BranchesController.removeClosure': { kind: 'permission', permissions: ['branch.manage'] },
  'StaffController.list': { kind: 'permission', permissions: ['staff.read'] },
  'StaffController.create': { kind: 'permission', permissions: ['staff.create', 'staff.manage'] },
  'StaffController.updateOwnProfile': { kind: 'permission', permissions: ['staff.self.update'] },
  'StaffController.update': { kind: 'permission', permissions: ['staff.update', 'staff.manage'] },
  'StaffController.resetPassword': { kind: 'permission', permissions: ['staff.password.reset', 'staff.manage'] },
  'StaffController.setAssignments': { kind: 'permission', permissions: ['staff.manage'] },
  'StaffController.disable': { kind: 'permission', permissions: ['staff.status', 'staff.manage'] },
  'StaffController.enable': { kind: 'permission', permissions: ['staff.status', 'staff.manage'] },
  'StaffController.notificationPreferences': { kind: 'permission', permissions: ['staff.update', 'staff.manage'] },
  'StaffController.setNotificationPreferences': { kind: 'permission', permissions: ['staff.update', 'staff.manage'] },
  'StaffController.roleAccess': { kind: 'permission', permissions: ['staff.create', 'staff.manage'] },
  'StaffController.setOwnPhoto': { kind: 'permission', permissions: ['staff.self.update'] },
  'StaffController.photo': { kind: 'permission', permissions: ['staff.read'] },
  'StaffController.setPhoto': { kind: 'permission', permissions: ['staff.update', 'staff.manage'] },
  'StaffController.removePhoto': { kind: 'permission', permissions: ['staff.update', 'staff.manage'] },
  'CatalogUnitsController.list': { kind: 'permission', permissions: ['product.read'] },
  'CatalogUnitsController.create': { kind: 'permission', permissions: ['unit.manage'] },
  'CatalogUnitsController.update': { kind: 'permission', permissions: ['unit.manage'] },
  'CatalogCategoriesController.list': { kind: 'permission', permissions: ['product.read'] },
  'CatalogCategoriesController.create': { kind: 'permission', permissions: ['category.manage'] },
  'CatalogCategoriesController.update': { kind: 'permission', permissions: ['category.manage'] },
  'CatalogCategoriesController.archive': { kind: 'permission', permissions: ['category.manage'] },
  'CatalogProductsController.list': { kind: 'permission', permissions: ['product.read'] },
  'CatalogProductsController.get': { kind: 'permission', permissions: ['product.read'] },
  'CatalogProductsController.create': { kind: 'permission', permissions: ['product.create'] },
  'CatalogProductsController.update': { kind: 'permission', permissions: ['product.update'] },
  'CatalogProductsController.archive': { kind: 'permission', permissions: ['product.delete'] },
  'CatalogProductsController.restore': { kind: 'permission', permissions: ['product.delete'] },
  'CatalogProductsController.addBarcode': { kind: 'permission', permissions: ['product.update'] },
  'CatalogProductsController.retireBarcode': { kind: 'permission', permissions: ['product.update'] },
  'CatalogProductsController.addImage': { kind: 'permission', permissions: ['product.update'] },
  'CatalogProductsController.reorderImages': { kind: 'permission', permissions: ['product.update'] },
  'CatalogProductsController.getImage': { kind: 'permission', permissions: ['product.read'] },
  'CatalogProductsController.removeImage': { kind: 'permission', permissions: ['product.update'] },
  'InventoryController.lowStock': { kind: 'permission', permissions: ['stock.read'] },
  'InventoryController.movements': { kind: 'permission', permissions: ['stock.read'] },
  'InventoryController.open': { kind: 'permission', permissions: ['stock.adjust'] },
  'InventoryController.adjust': { kind: 'permission', permissions: ['stock.adjust'] },
  'InventoryController.setThreshold': { kind: 'permission', permissions: ['stock.adjust'] },
  'InventoryController.overview': { kind: 'permission', permissions: ['stock.read'] },
  'InventoryController.profit': { kind: 'permission', permissions: ['stock.cost.read'] },
  'InventoryController.count': { kind: 'permission', permissions: ['stock.adjust'] },
  'InventoryController.cost': { kind: 'permission', permissions: ['stock.cost.read'] },
  'InventoryController.setCost': { kind: 'permission', permissions: ['stock.adjust', 'stock.cost.read'] },
  'SuppliersController.list': { kind: 'permission', permissions: ['purchase.read'] },
  'SuppliersController.create': { kind: 'permission', permissions: ['supplier.manage'] },
  'SuppliersController.update': { kind: 'permission', permissions: ['supplier.manage'] },
  'PurchasesController.list': { kind: 'permission', permissions: ['purchase.read'] },
  'PurchasesController.get': { kind: 'permission', permissions: ['purchase.read'] },
  'PurchasesController.record': { kind: 'permission', permissions: ['purchase.read', 'purchase.record'] },
  'PurchasesController.pay': { kind: 'permission', permissions: ['purchase.read', 'expense.read', 'expense.record'] },
  'PurchasesController.cancel': { kind: 'permission', permissions: ['purchase.read', 'purchase.cancel'] },
  'StockTransfersController.branches': { kind: 'permission', permissions: ['stock.transfer'] },
  'StockTransfersController.list': { kind: 'permission', permissions: ['stock.transfer'] },
  'StockTransfersController.get': { kind: 'permission', permissions: ['stock.transfer'] },
  'StockTransfersController.send': { kind: 'permission', permissions: ['stock.transfer'] },
  'StockTransfersController.receive': { kind: 'permission', permissions: ['stock.transfer'] },
  'StockTransfersController.cancel': { kind: 'permission', permissions: ['stock.transfer'] },
  'PosSalesController.create': { kind: 'permission', permissions: ['pos.sell'] },
  'PosSalesController.list': { kind: 'permission', permissions: ['order.read'] },
  'PosSalesController.get': { kind: 'permission', permissions: ['order.read'] },
  'PosSalesController.cancel': { kind: 'permission', permissions: ['pos.cancel'] },
  'PosSalesController.resolveOwnAttempt': { kind: 'staff' },
  'PosSalesController.resolveCashierAttempt': { kind: 'permission', permissions: ['pos.cancel'] },
  'PlansController.list': { kind: 'staff' },
  'PlansController.create': { kind: 'permission', permissions: ['plan.manage'] },
  'PlansController.update': { kind: 'permission', permissions: ['plan.manage'] },
  'PlansController.stats': { kind: 'permission', permissions: ['plan.manage'] },
  'CounterCustomizationController.get': { kind: 'staff' },
  'CounterCustomizationController.save': { kind: 'staff' },
  'PlansController.archive': { kind: 'permission', permissions: ['plan.manage'] },
  'PlansController.unarchive': { kind: 'permission', permissions: ['plan.manage'] },
  'PlanTypesController.list': { kind: 'permission', permissions: ['plan.manage'] },
  'PlanTypesController.create': { kind: 'permission', permissions: ['plan.manage'] },
  'PlanTypesController.update': { kind: 'permission', permissions: ['plan.manage'] },
  'PlansController.setBranchPrice': { kind: 'permission', permissions: ['plan.manage'] },
  'PlansController.removeBranchPrice': { kind: 'permission', permissions: ['plan.manage'] },
  'SubscriptionsController.list': { kind: 'permission', permissions: ['member.read'] },
  'SubscriptionsController.stats': { kind: 'permission', permissions: ['member.read'] },
  'SubscriptionsController.sell': { kind: 'permission', permissions: ['subscription.sell'] },
  'SubscriptionsController.get': { kind: 'permission', permissions: ['member.finance.read'] },
  'SubscriptionsController.freeze': { kind: 'permission', permissions: ['subscription.freeze'] },
  'SubscriptionsController.unfreeze': { kind: 'permission', permissions: ['subscription.freeze'] },
  'SubscriptionsController.freezeRules': { kind: 'permission', permissions: ['subscription.freeze'] },
  'SubscriptionsController.transferRules': { kind: 'permission', permissions: ['subscription.transfer'] },
  'SubscriptionsController.transfer': { kind: 'permission', permissions: ['subscription.transfer'] },
  'SubscriptionsController.requestTransfer': { kind: 'permission', permissions: ['subscription.transfer'] },
  'SubscriptionsController.approveTransferRequest': { kind: 'staff' },
  'SubscriptionsController.rejectTransferRequest': { kind: 'staff' },
  'SubscriptionsController.cancelTransferRequest': { kind: 'staff' },
  // SUB-CANCEL-02: the step decides the permission, so the service checks it in the request's branch.
  'SubscriptionsController.requestCancel': { kind: 'permission', permissions: ['subscription.cancel'] },
  'SubscriptionsController.approveCancelRequest': { kind: 'staff' },
  'SubscriptionsController.rejectCancelRequest': { kind: 'staff' },
  'SubscriptionsController.withdrawCancelRequest': { kind: 'staff' },
  // APPROVALS-01: each request is filtered by the permission that decides it.
  'ApprovalsController.list': { kind: 'staff' },
  'SubscriptionsController.changeRules': { kind: 'permission', permissions: ['subscription.change'] },
  'SubscriptionsController.changeQuote': { kind: 'permission', permissions: ['subscription.change'] },
  'SubscriptionsController.change': { kind: 'permission', permissions: ['subscription.change'] },
  'SubscriptionsController.cancel': { kind: 'permission', permissions: ['subscription.cancel'] },
  'SubscriptionsController.cancelQuote': { kind: 'permission', permissions: ['subscription.cancel'] },
  'SubscriptionsController.expiring': { kind: 'permission', permissions: ['subscription.expiring.manage'] },
  'SubscriptionsController.saleQuote': { kind: 'permission', permissions: ['subscription.sell'] },
  'SubscriptionsController.renewalsSummary': { kind: 'permission', permissions: ['subscription.expiring.manage'] },
  'SubscriptionsController.instalmentsSummary': { kind: 'permission', permissions: ['member.finance.read'] },
  'SubscriptionsController.instalments': { kind: 'permission', permissions: ['member.finance.read'] },
  'SubscriptionsController.rescheduleInstalments': { kind: 'permission', permissions: ['subscription.instalment.reschedule'] },
  // TRN-TEAM-01.
  'TrainersDeskController.load': { kind: 'permission', permissions: ['subscription.edit', 'member.read'] },
  'TrainersDeskController.members': { kind: 'permission', permissions: ['subscription.edit', 'member.read'] },
  'TrainersDeskController.move': { kind: 'permission', permissions: ['subscription.edit', 'member.read'] },
  'TrainersDeskController.sessions': { kind: 'permission', permissions: ['subscription.edit', 'member.read'] },
  'TrainersDeskController.compare': { kind: 'permission', permissions: ['subscription.edit', 'member.read'] },
  'TrainerFileController.scheduleOf': { kind: 'staff' },
  'TrainerFileController.today': { kind: 'staff' },
  'TrainerFileController.hours': { kind: 'staff' },
  'TrainerFileController.missedList': { kind: 'staff' },
  'TrainerFileController.forMember': { kind: 'permission', permissions: ['member.read'] },
  'TrainerFileController.plan': { kind: 'staff' },
  'TrainerFileController.move': { kind: 'staff' },
  'TrainerFileController.cancel': { kind: 'staff' },
  'TrainerFileController.missed': { kind: 'staff' },
  'TrainerFileController.done': { kind: 'staff' },
  'TrainerFileController.reopen': { kind: 'permission', permissions: ['trainer.schedule.manage'] },
  'TrainerFileController.file': { kind: 'staff' },
  'TrainerFileController.report': { kind: 'staff' },
  'TrainerFileController.saveProfile': { kind: 'permission', permissions: ['trainer.profile.manage'] },
  'TrainerFileController.addCertificate': { kind: 'permission', permissions: ['trainer.profile.manage'] },
  'TrainerFileController.updateCertificate': { kind: 'permission', permissions: ['trainer.profile.manage'] },
  'TrainerFileController.removeCertificate': { kind: 'permission', permissions: ['trainer.profile.manage'] },
  'SubscriptionsController.edit': { kind: 'permission', permissions: ['subscription.edit'] },
  'SubscriptionsController.updateSeller': { kind: 'permission', permissions: ['subscription.seller.update'] },
  'SubscriptionsController.suspend': { kind: 'permission', permissions: ['subscription.activation'] },
  'SubscriptionsController.resume': { kind: 'permission', permissions: ['subscription.activation'] },
  // SMALL-01. Any staff member reads the ways of paying of their branch, and the how-to library.
  'MemberMergeController.duplicates': { kind: 'permission', permissions: ['member.merge'] },
  'MemberMergeController.dismiss': { kind: 'permission', permissions: ['member.merge'] },
  'MemberMergeController.preview': { kind: 'permission', permissions: ['member.merge'] },
  'MemberMergeController.merge': { kind: 'permission', permissions: ['member.merge'] },
  'MemberMergeController.overlaps': { kind: 'permission', permissions: ['member.read'] },
  'MemberMergeController.export': { kind: 'permission', permissions: ['member.export'] },
  'PaymentMethodsController.read': { kind: 'staff' },
  'PaymentMethodsController.set': { kind: 'permission', permissions: ['payment.methods.manage'] },
  'CouponsController.list': { kind: 'permission', permissions: ['coupon.manage'] },
  'CouponsController.create': { kind: 'permission', permissions: ['coupon.manage'] },
  'CouponsController.check': { kind: 'permission', permissions: ['subscription.sell'] },
  'CouponsController.update': { kind: 'permission', permissions: ['coupon.manage'] },
  'CouponsController.remove': { kind: 'permission', permissions: ['coupon.manage'] },
  'GuidesController.list': { kind: 'staff' },
  'GuidesController.create': { kind: 'permission', permissions: ['guide.manage'] },
  'GuidesController.update': { kind: 'permission', permissions: ['guide.manage'] },
  'GuidesController.remove': { kind: 'permission', permissions: ['guide.manage'] },
  'MembersController.search': { kind: 'permission', permissions: ['member.read'] },
  'MembersController.create': { kind: 'permission', permissions: ['member.write'] },
  'MembersController.get': { kind: 'permission', permissions: ['member.read'] },
  'MembersController.update': { kind: 'permission', permissions: ['member.write'] },
  'MembersController.transfer': { kind: 'permission', permissions: ['member.write'] },
  'MembersController.statement': { kind: 'permission', permissions: ['member.finance.read'] },
  'MembersController.photo': { kind: 'permission', permissions: ['member.read'] },
  'MembersController.setPhoto': { kind: 'permission', permissions: ['member.write'] },
  'MembersController.removePhoto': { kind: 'permission', permissions: ['member.write'] },
  'MemberPointsController.view': { kind: 'permission', permissions: ['member.read'] },
  'MemberPointsController.redeem': { kind: 'permission', permissions: ['member.points.redeem'] },
  'MemberPointsController.adjust': { kind: 'permission', permissions: ['member.points.adjust'] },
  'PointRatesController.list': { kind: 'permission', permissions: ['subscription.settings.manage'] },
  'PointRatesController.create': { kind: 'permission', permissions: ['subscription.settings.manage'] },
  'PointRatesController.update': { kind: 'permission', permissions: ['subscription.settings.manage'] },
  'PointRatesController.remove': { kind: 'permission', permissions: ['subscription.settings.manage'] },
  'LeadsController.list': { kind: 'permission', permissions: ['lead.manage'] },
  'LeadsController.create': { kind: 'permission', permissions: ['lead.manage'] },
  // LEADS-01.
  'LeadsController.board': { kind: 'permission', permissions: ['lead.manage'] },
  'LeadsController.calendar': { kind: 'permission', permissions: ['lead.manage'] },
  'LeadsController.funnel': { kind: 'permission', permissions: ['lead.manage'] },
  'LeadsController.sources': { kind: 'permission', permissions: ['lead.manage'] },
  'LeadsController.importLeads': { kind: 'permission', permissions: ['lead.manage', 'import.run'] },
  // LEADS-02: the service lets a person without lead.assign take a free lead or give back their own.
  'LeadsController.staff': { kind: 'permission', permissions: ['lead.manage'] },
  'LeadsController.assign': { kind: 'permission', permissions: ['lead.manage'] },
  'LeadsController.update': { kind: 'permission', permissions: ['lead.manage'] },
  'LeadsController.followUp': { kind: 'permission', permissions: ['lead.manage'] },
  'LeadsController.convert': { kind: 'permission', permissions: ['lead.manage', 'member.write'] },
  'LeadsController.inviteAllowance': { kind: 'permission', permissions: ['lead.manage', 'member.read'] },
  'LeadsController.inviteCard': { kind: 'permission', permissions: ['lead.manage'] },
  'LeadsController.requestOverride': { kind: 'permission', permissions: ['lead.manage'] },
  'LeadsController.approveOverride': { kind: 'permission', permissions: ['lead.invite.override'] },
  'LeadsController.rejectOverride': { kind: 'permission', permissions: ['lead.invite.override'] },
  'LeadsController.withdrawOverride': { kind: 'permission', permissions: ['lead.manage'] },
  'InviteRatingsController.page': { kind: 'public' },
  'InviteRatingsController.rate': { kind: 'public' },
  'CashSessionsController.list': { kind: 'permission', permissions: ['cash.session'] },
  'CashSessionsController.open': { kind: 'permission', permissions: ['cash.session'] },
  'CashSessionsController.close': { kind: 'permission', permissions: ['cash.session'] },
  'PaymentsController.collect': { kind: 'permission', permissions: ['payment.collect'] },
  'PaymentsController.list': { kind: 'permission', permissions: ['payment.collect'] },
  'PaymentsController.get': { kind: 'permission', permissions: ['payment.collect'] },
  'PaymentsController.allocate': { kind: 'permission', permissions: ['payment.allocate'] },
  'PaymentsController.refund': { kind: 'permission', permissions: ['payment.refund'] },
  'InvoicesController.list': { kind: 'permission', permissions: ['invoice.read'] },
  'InvoicesController.get': { kind: 'permission', permissions: ['invoice.read'] },
  'PaymentAllocationsController.reverse': { kind: 'permission', permissions: ['payment.allocate'] },
  // EXP-01.
  'ExpensesController.options': { kind: 'permission', permissions: ['expense.read'] },
  'ExpensesController.settings': { kind: 'permission', permissions: ['expense.settings.manage'] },
  'ExpensesController.updateSettings': { kind: 'permission', permissions: ['expense.settings.manage'] },
  'ExpensesController.categories': { kind: 'permission', permissions: ['expense.read'] },
  'ExpensesController.createCategory': { kind: 'permission', permissions: ['expense.settings.manage'] },
  'ExpensesController.updateCategory': { kind: 'permission', permissions: ['expense.settings.manage'] },
  'ExpensesController.accounts': { kind: 'permission', permissions: ['expense.settings.manage'] },
  'ExpensesController.list': { kind: 'permission', permissions: ['expense.read'] },
  'ExpensesController.record': { kind: 'permission', permissions: ['expense.read', 'expense.record'] },
  'ExpensesController.approve': { kind: 'permission', permissions: ['expense.approve'] },
  'ExpensesController.reject': { kind: 'permission', permissions: ['expense.approve'] },
  'ExpensesController.withdraw': { kind: 'permission', permissions: ['expense.record'] },
  'ExpensesController.reverse': { kind: 'permission', permissions: ['expense.reverse'] },
  // ACC-02.
  'AccountingController.overview': { kind: 'permission', permissions: ['accounting.read'] },
  'AccountingController.options': { kind: 'permission', permissions: ['accounting.read'] },
  'AccountingController.accounts': { kind: 'permission', permissions: ['accounting.read'] },
  'AccountingController.entries': { kind: 'permission', permissions: ['accounting.read'] },
  'AccountingController.entry': { kind: 'permission', permissions: ['accounting.read'] },
  'AccountingController.ledger': { kind: 'permission', permissions: ['accounting.read'] },
  'AccountingController.trialBalance': { kind: 'permission', permissions: ['accounting.read'] },
  'AccountingController.incomeStatement': { kind: 'permission', permissions: ['accounting.read'] },
  'AccountingController.balanceSheet': { kind: 'permission', permissions: ['accounting.read'] },
  'AccountingController.cashFlow': { kind: 'permission', permissions: ['accounting.read'] },
  'AccountingController.listJournals': { kind: 'permission', permissions: ['accounting.read'] },
  'AccountingController.listIncome': { kind: 'permission', permissions: ['accounting.read'] },
  'AccountingController.listMonths': { kind: 'permission', permissions: ['accounting.read'] },
  'AccountingController.settings': { kind: 'permission', permissions: ['accounting.settings.manage'] },
  'AccountingController.updateSettings': { kind: 'permission', permissions: ['accounting.settings.manage'] },
  'AccountingController.createAccount': { kind: 'permission', permissions: ['accounting.accounts.manage'] },
  'AccountingController.updateAccount': { kind: 'permission', permissions: ['accounting.accounts.manage'] },
  'AccountingController.createJournal': { kind: 'permission', permissions: ['accounting.read', 'accounting.journal.create'] },
  'AccountingController.approveJournal': { kind: 'permission', permissions: ['accounting.journal.approve'] },
  'AccountingController.rejectJournal': { kind: 'permission', permissions: ['accounting.journal.approve'] },
  'AccountingController.withdrawJournal': { kind: 'permission', permissions: ['accounting.journal.create'] },
  'AccountingController.reverseJournal': { kind: 'permission', permissions: ['accounting.journal.reverse'] },
  'AccountingController.recordIncome': { kind: 'permission', permissions: ['accounting.read', 'accounting.income.record'] },
  'AccountingController.reverseIncome': { kind: 'permission', permissions: ['accounting.income.reverse'] },
  'AccountingController.closeMonth': { kind: 'permission', permissions: ['accounting.read', 'accounting.month.close'] },
  'AccountingController.reopenMonth': { kind: 'permission', permissions: ['accounting.read', 'accounting.month.reopen'] },
  'BankController.options': { kind: 'permission', permissions: ['bank.read'] },
  'BankController.list': { kind: 'permission', permissions: ['bank.read'] },
  'BankController.get': { kind: 'permission', permissions: ['bank.read'] },
  'BankController.create': { kind: 'permission', permissions: ['bank.read', 'bank.reconcile'] },
  'BankController.update': { kind: 'permission', permissions: ['bank.read', 'bank.reconcile'] },
  'BankController.remove': { kind: 'permission', permissions: ['bank.reconcile'] },
  'BankController.addLines': { kind: 'permission', permissions: ['bank.read', 'bank.reconcile'] },
  'BankController.removeLine': { kind: 'permission', permissions: ['bank.read', 'bank.reconcile'] },
  'BankController.match': { kind: 'permission', permissions: ['bank.read', 'bank.reconcile'] },
  'BankController.unmatch': { kind: 'permission', permissions: ['bank.read', 'bank.reconcile'] },
  'BankController.autoMatch': { kind: 'permission', permissions: ['bank.read', 'bank.reconcile'] },
  'BankController.offset': { kind: 'permission', permissions: ['bank.read', 'bank.reconcile'] },
  'BankController.undoOffset': { kind: 'permission', permissions: ['bank.read', 'bank.reconcile'] },
  'BankController.close': { kind: 'permission', permissions: ['bank.read', 'bank.reconcile'] },
  'BankController.reopen': { kind: 'permission', permissions: ['bank.read', 'bank.reconcile'] },
  'AssetsController.list': { kind: 'permission', permissions: ['asset.read'] },
  'AssetsController.options': { kind: 'permission', permissions: ['asset.read'] },
  'AssetsController.expenses': { kind: 'permission', permissions: ['asset.manage', 'expense.read'] },
  'AssetsController.depreciation': { kind: 'permission', permissions: ['asset.read'] },
  'AssetsController.postDepreciation': { kind: 'permission', permissions: ['asset.read', 'asset.depreciate'] },
  'AssetsController.reverseDepreciation': { kind: 'permission', permissions: ['asset.depreciate'] },
  'AssetsController.get': { kind: 'permission', permissions: ['asset.read'] },
  'AssetsController.add': { kind: 'permission', permissions: ['asset.read', 'asset.manage'] },
  'AssetsController.update': { kind: 'permission', permissions: ['asset.manage'] },
  'AssetsController.remove': { kind: 'permission', permissions: ['asset.manage'] },
  'AssetsController.addMaintenance': { kind: 'permission', permissions: ['asset.read', 'asset.manage'] },
  'AssetsController.updateMaintenance': { kind: 'permission', permissions: ['asset.read', 'asset.manage'] },
  'AssetsController.dispose': { kind: 'permission', permissions: ['asset.dispose'] },
  'AssetsController.undoDisposal': { kind: 'permission', permissions: ['asset.dispose'] },
  'FinanceSettingsController.get': { kind: 'permission', permissions: ['finance.settings.manage'] },
  'FinanceSettingsController.update': { kind: 'permission', permissions: ['finance.settings.manage'] },
  'FinanceSettingsController.categories': { kind: 'permission', permissions: ['finance.settings.manage'] },
  'FinanceSettingsController.createCategory': { kind: 'permission', permissions: ['finance.settings.manage'] },
  'FinanceSettingsController.updateCategory': { kind: 'permission', permissions: ['finance.settings.manage'] },
  'BudgetsController.read': { kind: 'permission', permissions: ['budget.read'] },
  'BudgetsController.save': { kind: 'permission', permissions: ['budget.read', 'budget.manage'] },
  'BudgetsController.copy': { kind: 'permission', permissions: ['budget.read', 'budget.manage'] },
  'InvoiceTemplatesController.get': { kind: 'permission', permissions: ['invoice.read'] },
  'InvoiceTemplatesController.save': { kind: 'permission', permissions: ['invoice.template.manage'] },
  // TRN-SESS-01: the desk completes with service.booking.complete, a trainer their own with service.booking.own (in the service).
  'TrainerSessionsController.forMember': { kind: 'permission', permissions: ['member.read'] },
  'TrainerSessionsController.complete': { kind: 'staff' },
  'TrainerSessionsController.reverse': { kind: 'permission', permissions: ['service.reverse'] },
  'AttendanceController.checkIn': { kind: 'permission', permissions: ['checkin.record'] },
  'AttendanceController.list': { kind: 'permission', permissions: ['checkin.history.read'] },
  // SET-DEBT-06.
  'EntrySettingsController.get': { kind: 'permission', permissions: ['membership.policy.manage'] },
  'EntrySettingsController.update': { kind: 'permission', permissions: ['membership.policy.manage'] },
  'ReportsController.summary': { kind: 'permission', permissions: ['report.view'] },
  'ReportsController.monthly': { kind: 'permission', permissions: ['report.view'] },
  'ReportsController.expiring': { kind: 'permission', permissions: ['report.view'] },
  'ReportsController.debtors': { kind: 'permission', permissions: ['report.view'] },
  'ReportsController.trialBalance': { kind: 'permission', permissions: ['report.view'] },
  'ReasonsReportController.report': { kind: 'permission', permissions: ['report.reasons.view'] },
  // REP-LISTS-01: the sellers list also filters by report.sales.own and report.sales.all in the service.
  'ReportListsController.instalments': { kind: 'permission', permissions: ['report.view'] },
  'ReportListsController.absent': { kind: 'permission', permissions: ['report.view'] },
  'ReportListsController.refunds': { kind: 'permission', permissions: ['report.view'] },
  'ReportListsController.sellers': { kind: 'permission', permissions: ['report.view'] },
  'ReportListsController.subscriptions': { kind: 'permission', permissions: ['report.view'] },
  // DASH-LOOK-01: the card numbers are filtered per permission inside the service.
  'ReportsController.revenueGlance': { kind: 'permission', permissions: ['report.view'] },
  'DashboardCardsController.get': { kind: 'staff' },
  'AuditLogsController.list': { kind: 'permission', permissions: ['audit.read'] },
  'ImportsController.importMembers': { kind: 'permission', permissions: ['import.run'] },
  'OutboxDeadLettersController.list': { kind: 'permission', permissions: ['branch.manage'] },
  'OutboxDeadLettersController.replay': { kind: 'permission', permissions: ['branch.manage'] },
  'OutboxWorkersController.list': { kind: 'permission', permissions: ['branch.manage'] },
  'DashboardCustomizationController.getAccess': { kind: 'staff' },
  'BrandingController.get': { kind: 'staff' },
  'BrandingController.update': { kind: 'permission', permissions: ['branding.manage'] },
  'NotificationsController.list': { kind: 'staff' },
  'NotificationsController.settings': { kind: 'permission', permissions: ['role.manage'] },
  'NotificationsController.updateSettings': { kind: 'permission', permissions: ['role.manage'] },
  'NotificationsController.markRead': { kind: 'staff' },
  'NotificationsController.markAllRead': { kind: 'staff' },
  'DashboardCustomizationController.getSettings': { kind: 'permission', permissions: ['staff.manage'] },
  'DashboardCustomizationController.setSetting': { kind: 'permission', permissions: ['staff.manage'] },
  'DashboardCustomizationController.deleteSetting': { kind: 'permission', permissions: ['staff.manage'] },
  'RolesController.list': { kind: 'permission', permissions: ['role.manage'] },
  'RolesController.permissions': { kind: 'permission', permissions: ['role.manage'] },
  'RolesController.history': { kind: 'permission', permissions: ['role.manage'] },
  'RolesController.setPermissions': { kind: 'permission', permissions: ['role.manage'] },
  'RolesController.reset': { kind: 'permission', permissions: ['role.manage'] },
  'RolesController.create': { kind: 'permission', permissions: ['role.manage'] },
  'RolesController.clone': { kind: 'permission', permissions: ['role.manage'] },
  'RolesController.update': { kind: 'permission', permissions: ['role.manage'] },
  'RolesController.remove': { kind: 'permission', permissions: ['role.manage'] },
  'WhatsappTemplatesController.list': { kind: 'permission', permissions: ['whatsapp.template.manage'] },
  'WhatsappTemplatesController.placeholders': { kind: 'permission', permissions: ['whatsapp.template.manage'] },
  'WhatsappTemplatesController.create': { kind: 'permission', permissions: ['whatsapp.template.manage'] },
  'WhatsappTemplatesController.loadDefaults': { kind: 'permission', permissions: ['whatsapp.template.manage'] },
  'WhatsappTemplatesController.get': { kind: 'permission', permissions: ['whatsapp.template.manage'] },
  'WhatsappTemplatesController.update': { kind: 'permission', permissions: ['whatsapp.template.manage'] },
  'WhatsappTemplatesController.duplicate': { kind: 'permission', permissions: ['whatsapp.template.manage'] },
  'WhatsappTemplatesController.archive': { kind: 'permission', permissions: ['whatsapp.template.manage'] },
  'WhatsappTemplatesController.restore': { kind: 'permission', permissions: ['whatsapp.template.manage'] },
  'WhatsappSettingsController.get': { kind: 'permission', permissions: ['whatsapp.settings.manage'] },
  'WhatsappSettingsController.update': { kind: 'permission', permissions: ['whatsapp.settings.manage'] },
  'WhatsappAccountsController.list': { kind: 'permission', permissions: ['whatsapp.account.manage'] },
  'WhatsappAccountsController.create': { kind: 'permission', permissions: ['whatsapp.account.manage'] },
  'WhatsappAccountsController.update': { kind: 'permission', permissions: ['whatsapp.account.manage'] },
  'WhatsappAccountsController.startLink': { kind: 'permission', permissions: ['whatsapp.account.manage'] },
  'WhatsappAccountsController.linkState': { kind: 'permission', permissions: ['whatsapp.account.manage'] },
  'WhatsappAccountsController.unlink': { kind: 'permission', permissions: ['whatsapp.account.manage'] },
  'WhatsappAccountsController.archive': { kind: 'permission', permissions: ['whatsapp.account.manage'] },
  'WhatsappAccountsController.sendTest': { kind: 'permission', permissions: ['whatsapp.account.manage'] },
  'WhatsappConsentsController.get': { kind: 'permission', permissions: ['whatsapp.consent.manage'] },
  'WhatsappConsentsController.set': { kind: 'permission', permissions: ['whatsapp.consent.manage'] },
  'WhatsappMessagesController.list': { kind: 'permission', permissions: ['whatsapp.message.manage'] },
  'WhatsappMessagesController.create': { kind: 'permission', permissions: ['whatsapp.message.manage'] },
  'WhatsappMessagesController.release': { kind: 'permission', permissions: ['whatsapp.message.manage'] },
  'WhatsappMessagesController.cancel': { kind: 'permission', permissions: ['whatsapp.message.manage'] },
  'WhatsappInboxController.list': { kind: 'permission', permissions: ['whatsapp.inbox.read'] },
  'WhatsappInboxController.settings': { kind: 'permission', permissions: ['whatsapp.settings.manage'] },
  'WhatsappInboxController.saveSettings': { kind: 'permission', permissions: ['whatsapp.settings.manage'] },
  'WhatsappInboxController.thread': { kind: 'permission', permissions: ['whatsapp.inbox.read'] },
  'WhatsappInboxController.update': { kind: 'permission', permissions: ['whatsapp.inbox.reply'] },
  'WhatsappInboxController.reply': { kind: 'permission', permissions: ['whatsapp.inbox.reply'] },
  'WhatsappAutomationsController.list': { kind: 'permission', permissions: ['whatsapp.settings.manage'] },
  'WhatsappAutomationsController.update': { kind: 'permission', permissions: ['whatsapp.settings.manage'] },
  'EnrollmentsController.options': { kind: 'permission', permissions: ['member.write'] },
  'EnrollmentsController.quote': { kind: 'permission', permissions: ['member.write'] },
  'EnrollmentsController.create': { kind: 'permission', permissions: ['member.write'] },
  'EnrollmentsController.listDrafts': { kind: 'permission', permissions: ['member.write'] },
  'EnrollmentsController.createDraft': { kind: 'permission', permissions: ['member.write'] },
  'EnrollmentsController.getDraft': { kind: 'permission', permissions: ['member.write'] },
  'EnrollmentsController.updateDraft': { kind: 'permission', permissions: ['member.write'] },
  'EnrollmentsController.deleteDraft': { kind: 'permission', permissions: ['member.write'] },
  'SubscriptionSettingsController.get': { kind: 'permission', permissions: ['subscription.settings.manage'] },
  'SubscriptionSettingsController.update': { kind: 'permission', permissions: ['subscription.settings.manage'] },
  'SubscriptionSettingsController.setPlanChangeDays': { kind: 'permission', permissions: ['subscription.settings.manage'] },
  'FinancialReasonsController.get': { kind: 'staff' },
  'MemberCareController.followUps': { kind: 'permission', permissions: ['member.followup.manage'] },
  'MemberCareController.createFollowUp': { kind: 'permission', permissions: ['member.followup.manage'] },
  'MemberCareController.recordContact': { kind: 'permission', permissions: ['member.followup.manage'] },
  'MemberCareController.memberCode': { kind: 'permission', permissions: ['member.read'] },
  'MemberCareController.health': { kind: 'permission', permissions: ['member.health.read'] },
  'MemberCareController.saveHealth': { kind: 'permission', permissions: ['member.health.write'] },
  'MemberFollowUpsController.list': { kind: 'permission', permissions: ['member.followup.manage'] },
  'MemberFollowUpsController.update': { kind: 'permission', permissions: ['member.followup.manage'] },
  // SRV-01.
  'ServiceSettingsController.get': { kind: 'staff' },
  'ServiceSettingsController.update': { kind: 'permission', permissions: ['service.settings.manage'] },
  'ServiceCategoriesController.list': { kind: 'permission', permissions: ['service.read'] },
  'ServiceCategoriesController.create': { kind: 'permission', permissions: ['service.manage'] },
  'ServiceCategoriesController.update': { kind: 'permission', permissions: ['service.manage'] },
  'ServicesController.list': { kind: 'permission', permissions: ['service.read'] },
  'ServicesController.summary': { kind: 'permission', permissions: ['service.read'] },
  'ServicesController.get': { kind: 'permission', permissions: ['service.read'] },
  'ServicesController.create': { kind: 'permission', permissions: ['service.manage'] },
  'ServicesController.update': { kind: 'permission', permissions: ['service.manage'] },
  'ServicesController.setBranchPrice': { kind: 'permission', permissions: ['service.manage'] },
  'ServicesController.removeBranchPrice': { kind: 'permission', permissions: ['service.manage'] },
  'PlanServicesController.list': { kind: 'staff' },
  'PlanServicesController.set': { kind: 'permission', permissions: ['plan.manage'] },
  'ServiceUsesController.balances': { kind: 'permission', permissions: ['service.read'] },
  'ServiceUsesController.record': { kind: 'permission', permissions: ['service.redeem'] },
  'ServiceUsesController.reverse': { kind: 'permission', permissions: ['service.reverse'] },
  // SRV-02: list/get/counts/complete/cancel check read, own, complete, manage or refund inside the service.
  'ServiceBookingsController.list': { kind: 'staff' },
  'ServiceBookingsController.counts': { kind: 'staff' },
  'ServiceBookingsController.get': { kind: 'staff' },
  'ServiceBookingsController.complete': { kind: 'staff' },
  'ServiceBookingsController.cancel': { kind: 'staff' },
  'ServiceBookingsController.report': { kind: 'permission', permissions: ['report.view'] },
  'MemberBookingsController.services': { kind: 'member' },
  'MemberBookingsController.specialists': { kind: 'member' },
  'MemberBookingsController.availability': { kind: 'member' },
  'MemberBookingsController.list': { kind: 'member' },
  'MemberBookingsController.create': { kind: 'member' },
  'MemberBookingsController.cancel': { kind: 'member' },
  // FIT-PLANS-01: any of the four fitness permissions reads the library, and a member's own trainer writes their plans; the
  // services check both.
  'ExercisesController.list': { kind: 'staff' },
  'ExercisesController.create': { kind: 'permission', permissions: ['fitness.library.manage'] },
  'ExercisesController.update': { kind: 'permission', permissions: ['fitness.library.manage'] },
  'MealsController.list': { kind: 'staff' },
  'MealsController.create': { kind: 'permission', permissions: ['fitness.library.manage'] },
  'MealsController.update': { kind: 'permission', permissions: ['fitness.library.manage'] },
  'FitnessLibraryImportController.importLibrary': { kind: 'permission', permissions: ['fitness.library.manage', 'import.run'] },
  'FitnessTemplatesController.list': { kind: 'staff' },
  'FitnessTemplatesController.get': { kind: 'staff' },
  'FitnessTemplatesController.create': { kind: 'permission', permissions: ['fitness.library.manage'] },
  'FitnessTemplatesController.update': { kind: 'permission', permissions: ['fitness.library.manage'] },
  'FitnessPlansController.list': { kind: 'staff' },
  'FitnessPlansController.without': { kind: 'staff' },
  'FitnessPlansController.figures': { kind: 'staff' },
  'FitnessPlansController.get': { kind: 'staff' },
  'FitnessPlansController.create': { kind: 'staff' },
  'FitnessPlansController.update': { kind: 'staff' },
  'FitnessPlansController.end': { kind: 'staff' },
  'MemberFitnessPlansController.list': { kind: 'staff' },
  'PackageTemplatesController.get': { kind: 'staff' },
  'PackageTemplatesController.set': { kind: 'permission', permissions: ['plan.manage'] },
  'MemberAppFitnessController.list': { kind: 'member' },
  // CARE-01: who sees a case depends on who recorded it, who has it and whom it is about, so the service decides.
  'FeedbackController.list': { kind: 'staff' },
  'FeedbackController.figures': { kind: 'staff' },
  'FeedbackController.staff': { kind: 'staff' },
  'FeedbackController.get': { kind: 'staff' },
  'FeedbackController.create': { kind: 'permission', permissions: ['feedback.create'] },
  'FeedbackController.update': { kind: 'permission', permissions: ['feedback.manage'] },
  'FeedbackController.assign': { kind: 'permission', permissions: ['feedback.manage'] },
  'FeedbackController.note': { kind: 'staff' },
  'FeedbackController.setStatus': { kind: 'staff' },
  'FeedbackController.rate': { kind: 'staff' },
  'MemberFileFeedbackController.list': { kind: 'staff' },
  'MemberAppFeedbackController.list': { kind: 'member' },
  'MemberAppFeedbackController.create': { kind: 'member' },
  'MemberAppFeedbackController.rate': { kind: 'member' },
  // TASKS-01: what a person may do with a task depends on who wrote it and who has it, so the service decides.
  'TasksController.list': { kind: 'staff' },
  'TasksController.figures': { kind: 'staff' },
  'TasksController.staff': { kind: 'staff' },
  'TasksController.get': { kind: 'staff' },
  'TasksController.create': { kind: 'permission', permissions: ['task.create'] },
  'TasksController.update': { kind: 'staff' },
  'TasksController.assign': { kind: 'permission', permissions: ['task.manage'] },
  'TasksController.note': { kind: 'staff' },
  'TasksController.setStatus': { kind: 'staff' },
  'TasksController.tick': { kind: 'staff' },
  // SHIFT-SWAP-01: where only a staff account is asked, the service decides by whose shift or request it is.
  'ShiftRequestsController.list': { kind: 'staff' },
  'ShiftRequestsController.mine': { kind: 'permission', permissions: ['hr.requests.create'] },
  'ShiftRequestsController.colleagues': { kind: 'permission', permissions: ['hr.requests.create'] },
  'ShiftSwapsController.create': { kind: 'permission', permissions: ['hr.requests.create'] },
  'ShiftSwapsController.answer': { kind: 'permission', permissions: ['hr.requests.create'] },
  'ShiftSwapsController.approve': { kind: 'permission', permissions: ['hr.swaps.approve'] },
  'ShiftSwapsController.reject': { kind: 'permission', permissions: ['hr.swaps.approve'] },
  'ShiftSwapsController.cancel': { kind: 'staff' },
  'TimePermitsController.create': { kind: 'staff' },
  'TimePermitsController.approve': { kind: 'permission', permissions: ['hr.permits.approve'] },
  'TimePermitsController.reject': { kind: 'permission', permissions: ['hr.permits.approve'] },
  'TimePermitsController.cancel': { kind: 'staff' },
  // TARGETS-01: whoever reads gets their own target, or everybody's; the service decides.
  'TargetsController.month': { kind: 'staff' },
  'TargetsController.history': { kind: 'staff' },
  'TargetsController.set': { kind: 'permission', permissions: ['target.manage'] },
  'TargetsController.copy': { kind: 'permission', permissions: ['target.manage'] },
  // TRN-TARGETS-01: a trainer gets their own target, whoever reads everybody's; the service decides.
  'TrainerTargetsController.month': { kind: 'staff' },
  'TrainerTargetsController.history': { kind: 'staff' },
  'TrainerTargetsController.set': { kind: 'permission', permissions: ['trainer.target.manage'] },
  'TrainerTargetsController.copy': { kind: 'permission', permissions: ['trainer.target.manage'] },
  // SALES-TEAM-01: a seller gets their own month, whoever holds sales.team.read everybody's; the service decides.
  'SalesTeamController.team': { kind: 'staff' },
  'SalesTeamController.card': { kind: 'staff' },
  'SalesTeamController.options': { kind: 'permission', permissions: ['sales.team.handover'] },
  'SalesTeamController.handOver': { kind: 'permission', permissions: ['sales.team.handover'] },
  'SalesTeamController.list': { kind: 'permission', permissions: ['sales.team.handover'] },
  // FOLLOW-UP-01: whoever works on leads or members' follow-ups gets their own contacts and figures, or everybody's with
  // followup.log.view and followup.report.view; the service decides, and it checks who a run is started or stopped for.
  'FollowUpController.contacts': { kind: 'staff' },
  'FollowUpController.onTime': { kind: 'staff' },
  'FollowUpController.funnel': { kind: 'permission', permissions: ['followup.report.view'] },
  'FollowUpController.templates': { kind: 'staff' },
  'FollowUpController.createTemplate': { kind: 'permission', permissions: ['followup.template.manage'] },
  'FollowUpController.addStarterTemplates': { kind: 'permission', permissions: ['followup.template.manage'] },
  'FollowUpController.updateTemplate': { kind: 'permission', permissions: ['followup.template.manage'] },
  'FollowUpController.removeTemplate': { kind: 'permission', permissions: ['followup.template.manage'] },
  'FollowUpController.sequences': { kind: 'staff' },
  'FollowUpController.createSequence': { kind: 'permission', permissions: ['followup.settings.manage'] },
  'FollowUpController.updateSequence': { kind: 'permission', permissions: ['followup.settings.manage'] },
  'FollowUpController.removeSequence': { kind: 'permission', permissions: ['followup.settings.manage'] },
  'FollowUpController.runs': { kind: 'staff' },
  'FollowUpController.start': { kind: 'staff' },
  'FollowUpController.stop': { kind: 'staff' },
  'FollowUpController.settings': { kind: 'staff' },
  'FollowUpController.saveSettings': { kind: 'permission', permissions: ['followup.settings.manage'] },
  // COMM-01: whoever reads gets their own commissions, or everybody's; the service decides.
  'CommissionsController.month': { kind: 'staff' },
  'CommissionsController.detail': { kind: 'staff' },
  'CommissionsController.rates': { kind: 'permission', permissions: ['commission.manage'] },
  'CommissionsController.setRates': { kind: 'permission', permissions: ['commission.manage'] },
  // ADV-01: an employee asks for themselves; withdrawing is for whoever asked or recorded, which the service checks.
  'AdvancesController.mine': { kind: 'permission', permissions: ['advance.own'] },
  'AdvancesController.ask': { kind: 'permission', permissions: ['advance.own'] },
  'AdvancesController.options': { kind: 'permission', permissions: ['advance.read'] },
  'AdvancesController.people': { kind: 'permission', permissions: ['advance.record'] },
  'AdvancesController.settings': { kind: 'permission', permissions: ['advance.settings.manage'] },
  'AdvancesController.updateSettings': { kind: 'permission', permissions: ['advance.settings.manage'] },
  'AdvancesController.list': { kind: 'permission', permissions: ['advance.read'] },
  'AdvancesController.record': { kind: 'permission', permissions: ['advance.record'] },
  'AdvancesController.approve': { kind: 'permission', permissions: ['advance.approve'] },
  'AdvancesController.reject': { kind: 'permission', permissions: ['advance.approve'] },
  'AdvancesController.withdraw': { kind: 'staff' },
  'AdvancesController.pay': { kind: 'permission', permissions: ['advance.pay'] },
  'AdvancesController.giveBack': { kind: 'permission', permissions: ['advance.pay'] },
  // PAY-EXTRAS-01: the list of allowances is for whoever writes or approves them, which the service checks.
  'OvertimeController.mine': { kind: 'permission', permissions: ['overtime.own'] },
  'OvertimeController.settings': { kind: 'permission', permissions: ['pay.extras.manage'] },
  'OvertimeController.updateSettings': { kind: 'permission', permissions: ['pay.extras.manage'] },
  'OvertimeController.month': { kind: 'permission', permissions: ['overtime.approve'] },
  'OvertimeController.approve': { kind: 'permission', permissions: ['overtime.approve'] },
  'OvertimeController.reject': { kind: 'permission', permissions: ['overtime.approve'] },
  'OvertimeController.undo': { kind: 'permission', permissions: ['overtime.approve'] },
  'AllowancesController.list': { kind: 'staff' },
  'AllowancesController.people': { kind: 'permission', permissions: ['allowance.record'] },
  'AllowancesController.record': { kind: 'permission', permissions: ['allowance.record'] },
  'AllowancesController.approve': { kind: 'permission', permissions: ['allowance.approve'] },
  'AllowancesController.reject': { kind: 'permission', permissions: ['allowance.approve'] },
  'AllowancesController.withdraw': { kind: 'permission', permissions: ['allowance.record'] },
  'AllowancesController.stop': { kind: 'permission', permissions: ['allowance.approve'] },
  // REVIEWS-01: a reader, a writer and the employee each see something else of one review; the service decides.
  'ReviewsController.month': { kind: 'staff' },
  'ReviewsController.one': { kind: 'staff' },
  'ReviewsController.history': { kind: 'staff' },
  'ReviewsController.mine': { kind: 'permission', permissions: ['hr.reviews.own'] },
  'ReviewsController.ownById': { kind: 'permission', permissions: ['hr.reviews.own'] },
  'ReviewsController.listCriteria': { kind: 'staff' },
  'ReviewsController.setCriteria': { kind: 'permission', permissions: ['hr.reviews.criteria'] },
  'ReviewsController.save': { kind: 'permission', permissions: ['hr.reviews.write'] },
  'ReviewsController.reopen': { kind: 'permission', permissions: ['hr.reviews.write'] },
  'ReviewsController.acknowledge': { kind: 'permission', permissions: ['hr.reviews.own'] },
  'ReviewsController.remove': { kind: 'permission', permissions: ['hr.reviews.write'] },
  // POINTS-01: an employee gets their own points, whoever holds hr.points.read everybody's; the service decides.
  'PointsController.month': { kind: 'staff' },
  'PointsController.history': { kind: 'staff' },
  'PointsController.rules': { kind: 'permission', permissions: ['hr.points.rules'] },
  'PointsController.saveRules': { kind: 'permission', permissions: ['hr.points.rules'] },
  'PointsController.give': { kind: 'permission', permissions: ['hr.points.give'] },
  'PointsController.cancel': { kind: 'permission', permissions: ['hr.points.give'] },
  'ServiceSalesController.sellFreezeDays': { kind: 'permission', permissions: ['service.sell'] },
  'ServiceBookingsController.availability': { kind: 'permission', permissions: ['service.booking.manage'] },
  'ServiceBookingsController.create': { kind: 'permission', permissions: ['service.booking.manage'] },
  'ServiceBookingsController.confirm': { kind: 'permission', permissions: ['service.booking.manage'] },
  'ServiceBookingsController.pay': { kind: 'permission', permissions: ['service.booking.manage'] },
  'ServiceSpecialistsController.specialists': { kind: 'permission', permissions: ['service.read'] },
  'ServiceSpecialistsController.specialistIds': { kind: 'permission', permissions: ['service.read'] },
  'ServiceSpecialistsController.setSpecialists': { kind: 'permission', permissions: ['service.manage'] },
  'ServiceSpecialistsController.forMember': { kind: 'permission', permissions: ['service.booking.read'] },
};

type ControllerClass = { name: string; prototype: object };
type RouteHandler = (...args: never[]) => unknown;

function routesFor(controller: ControllerClass) {
  const prototype = controller.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(prototype)
    .filter((name) => name !== 'constructor' && typeof prototype[name] === 'function')
    .map((name) => ({ name, handler: prototype[name] as RouteHandler }))
    .filter(({ handler }) => Reflect.getMetadata(PATH_METADATA, handler) !== undefined);
}

const EXPECTED_ROLE_PERMISSIONS: Record<keyof typeof ROLE_PERMISSIONS, readonly string[]> = {
  OWNER: [...PERMISSIONS],
  BRANCH_MANAGER: [
    'staff.manage', 'staff.read', 'staff.create', 'staff.update', 'staff.password.reset', 'staff.status',
    'hr.teams.read', 'hr.teams.manage',
    'hr.shifts.read', 'hr.shifts.manage', 'hr.attendance.read', 'hr.attendance.record', 'hr.attendance.correct', 'hr.attendance.scan',
    'hr.leaves.read', 'hr.leaves.approve',
    'member.read', 'member.contact.read', 'member.finance.read', 'member.write', 'lead.manage', 'member.followup.manage', 'subscription.sell',
    'subscription.freeze', 'subscription.cancel', 'discount.apply', 'payment.collect',
    'subscription.edit', 'subscription.seller.update', 'subscription.activation', 'subscription.expiring.manage',
    'payment.refund', 'invoice.read', 'invoice.issue', 'credit_note.issue',
    'payment.allocate', 'cash.session', 'checkin.record', 'checkin.history.read', 'report.view', 'import.run', 'audit.read',
    'product.read', 'product.create', 'product.update', 'product.delete', 'category.manage', 'stock.read', 'stock.adjust',
    'pos.sell', 'pos.discount', 'pos.cancel', 'order.read', 'settings.view',
    'notify.subscriptions', 'notify.leads', 'notify.cash', 'notify.attendance', 'notify.followups', 'notify.stock', 'notify.leaves',
    'hr.hiring.read', 'hr.hiring.manage', 'hr.warnings.read', 'hr.warnings.manage', 'hr.training.read', 'hr.training.manage', 'hr.announcements.manage', 'notify.people',
    'fitness.library.manage', 'fitness.plan.read', 'fitness.plan.manage', 'trainer.schedule.manage', 'trainer.target.read', 'lead.assign',
    'followup.log.view', 'followup.report.view', 'sales.team.read', 'sales.team.handover',
    'feedback.create', 'feedback.read', 'feedback.manage', 'notify.feedback',
    'whatsapp.inbox.read', 'whatsapp.inbox.reply', 'notify.inbox',
    'task.create', 'task.read', 'task.manage', 'notify.tasks',
    'hr.requests.create', 'hr.swaps.approve', 'hr.permits.approve', 'notify.shifts',
    'target.own', 'notify.targets', 'commission.own',
    'advance.own', 'advance.read', 'advance.record', 'advance.pay', 'notify.advances',
    'overtime.own', 'overtime.approve', 'allowance.record', 'notify.overtime',
    'hr.reviews.own', 'hr.reviews.read', 'hr.reviews.write', 'notify.reviews',
    'hr.points.own', 'hr.points.read', 'hr.points.give',
    'notify.bookings',
    'service.read', 'service.manage', 'service.redeem', 'service.reverse', 'service.sell',
    'service.booking.read', 'service.booking.manage', 'service.booking.complete', 'service.booking.refund',
    'expense.read', 'expense.record',
    'stock.cost.read', 'stock.transfer', 'purchase.read', 'purchase.record', 'purchase.cancel', 'supplier.manage',
  ],
  RECEPTIONIST: [
    'member.read', 'member.contact.read', 'member.finance.read', 'member.write', 'lead.manage', 'member.followup.manage', 'subscription.expiring.manage', 'subscription.sell', 'subscription.freeze',
    'payment.collect', 'invoice.read', 'cash.session', 'checkin.record', 'checkin.history.read', 'hr.attendance.scan', 'product.read', 'stock.read', 'pos.sell', 'order.read',
    'notify.subscriptions', 'notify.leads', 'notify.cash', 'notify.followups', 'notify.stock', 'notify.bookings',
    'service.read', 'service.redeem', 'service.sell',
    'service.booking.read', 'service.booking.manage', 'service.booking.complete',
    'feedback.create', 'notify.feedback',
    'whatsapp.inbox.read', 'whatsapp.inbox.reply', 'notify.inbox',
    'task.create', 'notify.tasks', 'hr.requests.create', 'notify.shifts',
    'target.own', 'notify.targets', 'commission.own',
    'advance.own', 'notify.advances',
    'overtime.own', 'notify.overtime',
    'hr.reviews.own', 'notify.reviews', 'hr.points.own',
  ],
  ACCOUNTANT: [
    'member.read', 'member.finance.read', 'payment.collect', 'payment.refund', 'invoice.read', 'invoice.issue',
    'credit_note.issue', 'payment.allocate', 'cash.session', 'report.view', 'audit.read', 'product.read', 'stock.read', 'order.read', 'notify.cash', 'notify.stock', 'expense.read', 'expense.record',
    'stock.cost.read', 'purchase.read', 'purchase.record', 'supplier.manage',
    'task.create', 'notify.tasks', 'hr.requests.create', 'notify.shifts',
    'hr.reviews.own', 'notify.reviews', 'hr.points.own',
    'advance.own', 'notify.advances',
    'overtime.own', 'notify.overtime',
  ],
  TRAINER: ['member.read', 'service.booking.own', 'fitness.plan.own', 'feedback.create', 'notify.feedback', 'task.create', 'notify.tasks', 'hr.requests.create', 'notify.shifts', 'hr.reviews.own', 'notify.reviews', 'hr.points.own', 'trainer.schedule.own', 'trainer.target.own', 'notify.targets', 'commission.own', 'advance.own', 'notify.advances', 'overtime.own', 'notify.overtime'],
  KIOSK: ['checkin.record', 'hr.attendance.scan'],
};

describe('RBAC policy metadata', () => {
  it('keeps the permission catalogue and role assignments internally consistent', () => {
    for (const role of Object.keys(EXPECTED_ROLE_PERMISSIONS) as (keyof typeof ROLE_PERMISSIONS)[]) {
      expect([...ROLE_PERMISSIONS[role]].sort()).toEqual([...EXPECTED_ROLE_PERMISSIONS[role]].sort());
    }
    const known = new Set<string>(PERMISSIONS);
    for (const [role, permissions] of Object.entries(ROLE_PERMISSIONS)) {
      expect(new Set(permissions).size).toBe(permissions.length);
      for (const permission of permissions) expect(known.has(permission)).toBe(true);
      expect([...permissionsFor([role as keyof typeof ROLE_PERMISSIONS])]).toEqual(expect.arrayContaining(permissions));
    }
    expect([...permissionsFor(['OWNER'])].sort()).toEqual([...PERMISSIONS].sort());
    expect([...permissionsFor(['KIOSK'])]).toEqual(['checkin.record', 'hr.attendance.scan']);
    expect(permissionsFor(['KIOSK']).has('checkin.history.read')).toBe(false);
    expect([...permissionsFor(['TRAINER'])]).toEqual(['member.read', 'service.booking.own', 'fitness.plan.own', 'feedback.create', 'notify.feedback', 'task.create', 'notify.tasks', 'hr.requests.create', 'notify.shifts', 'hr.reviews.own', 'notify.reviews', 'hr.points.own', 'trainer.schedule.own', 'trainer.target.own', 'notify.targets', 'commission.own', 'advance.own', 'notify.advances', 'overtime.own', 'notify.overtime']);
    expect(permissionsFor(['TRAINER']).has('member.finance.read')).toBe(false);
    for (const role of ['OWNER', 'BRANCH_MANAGER', 'RECEPTIONIST', 'ACCOUNTANT'] as const) {
      expect(permissionsFor([role]).has('member.finance.read')).toBe(true);
    }
  });

  it('matches every registered controller route to its exact documented access policy', () => {
    const discovered: string[] = [];
    const mismatches: string[] = [];
    for (const controller of CONTROLLERS) {
      for (const { name, handler } of routesFor(controller)) {
        const key = controller.name + '.' + name;
        discovered.push(key);
        const expected = EXPECTED_ROUTE_POLICY[key];
        const isPublic = Reflect.getMetadata(IS_PUBLIC, handler) === true
          || Reflect.getMetadata(IS_PUBLIC, controller) === true;
        const isMember = Reflect.getMetadata(IS_MEMBER_ROUTE, handler) === true
          || Reflect.getMetadata(IS_MEMBER_ROUTE, controller) === true;
        const required = Reflect.getMetadata(REQUIRED_PERMISSIONS, handler)
          ?? Reflect.getMetadata(REQUIRED_PERMISSIONS, controller);
        const actualKind = isPublic ? 'public'
          : isMember ? 'member'
            : Array.isArray(required) && required.length > 0 ? 'permission'
              : 'staff';
        if (!expected || actualKind !== expected.kind) {
          mismatches.push(key + ': expected ' + (expected?.kind ?? 'documented policy') + ', got ' + actualKind);
          continue;
        }
        if (expected.kind === 'permission') {
          const actualPermissions = Array.isArray(required) ? [...required].sort() : [];
          const expectedPermissions = [...(expected.permissions ?? [])].sort();
          if (JSON.stringify(actualPermissions) !== JSON.stringify(expectedPermissions)) {
            mismatches.push(key + ': expected permissions ' + expectedPermissions.join(',') + ', got ' + actualPermissions.join(','));
          }
          for (const permission of actualPermissions) expect(PERMISSIONS).toContain(permission);
        }
      }
    }
    const missingRoutes = Object.keys(EXPECTED_ROUTE_POLICY).filter((key) => !discovered.includes(key));
    expect(discovered.length).toBeGreaterThan(50);
    expect(mismatches).toEqual([]);
    expect(missingRoutes).toEqual([]);
  });

  // Base scope (before the guard narrows it per route) is the union of assigned branches;
  // per-branch permission narrowing is covered in staff-scope.spec.ts and test/permissions-per-branch.e2e-spec.ts.
  it('builds the base branch scope as the union of assigned branches', () => {
    const manager = resolveStaffContext('manager-1', [
      { role: 'BRANCH_MANAGER', branchId: 'branch-a' },
      { role: 'ACCOUNTANT', branchId: 'branch-b' },
    ]);
    expect(manager.branchScope).toEqual({ kind: 'some', branchIds: ['branch-a', 'branch-b'] });
    expect(canAccessBranch(manager, 'branch-a')).toBe(true);
    expect(canAccessBranch(manager, 'branch-c')).toBe(false);
    expect(branchFilter(manager)).toEqual({ branchId: { in: ['branch-a', 'branch-b'] } });
    expect(scopedBranchIds(manager)).toEqual(['branch-a', 'branch-b']);
    expect(() => assertBranch(manager, 'branch-c')).toThrow('Branch is outside your scope');

    const owner = resolveStaffContext('owner-1', [{ role: 'OWNER', branchId: null }]);
    expect(owner.branchScope).toEqual({ kind: 'all' });
    expect(canAccessBranch(owner, 'branch-c')).toBe(true);
    expect(branchFilter(owner)).toEqual({});
    expect(scopedBranchIds(owner)).toBe('all');

    const globalAssignment = resolveStaffContext('global-1', [{ role: 'TRAINER', branchId: null }]);
    expect(globalAssignment.branchScope).toEqual({ kind: 'all' });
  });

  // SEC-RBAC-01 §5.1: every permission route declares how it uses its permissions, and the declaration
  // matches the permission levels. A BRANCH permission is used inside the narrowed branch scope; an ORG
  // permission only on an 'org' route; a MIXED permission on a 'mixed' route, whose service checks the
  // organization-wide half.
  it('declares a route scope on every permission route that matches the permission levels', () => {
    const mismatches: string[] = [];
    for (const controller of CONTROLLERS) {
      for (const { name, handler } of routesFor(controller)) {
        const required = (Reflect.getMetadata(REQUIRED_PERMISSIONS, handler)
          ?? Reflect.getMetadata(REQUIRED_PERMISSIONS, controller)) as Permission[] | undefined;
        if (!required || required.length === 0) continue;
        const scope = Reflect.getMetadata(ROUTE_SCOPE, handler) ?? Reflect.getMetadata(ROUTE_SCOPE, controller);
        const levels = new Set(required.map((p) => PERMISSION_LEVELS[p]));
        const expected = levels.has('ORG') ? 'org' : levels.has('MIXED') ? 'mixed' : 'branch';
        if (scope !== expected) mismatches.push(controller.name + '.' + name + ': expected ' + expected + ', got ' + String(scope));
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('requires lead conversion to carry both CRM and member-write permissions', () => {
    const permissions = Reflect.getMetadata(REQUIRED_PERMISSIONS, LeadsController.prototype.convert);
    expect(permissions).toEqual(['lead.manage', 'member.write']);
  });
});
