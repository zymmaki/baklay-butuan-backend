import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { Trim } from '../../../common/decorators/trim.decorator';

/**
 * The owner is always the token user, and cover_photo is set only by the
 * upload route: neither is declared here, so ValidationPipe strips them.
 */
export class CreateEstablishmentDto {
  @ApiProperty({ example: 3, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  category_id!: number; // must exist (404), checked in the service

  @ApiProperty({ example: 'Sample Cafe', minLength: 1, maxLength: 200 })
  @Trim()
  @IsString()
  @Length(1, 200)
  establishment_name!: string;

  @ApiPropertyOptional({ maxLength: 2000, nullable: true })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiProperty({
    example: 'Sample address, Butuan City',
    minLength: 1,
    maxLength: 255,
  })
  @Trim()
  @IsString()
  @Length(1, 255)
  address!: string;

  @ApiPropertyOptional({
    example: '+63 900 000 0000',
    pattern: '^[0-9+()\\-\\s]{7,30}$',
    nullable: true,
  })
  @Trim()
  @IsOptional()
  @IsString()
  @Matches(/^[0-9+()\-\s]{7,30}$/, {
    message:
      'contact_number must be 7 to 30 digits, spaces, or the characters + ( ) -',
  })
  contact_number?: string | null;

  @ApiPropertyOptional({
    example: 'Mon to Sat, 8 AM to 8 PM',
    maxLength: 255,
    nullable: true,
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  opening_hours?: string | null;
}
