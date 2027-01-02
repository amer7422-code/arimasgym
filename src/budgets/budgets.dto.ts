import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsUUID,
  Matches,
  ValidateNested,
} from "class-validator";
import { MONEY_PATTERN } from "../common/money";

const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;

export class ReadBudgetsDto {
  @IsUUID() branchId!: string;
  /** Left out, the running month of the branch. */
  @IsOptional()
  @Matches(MONTH, { message: "month must be YYYY-MM" })
  month?: string;
}

export class BudgetMonthDto {
  @IsUUID() branchId!: string;
  @Matches(MONTH, { message: "month must be YYYY-MM" }) month!: string;
}

export class BudgetItemDto {
  @IsUUID() categoryId!: string;
  /** Null or zero takes the budget of this category away. */
  @IsOptional()
  @Matches(MONEY_PATTERN, { message: "amount looks like 1500.00" })
  amount?: string | null;
}

export class SaveBudgetsDto extends BudgetMonthDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique((item: BudgetItemDto) => item.categoryId)
  @ValidateNested({ each: true })
  @Type(() => BudgetItemDto)
  items!: BudgetItemDto[];
}

/** Copies a month's budgets to others. What is already written there stays. */
export class CopyBudgetsDto extends BudgetMonthDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @ArrayUnique()
  @Matches(MONTH, { each: true, message: "to holds months as YYYY-MM" })
  to!: string[];
}
