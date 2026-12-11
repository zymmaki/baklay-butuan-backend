import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { Trim } from '../../../common/decorators/trim.decorator';
import { UserRole } from '../../../generated/prisma/enums';

export class RegisterDto {
  @ApiProperty({ example: 'Sample Client', minLength: 1, maxLength: 150 })
  @Trim()
  @IsString()
  @Length(1, 150)
  full_name!: string;

  @ApiProperty({ example: 'client@example.com', maxLength: 255 })
  @Trim({ lowercase: true })
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({
    example: 'correct-horse-battery',
    minLength: 8,
    maxLength: 72,
  })
  @Trim()
  @IsString()
  @Length(8, 72) // bcrypt ignores bytes past 72
  password!: string;

  @ApiPropertyOptional({
    enum: [UserRole.client, UserRole.establishment],
    default: UserRole.client,
  })
  @IsOptional()
  @IsIn([UserRole.client, UserRole.establishment]) // 'admin' is not a role value
  role?: UserRole;
}
