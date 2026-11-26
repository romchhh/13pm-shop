import type { Metadata } from "next";
import Link from "next/link";
import { buildPublicApiSpec } from "@/lib/publicApiSpec";
import { SITE_STORE_NAME } from "@/lib/siteBrand";

export const revalidate = 300;

export const metadata: Metadata = {
  title: `API документація | ${SITE_STORE_NAME}`,
  description: "Публічні HTTP API для каталогу, доставки, замовлень і AI-агентів.",
  robots: { index: true, follow: true },
};

const AUTH_LABEL: Record<string, string> = {
  none: "Публічно",
  agent_key: "Ключ агента",
  session: "Сесія (кабінет)",
  admin: "Адмін",
};

export default function ApiDocsPage() {
  const spec = buildPublicApiSpec();
  const byId = new Map(spec.endpoints.map((e) => [e.id, e]));

  return (
    <main className="min-h-screen bg-[#f6f6f4] text-[#1a1a1a]">
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <p className="text-sm font-medium uppercase tracking-widest text-[#5A6B47]">
          HTTP API · v{spec.schema_version}
        </p>
        <h1 className="mt-2 font-['Montserrat'] text-3xl font-bold tracking-tight sm:text-4xl">
          Документація API
        </h1>
        <p className="mt-4 leading-relaxed text-gray-700">
          Ендпоінти для AI-агентів, інтеграцій і автоматизації інтернет-магазину{" "}
          {SITE_STORE_NAME}. Машиночитна специфікація:{" "}
          <Link href="/api/docs?pretty=1" className="underline decoration-[#5A6B47]/40">
            /api/docs
          </Link>
          .
        </p>

        <section className="mt-10 rounded-xl border border-black/10 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold">Авторизація агента</h2>
          <p className="mt-2 text-sm text-gray-700">
            Змінна середовища <code className="rounded bg-black/5 px-1">SITE_AGENT_API_KEY</code>
            {spec.authentication.agent_key_configured
              ? " налаштована"
              : " не задана — захищені методи доступні без ключа"}
            . Передача ключа:
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-[#1a1a1a] p-4 text-sm text-[#e8e6e3]">
            {`Authorization: Bearer <SITE_AGENT_API_KEY>
# або
GET /api/orders/lookup?key=<SITE_AGENT_API_KEY>&phone=380...`}
          </pre>
        </section>

        {spec.groups.map((group) => (
          <section key={group.id} className="mt-12">
            <h2 className="border-b border-black/10 pb-2 font-['Montserrat'] text-xl font-semibold">
              {group.title}
            </h2>
            <ul className="mt-4 space-y-6">
              {group.endpoint_ids.map((id) => {
                const ep = byId.get(id);
                if (!ep) return null;
                return (
                  <li
                    key={ep.id}
                    className="rounded-xl border border-black/8 bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#5A6B47] px-2 py-0.5 text-xs font-bold text-white">
                        {ep.method}
                      </span>
                      <code className="text-sm font-medium">{ep.path}</code>
                      <span className="rounded-full bg-black/5 px-2 py-0.5 text-xs text-gray-600">
                        {AUTH_LABEL[ep.auth] ?? ep.auth}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-gray-800">{ep.summary}</p>
                    {ep.query && (
                      <p className="mt-2 text-xs text-gray-600">
                        Query:{" "}
                        {Object.entries(ep.query)
                          .map(([k, v]) => `${k} — ${v}`)
                          .join("; ")}
                      </p>
                    )}
                    {ep.body && (
                      <p className="mt-1 text-xs text-gray-600">
                        Body:{" "}
                        {Object.entries(ep.body)
                          .map(([k, v]) => `${k} — ${v}`)
                          .join("; ")}
                      </p>
                    )}
                    {ep.notes && (
                      <p className="mt-2 text-xs italic text-gray-500">{ep.notes}</p>
                    )}
                    <p className="mt-3 break-all text-xs text-[#5A6B47]">{ep.url}</p>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        <p className="mt-12 text-center text-sm text-gray-500">
          <Link href="/" className="underline">
            На головну
          </Link>
        </p>
      </div>
    </main>
  );
}