import { IsObject, IsOptional } from 'class-validator';

// UI-KIT-02. Each group is optional, so Settings can change one item at a time. The service checks every key and
// mode against the screen's registry.
export class UpdateScreenLayoutDto {
  @IsOptional() @IsObject() fields?: Record<string, unknown>;
  @IsOptional() @IsObject() buttons?: Record<string, unknown>;
  @IsOptional() @IsObject() columns?: Record<string, unknown>;
}
