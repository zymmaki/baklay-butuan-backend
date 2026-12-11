import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Length, Max, Min } from 'class-validator';
import { Trim } from '../../../common/decorators/trim.decorator';
import { IsMeaningfulText } from '../../../common/validators/is-meaningful-text.validator';

/**
 * Author and establishment come from the token and the URL, never the body
 * (undeclared fields are stripped). Checks R2 and R3 of SKILL.md section 7.3.
 */
export class CreateReviewDto {
  @ApiProperty({ minimum: 1, maximum: 5, example: 4 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiProperty({
    example: 'Good coffee, slow service',
    minLength: 3,
    maxLength: 150,
  })
  @Trim()
  @IsString()
  @Length(3, 150)
  @IsMeaningfulText({ minWords: 1 })
  review_title!: string;

  @ApiProperty({
    example: 'The iced latte was great but we waited twenty minutes for it.',
    minLength: 20,
    maxLength: 5000,
  })
  @Trim()
  @IsString()
  @Length(20, 5000)
  @IsMeaningfulText({ minWords: 4 })
  review_text!: string;
}
