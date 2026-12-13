import { IsArray, IsBoolean, IsEmail, IsEnum, IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { UserRole } from '../user.entity';

export const SUPPORTED_LANGUAGES = ['ro', 'en', 'nl', 'de', 'fr', 'es', 'pl'] as const;

export class CreateUserDto {
  @IsEmail()
  email: string;

  // Length and character rules live in the password policy, so the client gets
  // one list of what is missing instead of a single generic message.
  @IsString()
  password: string;

  @IsString()
  @MinLength(2)
  name: string;

  @IsEnum(UserRole)
  role: UserRole;

  @IsOptional()
  @IsIn(SUPPORTED_LANGUAGES)
  language?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedPages?: string[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
