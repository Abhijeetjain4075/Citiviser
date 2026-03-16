import nodemailer from "nodemailer";

export async function sendDynamicEmail(toEmail: string, venueName: string) {
  // 1. Establish an unbreakable, authorized connection to your Gmail
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      type: "OAuth2",
      user: "citiviser@gmail.com",
      // These come from your Google Cloud Console (100% dynamic and secure)
      clientId: process.env.GMAIL_CLIENT_ID,
      clientSecret: process.env.GMAIL_CLIENT_SECRET,
      refreshToken: process.env.GMAIL_REFRESH_TOKEN,
    }
  });

  // 2. Dynamic Copywriting - Makes it feel like a human wrote it
  const htmlTemplate = `
    <div style="font-family: sans-serif; color: #333;">
      <p>Hi team at <strong>${venueName}</strong>,</p>
      <p>We've been impressed by your venue and would love to feature it on <strong>Citiviser</strong>—India's zero-commission venue marketplace.</p>
      <p>We operate strictly on direct UPI payments to you. No hidden platform fees.</p>
      <p>Would you be open to a quick chat about listing your space?</p>
      <br/>
      <p>Best regards,<br/><strong>The Citiviser Team</strong></p>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: '"Citiviser Partnerships" <citiviser@gmail.com>',
      to: toEmail,
      subject: `Partnership Inquiry: Featuring ${venueName} on Citiviser`,
      html: htmlTemplate,
    });
    return true;
  } catch (error) {
    console.error(`🚨 Failed to email ${toEmail}:`, error);
    return false;
  }
}

