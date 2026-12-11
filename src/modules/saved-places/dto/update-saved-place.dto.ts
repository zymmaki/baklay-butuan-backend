import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class UpdateSavedPlaceDto {
  @ApiProperty({
    example: true,
    description:
      'true marks the place visited (keeps an existing visited_at); false clears visited_at',
  })
  @IsBoolean()
  visited!: boolean;
}
