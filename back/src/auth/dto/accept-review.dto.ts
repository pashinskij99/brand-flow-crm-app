import { IsString, IsNotEmpty } from 'class-validator';

export class AcceptReviewDto {
  @IsString()
  @IsNotEmpty()
  invitationTokenHash: string;
}
