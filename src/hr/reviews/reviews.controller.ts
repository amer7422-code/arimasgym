import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../../auth/decorators";
import type { StaffContext } from "../../auth/staff-scope";
import { ReviewCriteriaService } from "./review-criteria.service";
import {
  AcknowledgeReviewDto,
  ReviewHistoryQueryDto,
  ReviewMonthQueryDto,
  ReviewQueryDto,
  SaveReviewDto,
  SetReviewCriteriaDto,
} from "./reviews.dto";
import type {
  MyReviewsResponse,
  ReviewCriterion,
  ReviewDetail,
  ReviewHistoryResponse,
  ReviewMonthResponse,
} from "./reviews.response";
import { ReviewsService } from "./reviews.service";

// REVIEWS-01. Whoever writes reviews, whoever reads them and the employee each see something else of the same review: one
// permission on a route cannot say that, so the reading routes ask for a staff account and ReviewsService decides. A staff
// app needs only mine, mine/:id and acknowledge.
@Controller("hr/reviews")
export class ReviewsController {
  constructor(
    private readonly reviews: ReviewsService,
    private readonly criteria: ReviewCriteriaService,
  ) {}

  @Get()
  month(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ReviewMonthQueryDto,
  ): Promise<ReviewMonthResponse> {
    return this.reviews.month(actor, q);
  }

  @Get("one")
  one(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ReviewQueryDto,
  ): Promise<ReviewDetail> {
    return this.reviews.one(actor, q);
  }

  @Get("history")
  history(
    @CurrentStaff() actor: StaffContext,
    @Query() q: ReviewHistoryQueryDto,
  ): Promise<ReviewHistoryResponse> {
    return this.reviews.history(actor, q);
  }

  @Get("mine")
  @RequirePermission("hr.reviews.own", { scope: "branch" })
  mine(@CurrentStaff() actor: StaffContext): Promise<MyReviewsResponse> {
    return this.reviews.mine(actor);
  }

  @Get("mine/:id")
  @RequirePermission("hr.reviews.own", { scope: "branch" })
  ownById(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ReviewDetail> {
    return this.reviews.ownById(actor, id);
  }

  // The names of the items hold nothing about anybody.
  @Get("criteria")
  listCriteria(): Promise<ReviewCriterion[]> {
    return this.criteria.list();
  }

  @Put("criteria")
  @RequirePermission("hr.reviews.criteria", { scope: "org" })
  setCriteria(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: SetReviewCriteriaDto,
  ): Promise<ReviewCriterion[]> {
    return this.criteria.set(actor, dto);
  }

  @Put()
  @RequirePermission("hr.reviews.write", { scope: "branch" })
  save(
    @CurrentStaff() actor: StaffContext,
    @Body() dto: SaveReviewDto,
  ): Promise<ReviewDetail> {
    return this.reviews.save(actor, dto);
  }

  @Post(":id/reopen")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("hr.reviews.write", { scope: "branch" })
  reopen(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<ReviewDetail> {
    return this.reviews.reopen(actor, id);
  }

  @Post(":id/acknowledge")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("hr.reviews.own", { scope: "branch" })
  acknowledge(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AcknowledgeReviewDto,
  ): Promise<ReviewDetail> {
    return this.reviews.acknowledge(actor, id, dto);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission("hr.reviews.write", { scope: "branch" })
  remove(
    @CurrentStaff() actor: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.reviews.remove(actor, id);
  }
}
