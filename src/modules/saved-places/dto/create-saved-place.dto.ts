import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, Min } from 'class-validator';

export class CreateSavedPlaceDto {
  @ApiProperty({ example: 12, minimum: 1 })
  @IsInt()
  @Min(1)
  establishment_id!: number;

  @ApiPropertyOptional({
    default: false,
    description: 'true records a past visit (sets visited_at to now)',
  })
  @IsOptional()
  @IsBoolean()
  visited?: boolean;
}
