import { Module } from "@nestjs/common";
import { CouponsController } from "./coupons.controller";
import { CouponsService } from "./coupons.service";

// SMALL-01: coupons. This module owns coupons; the sale itself takes one through coupon.store.
@Module({ controllers: [CouponsController], providers: [CouponsService] })
export class OffersModule {}
