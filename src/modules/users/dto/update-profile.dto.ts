import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { Trim } from '../../../common/decorators/trim.decorator';

// Email change is out of scope (SKILL.md section 6.4).
export class UpdateProfileDto {
  @ApiProperty({ example: 'Sample Client', minLength: 1, maxLength: 150 })
  @Trim()
  @IsString()
  @Length(1, 150)
  full_name!: string;
}
