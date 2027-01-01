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
} from "@nestjs/common";
import { CurrentStaff, RequirePermission } from "../auth/decorators";
import type { StaffContext } from "../auth/staff-scope";
import { CheckCouponDto, SaveCouponDto } from "./coupons.dto";
import type {
  CouponCheckResponse,
  CouponResponse,
  CouponsResponse,
} from "./coupons.response";
import { CouponsService } from "./coupons.service";

// SMALL-01. Coupons are the whole club's, so writing them is an organization-level right. Using one needs only the right to
// sell.
@Controller("coupons")
export class CouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  @RequirePermission("coupon.manage", { scope: "org" })
  list(): Promise<CouponsResponse> {
    return this.coupons.list();
  }

  @Post()
  @RequirePermission("coupon.manage", { scope: "org" })
  create(
    @CurrentStaff() staff: StaffContext,
    @Body() dto: SaveCouponDto,
  ): Promise<CouponResponse> {
    return this.coupons.create(staff, dto);
  }

  @Post("check")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("subscription.sell", { scope: "branch" })
  check(
    @CurrentStaff() staff: StaffContext,
    @Body() dto: CheckCouponDto,
  ): Promise<CouponCheckResponse> {
    return this.coupons.check(staff, dto);
  }

  @Put(":id")
  @RequirePermission("coupon.manage", { scope: "org" })
  update(
    @CurrentStaff() staff: StaffContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SaveCouponDto,
  ): Promise<CouponResponse> {
    return this.coupons.update(staff, id, dto);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission("coupon.manage", { scope: "org" })
  remove(@Param("id", ParseUUIDPipe) id: string): Promise<void> {
    return this.coupons.remove(id);
  }
}
