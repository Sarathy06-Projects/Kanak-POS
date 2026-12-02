CREATE TABLE "tenant_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"plan_code" text NOT NULL,
	"billing_period" text NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"idempotency_key" text NOT NULL,
	"base_price_paise" integer NOT NULL,
	"gst_rate_bps" integer DEFAULT 1800 NOT NULL,
	"gst_paise" integer NOT NULL,
	"total_payable_paise" integer NOT NULL,
	"currency" text DEFAULT 'INR' NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"activated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_subscriptions_one_active_idx" ON "tenant_subscriptions" USING btree ("restaurant_id") WHERE "tenant_subscriptions"."status" = 'ACTIVE';--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_subscriptions_idempotency_idx" ON "tenant_subscriptions" USING btree ("restaurant_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "tenant_subscriptions_restaurant_idx" ON "tenant_subscriptions" USING btree ("restaurant_id","created_at");--> statement-breakpoint
CREATE POLICY "subscriptions_tenant_select" ON "tenant_subscriptions" AS PERMISSIVE FOR SELECT TO "restaurantos_app" USING ("tenant_subscriptions"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "subscriptions_owner_insert" ON "tenant_subscriptions" AS PERMISSIVE FOR INSERT TO "restaurantos_app" WITH CHECK ("tenant_subscriptions"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER');--> statement-breakpoint
CREATE POLICY "subscriptions_owner_update" ON "tenant_subscriptions" AS PERMISSIVE FOR UPDATE TO "restaurantos_app" USING ("tenant_subscriptions"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER') WITH CHECK ("tenant_subscriptions"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER');