import dotenv from "dotenv";

import { ValidationError, ExternalServiceError } from "../utils/errors.js";
import { storeOtpCode, generateOtpCode, OTP_LIFETIME_MINUTES } from "./otp.service.js";
import { STORE_NAME } from "../config/store.js";
import { buildOtpEmail } from "../utils/otp-email.js";
import { sendMail } from "./mailer.js";
import { escapeHtml } from "../utils/html.js";

dotenv.config();

/**
 * E-mails transacionais (OTP, redefinição de senha, feedback) enviados via SMTP
 * com Nodemailer. Ver ./mailer.js para a configuração (SMTP_*, EMAIL_FROM).
 */

const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const WHATSAPP_PHONE_NUMBER_ID_ENV = process.env.WHATSAPP_PHONE_NUMBER_ID;
const WHATSAPP_API_URL = WHATSAPP_PHONE_NUMBER_ID_ENV
  ? `https://graph.facebook.com/v20.0/${WHATSAPP_PHONE_NUMBER_ID_ENV}/messages`
  : null;

const createWhatsAppMessageCode = async (to) => {
  const otp = generateOtpCode();

  const payload = {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: "verifycode",
      language: { code: "en_US" },
      components: [
        {
          type: "body",
          parameters: [{ type: "text", text: otp }],
        },
        {
          type: "button",
          sub_type: "url",
          index: 0,
          parameters: [{ type: "text", text: otp }],
        },
      ],
    },
  };

  await storeOtpCode(to, otp);

  return {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  };
};

export const sendWhatsAppOtp = async (number) => {
  if (!number) {
    throw new ValidationError("Número de telefone não fornecido.");
  }

  if (!WHATSAPP_TOKEN || !WHATSAPP_API_URL) {
    console.error("WhatsApp não configurado: defina WHATSAPP_TOKEN e WHATSAPP_PHONE_NUMBER_ID no .env.");
    throw new ExternalServiceError("Serviço de mensagens indisponível no momento.", 503);
  }

  try {
    const fetchOptions = await createWhatsAppMessageCode(number);
    const response = await fetch(WHATSAPP_API_URL, fetchOptions);
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error?.message || "A API do WhatsApp recusou o envio do código.");
    }

    return data;
  } catch (error) {
    console.error("Erro ao enviar mensagem:", error);
    throw new ExternalServiceError("Erro ao enviar mensagem.");
  }
};

export const sendEmailOtp = async (email) => {
  if (!email) {
    throw new ValidationError("O endereço de e-mail é obrigatório para enviar o OTP.");
  }

  const otp = generateOtpCode();
  await storeOtpCode(email, otp);

  const { subject, text, html } = buildOtpEmail({
    code: otp,
    storeName: STORE_NAME,
    lifetimeMinutes: OTP_LIFETIME_MINUTES,
  });

  try {
    await sendMail({ to: email, subject, html, text });
  } catch (error) {
    console.error("Erro ao enviar OTP por e-mail:", error);
    throw new ExternalServiceError("Não foi possível enviar o e-mail de verificação.");
  }
};

export const sendPasswordResetEmail = async (email, resetUrl) => {
  const safeUrl = escapeHtml(resetUrl);
  await sendMail({
    to: email,
    subject: `Redefinição de senha · ${STORE_NAME}`,
    text: `Use este link para redefinir sua senha (válido por 30 minutos): ${resetUrl}\n\nSe você não solicitou a redefinição, ignore este e-mail.`,
    html: `<p>Recebemos uma solicitação para redefinir sua senha.</p><p><a href="${safeUrl}">Redefinir senha</a></p><p>O link expira em 30 minutos. Se você não solicitou a redefinição, ignore este e-mail.</p>`,
  });
};

export const sendFeedbackEmail = async ({ email, subject, message } = {}) => {
  if (!email || !subject || !message) {
    throw new ValidationError("Email, assunto e mensagem são obrigatórios.");
  }

  try {
    return await sendMail({
      to: email,
      subject,
      text: message,
    });
  } catch (error) {
    console.error("Erro ao enviar feedback:", error);
    throw new ExternalServiceError("Erro ao enviar e-mail.");
  }
};
