import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsObject, IsOptional, IsUUID, Min } from 'class-validator';
import type { CapabilityScopeType } from './membership-policy-capabilities.catalog';
export class MembershipPolicyCapabilityScopeQueryDto{@IsEnum(['ORGANIZATION','BRANCH']) scopeType!:CapabilityScopeType;@IsOptional()@IsUUID() branchId?:string;}
export class UpdateMembershipPolicyCapabilitySettingDto{@IsEnum(['ORGANIZATION','BRANCH']) scopeType!:CapabilityScopeType;@IsOptional()@IsUUID() branchId?:string;@Type(()=>Number)@IsInt()@Min(0) expectedVersion!:number;@IsBoolean() enabled!:boolean;@IsObject() config!:Record<string,unknown>;}