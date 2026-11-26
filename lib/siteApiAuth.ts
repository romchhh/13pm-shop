/**
 * Ключ для AI-агентів та зовнішніх інтеграцій (пошук замовлень тощо).
 * SITE_AGENT_API_KEY або застарілий псевдонім ORDER_LOOKUP_API_KEY.
 */
export function getSiteAgentApiKey(): string {
  return (
    process.env.SITE_AGENT_API_KEY?.trim() ||
    process.env.ORDER_LOOKUP_API_KEY?.trim() ||
    ""
  );
}

export function isSiteAgentAuthorized(
  tokenFromQuery: string | null,
  authHeader: string | null
): boolean {
  const required = getSiteAgentApiKey();
  if (!required) return true;

  if (tokenFromQuery?.trim() === required) return true;
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7).trim() === required;
  }
  if (authHeader?.trim() === required) return true;
  return false;
}

export function siteAgentAuthHint(): string {
  return "SITE_AGENT_API_KEY: заголовок Authorization: Bearer <key> або ?key=<key>";
}