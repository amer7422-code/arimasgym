import { Module } from "@nestjs/common";
import { GuidesController } from "./guides.controller";
import { GuidesService } from "./guides.service";

// SMALL-01: the library of how-to articles and video links. This module owns guides.
@Module({ controllers: [GuidesController], providers: [GuidesService] })
export class GuidesModule {}
