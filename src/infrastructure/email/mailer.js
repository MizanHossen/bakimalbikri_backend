import nodemailer from 'nodemailer';

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  const host = process.env.SMTP_HOST || 'smtp-relay.brevo.com';
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!user || !pass) {
    return null;
  }

  transporter = nodemailer.createTransport({
    host,
    port,
    secure: false,
    auth: { user, pass },
  });
  return transporter;
}

export async function sendOtpEmail({ to, otp, purpose = 'reset' }) {
  const client = getTransporter();
  if (!client) {
    console.warn('SMTP_USER/SMTP_PASS not set; skipping email dispatch.');
    return { sent: false, skipped: true };
  }

  const subject =
    purpose === 'register'
      ? 'BakiMalBikri — Verify your account'
      : 'BakiMalBikri — Password Reset Code';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #DDE1E7; border-radius: 12px;">
      <h2 style="color: #0B1E45; margin: 0 0 8px;">BakiMalBikri</h2>
      <p style="color: #4D5563; font-size: 14px;">Use the 6-digit verification code below. It expires in 10 minutes.</p>
      <div style="background: #EEF3FC; color: #1B479F; font-size: 28px; font-weight: bold; letter-spacing: 6px; text-align: center; padding: 16px; border-radius: 10px; margin: 20px 0;">
        ${otp}
      </div>
      <p style="color: #667080; font-size: 12px;">If you did not request this code, you can safely ignore this email.</p>
    </div>
  `;

  const info = await client.sendMail({
    from: process.env.SMTP_FROM || 'BakiMalBikri <md.mizanhossanmh9990@gmail.com>',
    to,
    subject,
    html,
  });

  return { sent: true, messageId: info.messageId };
}
