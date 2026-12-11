import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { Trim } from '../../../common/decorators/trim.decorator';

// Passwords are trimmed like RegisterDto and LoginDto, so the same typed
// value always matches the stored hash.
export class ChangePasswordDto {
  @ApiProperty({
    example: 'correct-horse-battery',
    minLength: 1,
    maxLength: 72,
  })
  @Trim()
  @IsString()
  @Length(1, 72)
  current_password!: string;

  @ApiProperty({ example: 'new-horse-battery', minLength: 8, maxLength: 72 })
  @Trim()
  @IsString()
  @Length(8, 72) // bcrypt ignores bytes past 72
  new_password!: string;
}
