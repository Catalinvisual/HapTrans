import { BadRequestException, Injectable, ConflictException, ForbiddenException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, UserRole } from './user.entity';
import { Session } from '../auth/entities/session.entity';
import { Driver } from '../drivers/driver.entity';
import { CreateUserDto } from './dto/create-user.dto';
import {
  generatePolicyPassword,
  passwordPolicyApplies,
  passwordProblems,
  passwordState,
} from '../auth/password-policy';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private repo: Repository<User>,
    @InjectRepository(Session) private sessionsRepo: Repository<Session>,
    @InjectRepository(Driver) private driversRepo: Repository<Driver>,
  ) {}

  findAll() { return this.repo.find({ order: { createdAt: 'DESC' } }); }
  findOne(id: string) { return this.repo.findOne({ where: { id } }); }

  private assertPasswordPolicy(password: string, role: string | null | undefined) {
    if (!passwordPolicyApplies(role)) return;
    const problems = passwordProblems(password);
    if (problems.length > 0) {
      throw new BadRequestException({
        code: 'WEAK_PASSWORD',
        message: 'Parola nu respectă regulile de siguranță.',
        problems,
      });
    }
  }

  async create(dto: CreateUserDto) {
    const email = dto.email.trim().toLowerCase();
    const exists = await this.repo.findOne({ where: { email } });
    if (exists) {
      throw new ConflictException('Această adresă de email este deja folosită de alt utilizator.');
    }
    this.assertPasswordPolicy(dto.password, dto.role);
    const hashed = await bcrypt.hash(dto.password, 10);
    const user = this.repo.create({
      // Never rely on the live table default: an account saved without an id
      // cannot sign in (its token subject is null) and cannot be edited.
      id: crypto.randomUUID(),
      name: dto.name.trim(),
      email,
      password: hashed,
      role: dto.role,
      language: dto.language || 'ro',
      allowedPages: dto.allowedPages || [],
      isActive: dto.isActive !== false,
      // A password chosen by an administrator is temporary until the owner
      // opens the TMS and sets their own.
      passwordChangedAt: new Date(),
      mustChangePassword: true,
    });
    const saved = await this.repo.save(user);
    if (saved.role === UserRole.DRIVER) {
      await this.driversRepo.save(this.driversRepo.create({ id: crypto.randomUUID(), user: saved }));
    }
    return saved;
  }
  
  async findAdmin() {
    const admin = await this.repo.findOne({ where: { role: UserRole.ADMIN } });
    if (admin) return admin;
    const all = await this.repo.find();
    return all.find(u => u.companyLogoUrl) || all[0];
  }

  async getCompanySettingsCms() {
    try {
      const res = await this.repo.manager.query("SELECT \"value\" FROM website_cms WHERE \"key\" = 'company_settings'");
      if (res.length > 0 && res[0].value) {
        return JSON.parse(res[0].value);
      }
      return null;
    } catch (e) {
      return null;
    }
  }

  async findAnyUserLogo(): Promise<string | null> {
    try {
      const adminRes = await this.repo.manager.query("SELECT \"companyLogoUrl\" FROM users WHERE role = 'admin' AND \"companyLogoUrl\" IS NOT NULL AND \"companyLogoUrl\" != '' LIMIT 1");
      if (adminRes && adminRes.length > 0 && adminRes[0].companyLogoUrl) {
        return adminRes[0].companyLogoUrl;
      }
      const res = await this.repo.manager.query("SELECT \"companyLogoUrl\" FROM users WHERE \"companyLogoUrl\" IS NOT NULL AND \"companyLogoUrl\" != '' LIMIT 1");
      if (res && res.length > 0 && res[0].companyLogoUrl) {
        return res[0].companyLogoUrl;
      }
      const cmsRes = await this.repo.manager.query("SELECT \"value\" FROM website_cms WHERE \"key\" IN ('logo', 'company_logo', 'site_logo') AND \"value\" != '' LIMIT 1");
      if (cmsRes && cmsRes.length > 0 && cmsRes[0].value) {
        return cmsRes[0].value;
      }
      return null;
    } catch (e) {
      return null;
    }
  }

  async update(id: string, dto: any, selfChange = false) {
    if (dto.password) {
      const target = await this.repo.findOne({ where: { id } });
      this.assertPasswordPolicy(dto.password, target?.role);
      dto.password = await bcrypt.hash(dto.password, 10);
      // The 90 days restart on every choice of password. A password typed by an
      // administrator is temporary; a user changing their own is not.
      dto.passwordChangedAt = new Date();
      dto.mustChangePassword = !selfChange;
    }
    try {
      const saved = await this.repo.save({ id, ...dto });
      // Administrative revocation: deactivating an account or resetting its
      // password ends every existing driver session immediately.
      if (dto.isActive === false) {
        await this.revokeSessions(id, 'Account deactivated');
      } else if (dto.password) {
        await this.revokeSessions(id, 'Password changed by administrator');
      }
      return saved;
    } catch (error: any) {
      if (error.code === '23505' || error.message?.includes('UNIQUE constraint failed')) {
        throw new ConflictException('Această adresă de email este deja folosită de alt utilizator.');
      }
      throw new InternalServerErrorException('Eroare la salvarea datelor.');
    }
  }
  
  remove(id: string) { return this.repo.delete(id); }

  /**
   * Administrator issues a temporary password for a locked-out colleague.
   * The password always satisfies the policy, the owner must replace it at the
   * first sign-in, and every open session is closed.
   */
  async resetPassword(id: string) {
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('Utilizatorul nu a fost găsit.');
    if (user.role === UserRole.ADMIN) {
      throw new ForbiddenException('Parola contului admin nu se regenerează din această pagină.');
    }
    const password = generatePolicyPassword();
    const passwordChangedAt = new Date();
    await this.repo.save({
      id,
      password: await bcrypt.hash(password, 10),
      passwordChangedAt,
      mustChangePassword: true,
    } as any);
    await this.revokeSessions(id, 'Password reset by administrator');
    return {
      password,
      ...passwordState({ ...user, passwordChangedAt, mustChangePassword: true }),
    };
  }

  /** Ends every active session for a user, e.g. a driver who must sign in again. */
  async revokeUserSessions(userId: string) {
    const user = await this.repo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Utilizatorul nu a fost găsit.');
    await this.revokeSessions(userId, 'Revoked by administrator');
    return { success: true };
  }

  private async revokeSessions(userId: string, reason: string) {
    try {
      await this.sessionsRepo.createQueryBuilder()
        .update(Session)
        .set({ revokedAt: new Date(), revokedReason: reason })
        .where('userId = :userId AND revokedAt IS NULL', { userId })
        .execute();
    } catch {
      // The user update must not fail because the session table is unavailable.
    }
  }
}
