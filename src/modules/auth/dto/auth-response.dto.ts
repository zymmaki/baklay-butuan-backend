import { ApiProperty } from '@nestjs/swagger';
import { UserResponse } from '../../users/users.mapper';

export class AuthResponse {
  @ApiProperty({ example: 'eyJhbGciOi...' })
  access_token!: string;

  @ApiProperty({ type: () => UserResponse })
  user!: UserResponse;
}
