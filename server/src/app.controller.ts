import { EntityManager } from 'typeorm';
import { Controller, Get, UseGuards, Post, Body, Req } from '@nestjs/common';
import { AppService } from './app.service';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { v2 as cloudinary } from 'cloudinary';
import { UsersService } from './users/users.service';
import { RoutingService } from './routing/routing.service';
import { averageFleetCostPerKm } from './pricing/fleet-cost';
import { PricingService } from './pricing/pricing.service';
import { PricingRulesService } from './pricing/pricing-rules.service';
import { toPublicQuote, toPublicTariffSettings } from './pricing/public-quote';
import * as fs from 'fs';
import * as path from 'path';

@Controller()
export class AppController {
  constructor(
    private readonly em: EntityManager,
    private readonly appService: AppService,
    private readonly usersService: UsersService,
    private readonly routingService: RoutingService,
    private readonly pricingService: PricingService,
    private readonly pricingRules: PricingRulesService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Post('settings/logo')
  @UseGuards(JwtAuthGuard)
  async saveLogo(@Body() body: { logo: string }) {
    if (body.logo) {
      // 0. Persist the exact uploaded logo (data-URI) in website_cms so report
      // exports always embed the exact company logo regardless of Cloudinary /
      // filesystem availability.
      try {
        const existing = await this.em.query('SELECT * FROM website_cms WHERE "key" = \'report_logo\'');
        if (existing.length > 0) {
          await this.em.query('UPDATE website_cms SET "value" = $1 WHERE "key" = \'report_logo\'', [body.logo]);
        } else {
          await this.em.query('INSERT INTO website_cms ("key", "value") VALUES (\'report_logo\', $1)', [body.logo]);
        }
      } catch (reportLogoErr) {
        console.error('Failed to save report_logo to website_cms', reportLogoErr);
      }

      // 1. Salvare automata in web/public/email-logo.png (pentru medii locale sau VPS unde server si web impartasesc sistemul de fisiere)
      try {
        const matches = body.logo.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
        if (matches && matches.length === 3) {
          const buffer = Buffer.from(matches[2], 'base64');
          // Incercam ambele rute posibile (pornind de la process.cwd() sau __dirname) spre web/public
          const possiblePaths = [
            path.join(process.cwd(), '..', 'web', 'public', 'email-logo.png'),
            path.join(__dirname, '..', '..', '..', 'web', 'public', 'email-logo.png'),
            path.join(process.cwd(), 'web', 'public', 'email-logo.png'),
          ];
          for (const targetPath of possiblePaths) {
            const dir = path.dirname(targetPath);
            if (fs.existsSync(dir)) {
              fs.writeFileSync(targetPath, buffer);
              console.log(`Logo salvat automat cu succes in: ${targetPath}`);
              break;
            }
          }
        }
      } catch (localErr) {
        console.error('Failed to save logo locally to web/public', localErr);
      }

      // 2. Salvare in Cloudinary (pentru baze de date, setari si generare facturi)
      try {
        cloudinary.config({
          cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
          api_key: process.env.CLOUDINARY_API_KEY,
          api_secret: process.env.CLOUDINARY_API_SECRET,
        });
        const result = await cloudinary.uploader.upload(body.logo, {
          folder: 'hapcargo_settings',
          public_id: 'company_logo_' + Date.now(),
          overwrite: true,
        });
        
        try {
          const users = await this.usersService.findAll();
          for (const u of users) {
            await this.usersService.update(u.id, { companyLogoUrl: result.secure_url } as any);
          }
        } catch (dbErr) {
          console.error('Failed to save logo URL to users', dbErr);
        }

        return { success: true, url: result.secure_url };
      } catch (e) {
        console.error('Failed to save logo to cloudinary', e);
      }
    }
    return { success: true };
  }

  @Get('public/stats')
  async getPublicStats() {
    try {
      const trucks = await this.em.query('SELECT COUNT(*) as count FROM trucks');
      const trips = await this.em.query('SELECT COUNT(*) as count FROM trips');
      const clients = await this.em.query('SELECT COUNT(*) as count FROM clients');
      const cms = await this.em.query("SELECT value FROM website_cms WHERE key = 'countries'");
      let countriesCount = 24;
      if (cms.length > 0 && cms[0].value) {
        const c = cms[0].value;
        countriesCount = c.split(',').filter((x: string) => x.trim().length > 0).length;
      }

      
      return {
        trucks: parseInt(trucks[0].count, 10),
        trips: parseInt(trips[0].count, 10),
        clients: parseInt(clients[0].count, 10),
        countries: countriesCount,
      };
    } catch {
      // Never return raw error text (it can contain SQL/schema details) on a
      // public endpoint.
      return {};
    }
  }



  /** Row key of a company's settings; the default company keeps the legacy key. */
  private companySettingsKey(companyId: string | null): string {
    return companyId ? `company_settings_${companyId}` : 'company_settings';
  }

  @Post('settings/company')
  @UseGuards(JwtAuthGuard)
  async saveCompanySettings(@Body() body: any, @Req() req: any) {
    try {
      // Settings and logo belong to the caller's company: saving one company
      // never changes another company's offer document.
      const companyId: string | null = req?.user?.companyId ?? null;
      const key = this.companySettingsKey(companyId);
      const jsonStr = JSON.stringify(body);
      const existing = await this.em.query('SELECT * FROM website_cms WHERE \"key\" = $1', [key]);
      if (existing.length > 0) {
        await this.em.query('UPDATE website_cms SET \"value\" = $1 WHERE \"key\" = $2', [jsonStr, key]);
      } else {
        await this.em.query('INSERT INTO website_cms (\"key\", \"value\") VALUES ($1, $2)', [key, jsonStr]);
      }
      if (body.logo && typeof body.logo === 'string' && body.logo.startsWith('http')) {
        try {
          if (companyId) {
            await this.em.query('UPDATE users SET \"companyLogoUrl\" = $1 WHERE \"companyId\" = $2::uuid', [body.logo, companyId]);
            // website_cms has no unique constraint on "key", so an upsert must
            // be an update followed by an insert when no row matched.
            const logoKey = `logo_${companyId}`;
            const changed = await this.em.query('UPDATE website_cms SET \"value\" = $1 WHERE \"key\" = $2 RETURNING \"key\"', [body.logo, logoKey]);
            if (!Array.isArray(changed) || changed.length === 0) {
              await this.em.query('INSERT INTO website_cms (\"key\", \"value\") VALUES ($1, $2)', [logoKey, body.logo]);
            }
          } else {
            await this.em.query('UPDATE users SET \"companyLogoUrl\" = $1', [body.logo]);
            await this.em.query('UPDATE website_cms SET \"value\" = $1 WHERE \"key\" IN (\'logo\', \'company_logo\', \'site_logo\')', [body.logo]);
          }
        } catch (dbErr) {
          console.error('Failed to update logo in users and website_cms', dbErr);
        }
      }
      return { success: true };
    } catch (e) {
      console.error('Failed to save company settings', e);
      return { success: false };
    }
  }

  @Get('settings/company')
  @UseGuards(JwtAuthGuard)
  async getOwnCompanySettings(@Req() req: any) {
    try {
      const key = this.companySettingsKey(req?.user?.companyId ?? null);
      const res = await this.em.query('SELECT \"value\" FROM website_cms WHERE \"key\" = $1', [key]);
      if (res.length > 0 && res[0].value) {
        const raw = res[0].value;
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
      }
      return {};
    } catch {
      return {};
    }
  }

  @Get('public/company-settings')
  async getCompanySettings() {
    try {
      const res = await this.em.query('SELECT \"value\" FROM website_cms WHERE \"key\" = \'company_settings\'');
      if (res.length > 0 && res[0].value) {
        const raw = res[0].value;
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
      }
      return {};
    } catch {
      // Never return raw error text (it can contain SQL/schema details) on a
      // public endpoint.
      return {};
    }
  }

  @Post('settings/tariffs')
  @UseGuards(JwtAuthGuard)
  async saveTariffSettings(@Body() body: any) {
    try {
      const jsonStr = JSON.stringify(body);
      const existing = await this.em.query('SELECT * FROM website_cms WHERE \"key\" = \'tariff_settings\'');
      if (existing.length > 0) {
        await this.em.query('UPDATE website_cms SET \"value\" = $1 WHERE \"key\" = \'tariff_settings\'', [jsonStr]);
      } else {
        await this.em.query('INSERT INTO website_cms (\"key\", \"value\") VALUES (\'tariff_settings\', $1)', [jsonStr]);
      }
      return { success: true };
    } catch (e) {
      console.error('Failed to save tariff settings', e);
      return { success: false, error: e.toString() };
    }
  }

  @Get('public/tariff-settings')
  async getTariffSettings() {
    try {
      // Resolved from the dated rules (or the stored legacy JSON as a fallback),
      // so there is exactly one source of tariff values — and only the
      // customer-facing ones leave the server (no margin, no cost floor).
      return toPublicTariffSettings(await this.pricingRules.settingsFor());
    } catch {
      // Never return raw error text (it can contain SQL/schema details) on a
      // public endpoint.
      return {};
    }
  }

  /** Prices one trip from the rules in force today, with their version. */
  private async priceWithRules(distanceKm: number, body: any, companyId: string | null = null) {
    // A signed-in dispatcher is priced with their own company's rules; the
    // anonymous website keeps the default rules.
    const resolved = await this.pricingRules.resolve(undefined, companyId);
    if (resolved.missingRequired.length) {
      return {
        success: false,
        error: 'pricing_rules_incomplete',
        missingRules: resolved.missingRequired,
      };
    }
    const fleetCostPerKm = await averageFleetCostPerKm(this.em as any);
    return this.pricingService.computeQuote(resolved.settings, distanceKm, body, fleetCostPerKm, {
      version: resolved.version,
      source: resolved.source,
      disabled: resolved.disabled,
      unconfigured: resolved.unconfigured,
    });
  }

  /**
   * Public projection of a price: the engine result is reduced to what a client
   * may see (price, range, customer-facing services) before it is returned.
   * The internal cost, margin, floors and rule version stay server-side.
   */
  private async publicPriceWithRules(distanceKm: number, body: any) {
    const full = await this.priceWithRules(distanceKm, body);
    if (!full?.success) {
      // Never expose which rule is missing to an anonymous caller.
      return { success: false, error: 'pricing_unavailable' };
    }
    return toPublicQuote(full, null, 'vat_not_determined');
  }

  @Post('public/calculate-quote')
  async calculateQuote(@Body() body: {
    distanceKm?: number;
    from?: string;
    to?: string;
    weightKg?: number;
    pallets?: number;
    adr?: boolean;
    adrSurcharge?: boolean;
    frigo?: boolean;
    frigoSurcharge?: boolean;
    urgent?: boolean;
    urgentSurcharge?: boolean;
    tailLift?: boolean;
    tailLiftSurcharge?: boolean;
    nightSurcharge?: boolean;
    weekendSurcharge?: boolean;
    holidaySurcharge?: boolean;
  }) {
    try {
      const from = body.from?.trim();
      const to = body.to?.trim();
      if (!from || !to) {
        return {
          success: false,
          error: 'origin_and_destination_required',
          message: 'Adresa de preluare și adresa de livrare sunt obligatorii pentru calculul ofertei.'
        };
      }

      let dist = body.distanceKm || 500;
      
      // Calculate real distance if origin and destination are provided
      try {
        const geoFrom = await this.routingService.geocode(from);
        const geoTo = await this.routingService.geocode(to);
        if (geoFrom && geoTo) {
          const route = await this.routingService.calculateRoute(geoFrom.lat, geoFrom.lng, geoTo.lat, geoTo.lng);
          if (route && route.distanceKm) {
            dist = Math.round(route.distanceKm);
          }
        }
      } catch (err) {
        console.error('Error calculating real distance in calculate-quote:', err);
      }

      return this.publicPriceWithRules(dist, body);
    } catch {
      // Generic error only: a stack trace or driver message would leak schema
      // details to an anonymous caller.
      return { success: false, error: 'quote_failed' };
    }
  }

  /**
   * Price for an already-known distance. The public website and the TMS both
   * call this pricing engine, so a dispatcher and a client see the same price.
   */
  @Post('pricing/quote')
  @UseGuards(JwtAuthGuard)
  async quotePrice(@Body() body: any, @Req() req: any) {
    const distanceKm = Number(body?.distanceKm);
    if (!(distanceKm > 0)) {
      return { success: false, error: 'distanceKm' };
    }
    return this.priceWithRules(distanceKm, body, req?.user?.companyId ?? null);
  }

  /**
   * Average configured all-in cost per kilometre of the fleet. The same value
   * `truckCostProfile` uses in the cost model, so the public tariff can never
   * quote below the fleet's own cost. `null` when no truck has a configured
   * rate — then only the tariff applies (never an invented default).
   */
}
