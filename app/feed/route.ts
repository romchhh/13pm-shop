import { redirect } from "next/navigation";

/** GET /feed → основний JSON-фід каталогу */
export async function GET() {
  redirect("/feed/catalog");
}