import { Injectable, Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Job } from 'bullmq';

interface EmailJobData {
  to: string;
  subject: string;
  template: string;
  context: Record<string, any>;
}

@Injectable()
@Processor('email')
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailProcessor.name);

  constructor(private configService: ConfigService) {
    super();
  }

  async process(job: Job<EmailJobData, any, string>): Promise<any> {
    const { to, subject, template, context } = job.data;

    this.logger.log(`Processing email job #${job.id}: ${subject} to ${to}`);

    try {
      const html = this.renderTemplate(template, context);
      await this.dispatchEmail(to, subject, html);

      this.logger.log(`Email job #${job.id} sent successfully`);
      return { sent: true, to, subject, jobId: job.id };
    } catch (error) {
      this.logger.error(
        `Email job #${job.id} failed: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  private renderTemplate(
    template: string,
    context: Record<string, any>,
  ): string {
    if (!template) {
      return this.buildDefaultHtml(context);
    }

    const hasHtml = template.includes('<') && template.includes('>');
    let rendered = template;

    if (hasHtml) {
      rendered = template.replace(/\{\{(\w+)\}\}/g, (_match, key) => {
        return context[key] !== undefined ? String(context[key]) : `{{${key}}}`;
      });
    } else {
      rendered = template;
    }

    const baseTemplate = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; margin: 0; padding: 0; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: #2563eb; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
          .content { background: #ffffff; padding: 20px; border: 1px solid #e5e7eb; }
          .footer { text-align: center; padding: 20px; color: #6b7280; font-size: 12px; }
          .btn { display: inline-block; padding: 12px 24px; background: #2563eb; color: white; text-decoration: none; border-radius: 6px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>${context.appName || 'Medicine Inventory'}</h1>
          </div>
          <div class="content">
            ${rendered}
          </div>
          <div class="footer">
            <p>This is an automated email. Please do not reply to this address.</p>
            <p>&copy; ${new Date().getFullYear()} ${context.appName || 'Medicine Inventory'}. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `;

    return baseTemplate;
  }

  private buildDefaultHtml(context: Record<string, any>): string {
    const lines: string[] = [];
    if (context.greeting) lines.push(`<h2>${context.greeting}</h2>`);
    if (context.message) lines.push(`<p>${context.message}</p>`);
    if (context.body) lines.push(`<p>${context.body}</p>`);

    for (const [key, value] of Object.entries(context)) {
      if (!['greeting', 'message', 'body', 'appName', 'ctaUrl', 'ctaText'].includes(key)) {
        lines.push(`<p><strong>${key}:</strong> ${value}</p>`);
      }
    }

    if (context.ctaUrl && context.ctaText) {
      lines.push(
        `<p style="text-align:center;margin-top:20px"><a href="${context.ctaUrl}" class="btn">${context.ctaText}</a></p>`,
      );
    }

    return lines.join('\n');
  }

  private async dispatchEmail(
    to: string,
    subject: string,
    html: string,
  ): Promise<void> {
    const smtpHost = this.configService.get<string>('SMTP_HOST');
    const smtpPort = this.configService.get<string>('SMTP_PORT');
    const smtpUser = this.configService.get<string>('SMTP_USER');
    const smtpPass = this.configService.get<string>('SMTP_PASS');
    const smtpFrom = this.configService.get<string>('SMTP_FROM', 'noreply@medicine-inventory.com');

    if (smtpHost && smtpPort && smtpUser && smtpPass) {
      const nodemailer = await this.loadNodemailer();
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: parseInt(smtpPort, 10),
        secure: parseInt(smtpPort, 10) === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });

      await transporter.sendMail({
        from: smtpFrom,
        to,
        subject,
        html,
      });

      this.logger.log(`Email dispatched via SMTP to ${to}`);
    } else {
      this.logger.warn(
        `SMTP not configured. Simulating email to ${to}: ${subject}`,
      );
      this.logger.debug(`Email body preview: ${html.substring(0, 200)}...`);
    }
  }

  private async loadNodemailer(): Promise<any> {
    try {
      return await import('nodemailer');
    } catch {
      this.logger.warn(
        'nodemailer not installed. Email sending will be simulated.',
      );
      return {
        createTransport: () => ({
          sendMail: async (opts: any) => {
            this.logger.log(`[SIMULATED] Email to ${opts.to}: ${opts.subject}`);
          },
        }),
      };
    }
  }
}
