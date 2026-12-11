import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';
import { Trim } from '../../../common/decorators/trim.decorator';

// No length or format hints in errors (SKILL.md section 6.4).
export class LoginDto {
  @ApiProperty({ example: 'client@example.com' })
  @Trim({ lowercase: true })
  @IsString()
  @IsNotEmpty()
  email!: string;

  @ApiProperty({ example: 'correct-horse-battery' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  password!: string;
}
