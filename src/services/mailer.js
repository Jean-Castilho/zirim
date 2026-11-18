import nodemailer from "nodemailer";
import { ExternalServiceError } from "../utils/errors.js";

/**
 * Único ponto de envio de e-mail da aplicação (SMTP via Nodemailer).
 *
 * Configuração (.env):
 *  - SMTP_HOST      servidor SMTP (ex.: smtp.resend.com, smtp.gmail.com)
 *  - SMTP_PORT      porta (padrão 587; use 465 para TLS direto)
 *  - SMTP_SECURE    "true" para TLS direto (465). Padrão: true só quando a porta é 465
 *  - SMTP_USER      usuário SMTP (no Resend: "resend")
 *  - SMTP_PASS      senha SMTP (no Resend: a API key)
 *  - EMAIL_FROM     remetente, ex.: "Zirim <contato@seudominio.com>"
 *
 * Observação: hospedagens que bloqueiam portas SMTP (ex.: Render no plano gratuito
 * bloqueia 25, 465 e 587) impedem o envio. Nesse caso use um plano com saída SMTP
 * liberada ou um relay em outra porta.
 */

const SMTP_TIMEOUT_MS = 15000;
let transporter = null;
let transporterKey = null;

/** Lê a configuração SMTP no momento do envio (o .env já foi carregado). */
const readSmtpConfig = () => {
  const host = (process.env.SMTP_HOST || "").trim();
  const from = (process.env.EMAIL_FROM || "").trim();
  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  const secure = process.env.SMTP_SECURE !== undefined
    ? process.env.SMTP_SECURE === "true"
    : port === 465;

  return {
    host,
    from,
    port,
    secure,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || "" }
      : undefined,
  };
};

/** Cria o transporte uma vez e o recria se a configuração mudar. */
const getTransporter = (config) => {
  const key = JSON.stringify([config.host, config.port, config.secure, config.auth?.user]);
  if (!transporter || transporterKey !== key) {
    transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.auth,
      connectionTimeout: SMTP_TIMEOUT_MS,
      greetingTimeout: SMTP_TIMEOUT_MS,
      socketTimeout: SMTP_TIMEOUT_MS,
    });
    transporterKey = key;
  }
  return transporter;
};

/**
 * Envia um e-mail. Lança ExternalServiceError (503) se o SMTP não estiver configurado
 * e Error com a mensagem do servidor se o envio falhar.
 */
export const sendMail = async ({ to, subject, text, html }) => {
  const config = readSmtpConfig();

  if (!config.host || !config.from) {
    console.error("SMTP não configurado: defina SMTP_HOST e EMAIL_FROM no .env.");
    throw new ExternalServiceError("Serviço de e-mail indisponível no momento.", 503);
  }

  const info = await getTransporter(config).sendMail({
    from: config.from,
    to,
    subject,
    text,
    ...(html ? { html } : {}),
  });

  return { id: info.messageId, accepted: info.accepted, rejected: info.rejected };
};

/** Escapa texto para uso seguro dentro de HTML (atributos e conteúdo). */
export const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
