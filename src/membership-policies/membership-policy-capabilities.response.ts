import type { Prisma } from '@prisma/client';
import type { CapabilityEffectiveState,CapabilityScopeType } from './membership-policy-capabilities.catalog';
export interface CapabilitySettingVersionResponse{id:string;version:number;enabled:boolean;schemaVersion:number;config:Prisma.JsonValue;changedById:string;createdAt:string;}
export interface CapabilityResponse{id:string|null;key:string;title:string;description:string;scopeType:CapabilityScopeType;branchId:string|null;configured:boolean;enabled:boolean;schemaVersion:number;config:Prisma.JsonValue;currentVersion:number;effectiveState:CapabilityEffectiveState;reason:string;dependencies:string[];updatedAt:string|null;}
export interface CapabilityListResponse{items:CapabilityResponse[];}