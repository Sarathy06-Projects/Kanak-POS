CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"actor_name" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bill_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"bill_id" uuid NOT NULL,
	"menu_item_id" uuid,
	"item_name_snapshot" text NOT NULL,
	"unit_price_paise_snapshot" integer NOT NULL,
	"quantity" integer NOT NULL,
	"tax_treatment_snapshot" text NOT NULL,
	"line_total_paise" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bill_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "bills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"bill_number" text,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"idempotency_key" text,
	"subtotal_paise" integer NOT NULL,
	"discount_type" text DEFAULT 'NONE' NOT NULL,
	"discount_value_bps" integer DEFAULT 0 NOT NULL,
	"discount_paise" integer DEFAULT 0 NOT NULL,
	"taxable_paise" integer NOT NULL,
	"tax_paise" integer DEFAULT 0 NOT NULL,
	"cgst_paise" integer DEFAULT 0 NOT NULL,
	"sgst_paise" integer DEFAULT 0 NOT NULL,
	"round_off_paise" integer DEFAULT 0 NOT NULL,
	"total_paise" integer NOT NULL,
	"tax_mode_snapshot" text NOT NULL,
	"tax_label_snapshot" text NOT NULL,
	"tax_rate_bps_snapshot" integer NOT NULL,
	"split_gst_snapshot" boolean NOT NULL,
	"currency" text DEFAULT 'INR' NOT NULL,
	"payment_method" text DEFAULT 'CASH' NOT NULL,
	"customer_name" text,
	"bill_note" text,
	"created_by_user_id" uuid NOT NULL,
	"created_by_name" text NOT NULL,
	"finalized_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_user_id" uuid,
	"cancelled_by_name" text,
	"cancellation_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bills" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "menu_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"name" text NOT NULL,
	"price_paise" integer NOT NULL,
	"is_available" boolean DEFAULT true NOT NULL,
	"description" text,
	"image_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "menu_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "print_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"bill_id" uuid,
	"job_type" text NOT NULL,
	"printer_route" text NOT NULL,
	"paper_width" text NOT NULL,
	"status" text NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"error_details" text,
	"triggered_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "print_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "restaurants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"phone" text,
	"logo_key" text,
	"logo_url" text,
	"gstin" text,
	"currency" text DEFAULT 'INR' NOT NULL,
	"timezone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"tax_mode" text DEFAULT 'EXCLUSIVE' NOT NULL,
	"tax_label" text DEFAULT 'GST' NOT NULL,
	"tax_rate_bps" integer DEFAULT 500 NOT NULL,
	"split_gst" boolean DEFAULT true NOT NULL,
	"max_discount_percent_bps" integer DEFAULT 2500 NOT NULL,
	"round_to_nearest_rupee" boolean DEFAULT false NOT NULL,
	"receipt_footer" text DEFAULT 'Thank you for visiting!' NOT NULL,
	"receipt_paper_width" text DEFAULT '80mm' NOT NULL,
	"receipt_margin_mm" integer DEFAULT 2 NOT NULL,
	"receipt_alignment" text DEFAULT 'CENTER' NOT NULL,
	"printer_route" text DEFAULT 'BROWSER' NOT NULL,
	"printer_name" text DEFAULT 'OS Print Dialog' NOT NULL,
	"bill_prefix" text DEFAULT 'INV' NOT NULL,
	"next_bill_seq" integer DEFAULT 1 NOT NULL,
	"cashier_join_code" text,
	"cashier_join_enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "restaurants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tenant_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"display_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tenant_memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_items" ADD CONSTRAINT "bill_items_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_items" ADD CONSTRAINT "bill_items_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_items" ADD CONSTRAINT "bill_items_menu_item_id_menu_items_id_fk" FOREIGN KEY ("menu_item_id") REFERENCES "public"."menu_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bills" ADD CONSTRAINT "bills_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "print_jobs" ADD CONSTRAINT "print_jobs_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "print_jobs" ADD CONSTRAINT "print_jobs_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_memberships" ADD CONSTRAINT "tenant_memberships_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_memberships" ADD CONSTRAINT "tenant_memberships_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_restaurant_created_idx" ON "audit_logs" USING btree ("restaurant_id","created_at");--> statement-breakpoint
CREATE INDEX "bill_items_bill_idx" ON "bill_items" USING btree ("bill_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bills_restaurant_bill_number_idx" ON "bills" USING btree ("restaurant_id","bill_number") WHERE "bills"."bill_number" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "bills_restaurant_idempotency_idx" ON "bills" USING btree ("restaurant_id","idempotency_key") WHERE "bills"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "bills_restaurant_created_idx" ON "bills" USING btree ("restaurant_id","created_at");--> statement-breakpoint
CREATE INDEX "categories_restaurant_order_idx" ON "categories" USING btree ("restaurant_id","display_order");--> statement-breakpoint
CREATE INDEX "menu_items_restaurant_cat_idx" ON "menu_items" USING btree ("restaurant_id","category_id");--> statement-breakpoint
CREATE INDEX "print_jobs_restaurant_bill_idx" ON "print_jobs" USING btree ("restaurant_id","bill_id");--> statement-breakpoint
CREATE UNIQUE INDEX "restaurants_cashier_join_code_idx" ON "restaurants" USING btree ("cashier_join_code");--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_memberships_restaurant_user_idx" ON "tenant_memberships" USING btree ("restaurant_id","user_id");--> statement-breakpoint
CREATE INDEX "tenant_memberships_user_idx" ON "tenant_memberships" USING btree ("user_id");--> statement-breakpoint
CREATE POLICY "audit_logs_tenant_select" ON "audit_logs" AS PERMISSIVE FOR SELECT TO "restaurantos_app" USING ("audit_logs"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "audit_logs_tenant_insert" ON "audit_logs" AS PERMISSIVE FOR INSERT TO "restaurantos_app" WITH CHECK ("audit_logs"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "bill_items_tenant_select" ON "bill_items" AS PERMISSIVE FOR SELECT TO "restaurantos_app" USING ("bill_items"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "bill_items_tenant_insert" ON "bill_items" AS PERMISSIVE FOR INSERT TO "restaurantos_app" WITH CHECK ("bill_items"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "bill_items_draft_delete" ON "bill_items" AS PERMISSIVE FOR DELETE TO "restaurantos_app" USING ("bill_items"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "bills_tenant_select" ON "bills" AS PERMISSIVE FOR SELECT TO "restaurantos_app" USING ("bills"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "bills_tenant_insert" ON "bills" AS PERMISSIVE FOR INSERT TO "restaurantos_app" WITH CHECK ("bills"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "bills_tenant_update" ON "bills" AS PERMISSIVE FOR UPDATE TO "restaurantos_app" USING ("bills"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid) WITH CHECK ("bills"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "bills_draft_delete" ON "bills" AS PERMISSIVE FOR DELETE TO "restaurantos_app" USING ("bills"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND "bills"."status" = 'DRAFT');--> statement-breakpoint
CREATE POLICY "categories_tenant_select" ON "categories" AS PERMISSIVE FOR SELECT TO "restaurantos_app" USING ("categories"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "categories_owner_insert" ON "categories" AS PERMISSIVE FOR INSERT TO "restaurantos_app" WITH CHECK ("categories"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER');--> statement-breakpoint
CREATE POLICY "categories_owner_update" ON "categories" AS PERMISSIVE FOR UPDATE TO "restaurantos_app" USING ("categories"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER') WITH CHECK ("categories"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER');--> statement-breakpoint
CREATE POLICY "categories_owner_delete" ON "categories" AS PERMISSIVE FOR DELETE TO "restaurantos_app" USING ("categories"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER');--> statement-breakpoint
CREATE POLICY "menu_items_tenant_select" ON "menu_items" AS PERMISSIVE FOR SELECT TO "restaurantos_app" USING ("menu_items"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "menu_items_owner_insert" ON "menu_items" AS PERMISSIVE FOR INSERT TO "restaurantos_app" WITH CHECK ("menu_items"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER');--> statement-breakpoint
CREATE POLICY "menu_items_owner_update" ON "menu_items" AS PERMISSIVE FOR UPDATE TO "restaurantos_app" USING ("menu_items"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER') WITH CHECK ("menu_items"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER');--> statement-breakpoint
CREATE POLICY "menu_items_owner_delete" ON "menu_items" AS PERMISSIVE FOR DELETE TO "restaurantos_app" USING ("menu_items"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER');--> statement-breakpoint
CREATE POLICY "print_jobs_tenant_all" ON "print_jobs" AS PERMISSIVE FOR ALL TO "restaurantos_app" USING ("print_jobs"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid) WITH CHECK ("print_jobs"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "restaurants_tenant_select" ON "restaurants" AS PERMISSIVE FOR SELECT TO "restaurantos_app" USING ("restaurants"."id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "restaurants_owner_update" ON "restaurants" AS PERMISSIVE FOR UPDATE TO "restaurantos_app" USING ("restaurants"."id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER') WITH CHECK ("restaurants"."id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER');--> statement-breakpoint
CREATE POLICY "memberships_tenant_select" ON "tenant_memberships" AS PERMISSIVE FOR SELECT TO "restaurantos_app" USING ("tenant_memberships"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "memberships_owner_write" ON "tenant_memberships" AS PERMISSIVE FOR ALL TO "restaurantos_app" USING ("tenant_memberships"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER') WITH CHECK ("tenant_memberships"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER');