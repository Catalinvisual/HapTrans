import { Controller, Get, Post, Body, Patch, Param, Res, Req, UseGuards, UseInterceptors, UploadedFile } from '@nestjs/common';
import { QuotesService } from './quotes.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { FileInterceptor } from '@nestjs/platform-express';
import { PdfService } from '../invoices/pdf.service';

@Controller('quotes')
export class QuotesController {
  constructor(
    private readonly quotesService: QuotesService,
    private readonly pdfService: PdfService,
  ) {}

  @Post()
  @UseInterceptors(FileInterceptor('attachment'))
  async create(@Body() body: any, @UploadedFile() file?: Express.Multer.File) {
    const data = { ...body };
    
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

    return this.quotesService.create(data);
  }

  @UseGuards(JwtAuthGuard)
  @Get()
  async findAll() {
    return this.quotesService.findAll();
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id')
  async updateStatus(@Param('id') id: string, @Body('status') status: string) {
    return this.quotesService.updateStatus(id, status);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/reply')
  async replyToQuote(
    @Param('id') id: string,
    @Body() replyData: any,
    @Body('sentBy') sentBy?: string
  ) {
    // In a real app we might get the admin user from Req().user, but for now we accept it in the body
    return this.quotesService.replyToQuote(id, replyData);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/convert')
  async convertToTrip(@Param('id') id: string) {
    return this.quotesService.convertToTrip(id);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/convert-to-order')
  async convertToOrder(@Param('id') id: string) {
    return this.quotesService.convertToOrder(id);
  }

  // ------------------------------------------------------------- versions
  /** Server-side price for this request, plus the payload to freeze a version. */
  @UseGuards(JwtAuthGuard)
  @Post(':id/calculate')
  calculate(@Param('id') id: string, @Body() body: any) {
    return this.quotesService.calculateOffer(id, {
      vatCountry: body?.vatCountry ?? null,
      language: body?.language ?? null,
    });
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id/versions')
  listVersions(@Param('id') id: string) {
    return this.quotesService.listVersions(id);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/versions')
  createVersion(@Param('id') id: string, @Body() body: any, @Req() req: any) {
    return this.quotesService.createVersion(id, body, req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/versions/:version/accept')
  acceptVersion(@Param('id') id: string, @Param('version') version: string, @Req() req: any) {
    return this.quotesService.acceptVersion(id, Number(version), req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id/versions/:version/pdf')
  async versionPdf(@Param('id') id: string, @Param('version') version: string, @Res() res: any) {
    // Rendered from the frozen snapshot; the file name carries the offer number.
    const html = await this.quotesService.versionHtml(id, Number(version));
    const fileName = await this.quotesService.versionFileName(id, Number(version));
    const buffer = await this.pdfService.generatePdfFromHtml(html);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${fileName}"`,
    });
    res.send(buffer);
  }
}
