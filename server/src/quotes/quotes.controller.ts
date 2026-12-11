import { Controller, Get, Post, Put, Delete, Body, Patch, Param, Res, Req, UseGuards, UseInterceptors, UploadedFile } from '@nestjs/common';
import { QuotesService } from './quotes.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt-auth.guard';
import { FileInterceptor } from '@nestjs/platform-express';
import { PdfService } from '../invoices/pdf.service';

@Controller('quotes')
export class QuotesController {
  constructor(
    private readonly quotesService: QuotesService,
    private readonly pdfService: PdfService,
  ) {}

  @Post()
  @UseGuards(OptionalJwtAuthGuard)
  @UseInterceptors(FileInterceptor('attachment'))
  async create(@Body() body: any, @UploadedFile() file?: Express.Multer.File, @Req() req?: any) {
    const data = { ...body };
    // A signed-in caller's company owns the request; the body cannot set it.
    data.companyId = req?.user?.companyId ?? null;
    
    // Parse boolean fields
    if (data.isUrgent === 'true' || data.isUrgent === true) {
      data.isUrgent = true;
    } else {
      data.isUrgent = false;
    }

    if (data.hasCalculation === 'true' || data.hasCalculation === true) {
      data.hasCalculation = true;
    } else {
      data.hasCalculation = false;
    }

    ['adrSurcharge', 'frigoSurcharge', 'urgentSurcharge', 'tailLiftSurcharge', 'nightSurcharge', 'weekendSurcharge', 'holidaySurcharge'].forEach(field => {
      if (data[field] === 'true' || data[field] === true) {
        data[field] = true;
      } else {
        data[field] = false;
      }
    });

    if (file) {
      const f = file as any;
      data.attachmentUrl = f.secure_url || f.path;
    }

    // A request written by a signed-in dispatcher is an internal record; the
    // visitor confirmation e-mail belongs to the public form only.
    return this.quotesService.create(data, { notifyClient: !req?.user });
  }

  @UseGuards(JwtAuthGuard)
  @Get()
  async findAll(@Req() req: any) {
    return this.quotesService.findAll(req?.user?.companyId ?? null);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id')
  async updateStatus(@Param('id') id: string, @Body('status') status: string, @Req() req: any) {
    await this.quotesService.assertCompanyAccess(id, req?.user?.companyId ?? null);
    return this.quotesService.updateStatus(id, status);
  }

  /** Deletes the offer, all its versions and its replies. */
  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  async remove(@Param('id') id: string, @Req() req: any) {
    await this.quotesService.assertCompanyAccess(id, req?.user?.companyId ?? null);
    return this.quotesService.remove(id);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/reply')
  async replyToQuote(
    @Param('id') id: string,
    @Body() replyData: any,
    @Body('sentBy') sentBy?: string,
    @Req() req?: any
  ) {
    await this.quotesService.assertCompanyAccess(id, req?.user?.companyId ?? null);
    return this.quotesService.replyToQuote(id, replyData);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/convert')
  async convertToTrip(@Param('id') id: string, @Req() req: any) {
    await this.quotesService.assertCompanyAccess(id, req?.user?.companyId ?? null);
    return this.quotesService.convertToTrip(id);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/convert-to-order')
  async convertToOrder(@Param('id') id: string, @Req() req: any) {
    await this.quotesService.assertCompanyAccess(id, req?.user?.companyId ?? null);
    return this.quotesService.convertToOrder(id);
  }

  // ------------------------------------------------------------- versions
  /** Server-side price for this request, plus the payload to freeze a version. */
  @UseGuards(JwtAuthGuard)
  @Post(':id/calculate')
  async calculate(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    await this.quotesService.assertCompanyAccess(id, req?.user?.companyId ?? null);
    return this.quotesService.calculateOffer(id, {
      vatCountry: body?.vatCountry ?? null,
      language: body?.language ?? null,
    });
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id/versions')
  async listVersions(@Param('id') id: string, @Req() req: any) {
    await this.quotesService.assertCompanyAccess(id, req?.user?.companyId ?? null);
    return this.quotesService.listVersions(id);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/versions')
  async createVersion(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    await this.quotesService.assertCompanyAccess(id, req?.user?.companyId ?? null);
    return this.quotesService.createVersion(id, body, req.user);
  }

  /** Edits the latest draft in place; an accepted version stays frozen. */
  @UseGuards(JwtAuthGuard)
  @Put(':id/versions/:version')
  async updateVersion(
    @Param('id') id: string,
    @Param('version') version: string,
    @Body() body: any,
    @Req() req: any,
  ) {
    await this.quotesService.assertCompanyAccess(id, req?.user?.companyId ?? null);
    return this.quotesService.updateVersion(id, Number(version), body, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/versions/:version/accept')
  async acceptVersion(@Param('id') id: string, @Param('version') version: string, @Req() req: any) {
    await this.quotesService.assertCompanyAccess(id, req?.user?.companyId ?? null);
    return this.quotesService.acceptVersion(id, Number(version), req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id/versions/:version/pdf')
  async versionPdf(@Param('id') id: string, @Param('version') version: string, @Res() res: any, @Req() req?: any) {
    // Rendered from the frozen snapshot; the file name carries the offer number.
    await this.quotesService.assertCompanyAccess(id, req?.user?.companyId ?? null);
    const html = await this.quotesService.versionHtml(id, Number(version));
    const fileName = await this.quotesService.versionFileName(id, Number(version));
    // The commercial offer is printed in landscape: the route, cargo and price
    // fit side by side on one page.
    const buffer = await this.pdfService.generatePdfFromHtml(html, { landscape: true });
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${fileName}"`,
    });
    res.send(buffer);
  }
}
