import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { Trim } from '../../../common/decorators/trim.decorator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'Cafes', minLength: 1, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(1, 100)
  category_name!: string; // case-insensitive uniqueness is checked in the service

  @ApiPropertyOptional({
    example: 'Coffee shops and light meals',
    maxLength: 1000,
    nullable: true,
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;
}
