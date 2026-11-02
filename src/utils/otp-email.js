/**
 * Template do e-mail de código OTP, alinhado ao design system do site
 * (public/css/base/variables.css): fundo cinza claro, cartão branco, cabeçalho
 * preto com o nome da loja, destaque vermelho e código em destaque.
 *
 * E-mail não carrega CSS externo nem Google Fonts de forma confiável, então
 * todos os estilos são inline e o layout usa tabelas (compatível com Gmail,
 * Outlook e clientes móveis).
 */

/** Cores espelhadas de variables.css (manter sincronizadas com o design system). */
const COR = {
  primaria: "#111111",
  secundaria: "#e10732",
  fundoSite: "#f8f9fa",
  fundoNeutro: "#f1f3f5",
  borda: "#e9ecef",
  bordaForte: "#dee2e6",
  textoEscuro: "#212529",
  textoMedio: "#495057",
  textoSuave: "#868e96",
  textoClaro: "#f8f9fa",
};

const FONTE_TITULO = "'Montserrat', 'Helvetica Neue', Helvetica, Arial, sans-serif";
const FONTE_PRINCIPAL = "'Inter', 'Roboto', 'Segoe UI', Arial, sans-serif";

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/**
 * Monta o assunto, o corpo em texto puro e o HTML do e-mail de OTP.
 * @param {{ code: string, storeName: string, lifetimeMinutes: number }} params
 */
export const buildOtpEmail = ({ code, storeName, lifetimeMinutes }) => {
  const loja = escapeHtml(storeName);
  const otp = escapeHtml(code);
  const ano = new Date().getFullYear();
  const validade = `${lifetimeMinutes} minutos`;

  const subject = `Seu código de verificação · ${storeName}`;

  const text = [
    `Seu código de verificação da ${storeName}`,
    "",
    `Código: ${code}`,
    "",
    `Ele expira em ${validade}. Não compartilhe este código com ninguém.`,
    "Se você não solicitou este código, pode ignorar este e-mail.",
    "",
    `© ${ano} ${storeName}`,
  ].join("\n");

  // Cada dígito fica em sua própria caixa para leitura rápida.
  const digitos = otp
    .split("")
    .map(
      (d) => `
                <td style="width:44px;height:56px;background:#ffffff;border:1px solid ${COR.bordaForte};border-radius:8px;text-align:center;font-family:${FONTE_TITULO};font-size:26px;font-weight:700;color:${COR.primaria};">${d}</td>
                <td style="width:8px;"></td>`
    )
    .join("")
    .replace(/<td style="width:8px;"><\/td>\s*$/, "");

  const html = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="x-apple-disable-message-reformatting">
    <title>${loja}</title>
  </head>
  <body style="margin:0;padding:0;background:${COR.fundoSite};font-family:${FONTE_PRINCIPAL};color:${COR.textoEscuro};-webkit-font-smoothing:antialiased;">
    <!-- Pré-visualização exibida na caixa de entrada -->
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
      Seu código de verificação: ${otp}. Válido por ${validade}.
    </div>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COR.fundoSite};">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border:1px solid ${COR.borda};border-radius:16px;overflow:hidden;">

            <!-- Cabeçalho: mesma identidade da barra de navegação -->
            <tr>
              <td align="center" style="background:${COR.primaria};padding:28px 24px;">
                <div style="font-family:${FONTE_TITULO};font-size:24px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${COR.textoClaro};">${loja}</div>
              </td>
            </tr>
            <tr>
              <td style="height:4px;line-height:4px;font-size:0;background:${COR.secundaria};">&nbsp;</td>
            </tr>

            <!-- Conteúdo -->
            <tr>
              <td style="padding:40px 36px 12px 36px;text-align:center;">
                <h1 style="margin:0 0 12px 0;font-family:${FONTE_TITULO};font-size:24px;line-height:1.3;font-weight:700;color:${COR.primaria};">Seu código de verificação</h1>
                <p style="margin:0 0 28px 0;font-size:15px;line-height:1.6;color:${COR.textoMedio};">
                  Use o código abaixo para confirmar seu <span style="white-space:nowrap;">e-mail</span> na <strong style="color:${COR.textoEscuro};">${loja}</strong>.
                </p>
              </td>
            </tr>

            <!-- Código -->
            <tr>
              <td align="center" style="padding:0 36px;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="background:${COR.fundoNeutro};border-radius:16px;">
                  <tr>
                    <td style="padding:24px 28px;">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                        <tr>${digitos}
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
                <p style="margin:16px 0 0 0;font-size:14px;color:${COR.textoMedio};">
                  Expira em <strong style="color:${COR.secundaria};">${validade}</strong>
                </p>
              </td>
            </tr>

            <!-- Aviso de segurança -->
            <tr>
              <td style="padding:32px 36px 36px 36px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COR.fundoSite};border:1px solid ${COR.borda};border-left:4px solid ${COR.secundaria};border-radius:8px;">
                  <tr>
                    <td style="padding:14px 16px;font-size:13px;line-height:1.6;color:${COR.textoMedio};">
                      <strong style="color:${COR.textoEscuro};">Não compartilhe este código.</strong>
                      A equipe da ${loja} nunca pedirá o seu código. Se você não solicitou esta verificação, pode ignorar este e-mail com segurança.
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- Rodapé -->
            <tr>
              <td align="center" style="padding:20px 24px;background:${COR.fundoNeutro};border-top:1px solid ${COR.borda};font-size:12px;line-height:1.6;color:${COR.textoSuave};">
                © ${ano} ${loja}. Todos os direitos reservados.<br>
                Esta é uma mensagem automática, não é necessário respondê-la.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
};
