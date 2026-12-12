declare module 'nodemailer' {
  export interface Transporter {
    sendMail(mailOptions: {
      from: string;
      to: string;
      replyTo?: string;
      subject: string;
      html: string;
      text: string;
    }): Promise<unknown>;
  }

  export function createTransport(options: {
    host: string;
    port: number;
    secure: boolean;
    auth: {
      user: string;
      pass: string;
    };
  }): Transporter;

  const nodemailer: {
    createTransport: typeof createTransport;
  };
  export default nodemailer;
}
