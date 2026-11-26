-- UTM attribution for orders (passed to LP-CRM, including after Mono payment)
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "utm_source" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "utm_medium" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "utm_campaign" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "utm_term" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "utm_content" TEXT;
