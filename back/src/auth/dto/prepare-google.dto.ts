import { IsString, IsNotEmpty } from 'class-validator';

export class PrepareGoogleDto {
  @IsString()
  @IsNotEmpty()
  token: string;
}
