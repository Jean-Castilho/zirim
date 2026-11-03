import dotenv from "dotenv";
import { Resend } from "resend";

import { ValidationError, ExternalServiceError } from "../utils/errors.js";
import { storeOtpCode, generateOtpCode, OTP_LIFETIME_MINUTES } from "./otp.service.js";
import { STORE_NAME } from "../config/store.js";
import { buildOtpEmail } from "../utils/otp-email.js";

dotenv.config();

/**
 * Envio de OTP por e-mail via API do Resend (HTTPS, porta 443).
 * Não depende de SMTP, então não sofre com bloqueio de portas 465/587 em
 * hospedagens como o Render e tem entregabilidade melhor que o SMTP do Gmail.
 */
const RESEND_TIMEOUT_MS = 15000;
let resendClient = null;

const getResendClient = () => {
  if (!process.env.RESEND_API_KEY) return null;
  if (!resendClient) resendClient = new Resend(process.env.RESEND_API_KEY);
  return resendClient;
};

const withTimeout = (promise, ms) => {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Resend não respondeu em ${ms} ms.`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

const sendEmailViaResend = async ({ to, subject, html, text }) => {
  const resend = getResendClient();
  const from = process.env.EMAIL_FROM;

  if (!resend || !from) {
    console.error("Resend não configurado: defina RESEND_API_KEY e EMAIL_FROM no .env.");
    throw new ExternalServiceError("Serviço de e-mail indisponível no momento.", 503);
  }

  const { data, error } = await withTimeout(
    resend.emails.send({ from, to, subject, html, text }),
    RESEND_TIMEOUT_MS
  );

  if (error) {
    throw new Error(`Resend recusou o envio: ${error.name || ""} ${error.message || ""}`.trim());
  }

  return data;
};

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
    await sendEmailViaResend({ to: email, subject, html, text });
  } catch (error) {
    console.error("Erro ao enviar OTP por e-mail:", error);
    throw new ExternalServiceError("Não foi possível enviar o e-mail de verificação.");
  }
};

export const sendPasswordResetEmail = async (email, resetUrl) => {
  await sendEmailViaResend({
    to: email,
    subject: "Redefinição de senha",
    text: `Use este link para redefinir sua senha (válido por 30 minutos): ${resetUrl}`,
    html: `<p>Recebemos uma solicitação para redefinir sua senha.</p><p><a href="${resetUrl}">Redefinir senha</a></p><p>O link expira em 30 minutos. Se você não solicitou a redefinição, ignore este e-mail.</p>`,
  });
};

export const sendFeedbackEmail = async ({ email, subject, message } = {}) => {
  if (!email || !subject || !message) {
    throw new ValidationError("Email, assunto e mensagem são obrigatórios.");
  }

  try {
    return await sendEmailViaResend({
      to: email,
      subject,
      text: message,
    });
  } catch (error) {
    console.error("Erro ao enviar feedback:", error);
    throw new ExternalServiceError("Erro ao enviar e-mail.");
  }
};
