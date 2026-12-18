import { IsString, IsNotEmpty } from 'class-validator';

export class PreviewInvitationDto {
  @IsString()
  @IsNotEmpty()
  token: string;
}
