CREATE TABLE "message_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"billing_period" text NOT NULL,
	"message_category" text DEFAULT 'UTILITY' NOT NULL,
	"billable" boolean DEFAULT true NOT NULL,
	"provider_usage_meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "message_usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "receipt_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"bill_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"token_ciphertext" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "receipt_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "whatsapp_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"waba_id" text NOT NULL,
	"business_display_name" text NOT NULL,
	"connection_status" text DEFAULT 'CONNECTED' NOT NULL,
	"connection_mode" text DEFAULT 'META_CLOUD' NOT NULL,
	"auto_send_on_finalize" boolean DEFAULT false NOT NULL,
	"default_template_name" text DEFAULT 'bill_receipt_utility' NOT NULL,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"disconnected_at" timestamp with time zone,
	"last_successful_send_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "whatsapp_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "whatsapp_credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"whatsapp_account_id" uuid NOT NULL,
	"account_ref" text NOT NULL,
	"encrypted_access_token" text NOT NULL,
	"key_version" integer DEFAULT 1 NOT NULL,
	"token_type" text DEFAULT 'META_OAUTH' NOT NULL,
	"expires_at" timestamp with time zone,
	"rotated_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "whatsapp_credentials" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "whatsapp_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"bill_id" uuid NOT NULL,
	"phone_number_id" text NOT NULL,
	"recipient_phone_masked" text NOT NULL,
	"recipient_phone_ciphertext" text NOT NULL,
	"customer_consent" boolean DEFAULT true NOT NULL,
	"consent_captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	"template_name" text NOT NULL,
	"meta_message_id" text,
	"receipt_url" text NOT NULL,
	"status" text DEFAULT 'QUEUED' NOT NULL,
	"idempotency_key" text NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"next_retry_at" timestamp with time zone,
	"error_code" text,
	"error_message" text,
	"sent_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "whatsapp_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "whatsapp_numbers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"whatsapp_account_id" uuid NOT NULL,
	"phone_number_id" text NOT NULL,
	"masked_number" text NOT NULL,
	"display_number" text NOT NULL,
	"verification_status" text DEFAULT 'VERIFIED' NOT NULL,
	"quality_rating" text DEFAULT 'GREEN' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "whatsapp_numbers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "whatsapp_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"meta_template_name" text NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"category" text DEFAULT 'UTILITY' NOT NULL,
	"approval_status" text DEFAULT 'APPROVED' NOT NULL,
	"version" text DEFAULT '1' NOT NULL,
	"body_text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "whatsapp_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "whatsapp_webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid,
	"meta_event_id" text NOT NULL,
	"event_type" text DEFAULT 'status' NOT NULL,
	"payload_json" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"processing_status" text DEFAULT 'RECEIVED' NOT NULL,
	"error_details" text
);
--> statement-breakpoint
ALTER TABLE "whatsapp_webhook_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "message_usage" ADD CONSTRAINT "message_usage_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_usage" ADD CONSTRAINT "message_usage_message_id_whatsapp_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."whatsapp_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_links" ADD CONSTRAINT "receipt_links_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_links" ADD CONSTRAINT "receipt_links_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_accounts" ADD CONSTRAINT "whatsapp_accounts_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_credentials" ADD CONSTRAINT "whatsapp_credentials_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_credentials" ADD CONSTRAINT "whatsapp_credentials_whatsapp_account_id_whatsapp_accounts_id_fk" FOREIGN KEY ("whatsapp_account_id") REFERENCES "public"."whatsapp_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_bill_id_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_numbers" ADD CONSTRAINT "whatsapp_numbers_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_numbers" ADD CONSTRAINT "whatsapp_numbers_whatsapp_account_id_whatsapp_accounts_id_fk" FOREIGN KEY ("whatsapp_account_id") REFERENCES "public"."whatsapp_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_templates" ADD CONSTRAINT "whatsapp_templates_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_webhook_events" ADD CONSTRAINT "whatsapp_webhook_events_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "message_usage_message_idx" ON "message_usage" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "message_usage_restaurant_period_idx" ON "message_usage" USING btree ("restaurant_id","billing_period");--> statement-breakpoint
CREATE UNIQUE INDEX "receipt_links_token_hash_idx" ON "receipt_links" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "receipt_links_bill_idx" ON "receipt_links" USING btree ("restaurant_id","bill_id");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_accounts_restaurant_idx" ON "whatsapp_accounts" USING btree ("restaurant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_credentials_restaurant_idx" ON "whatsapp_credentials" USING btree ("restaurant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_messages_idempotency_idx" ON "whatsapp_messages" USING btree ("restaurant_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_messages_meta_id_idx" ON "whatsapp_messages" USING btree ("meta_message_id") WHERE "whatsapp_messages"."meta_message_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "whatsapp_messages_bill_idx" ON "whatsapp_messages" USING btree ("restaurant_id","bill_id");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_numbers_restaurant_phone_idx" ON "whatsapp_numbers" USING btree ("restaurant_id","phone_number_id");--> statement-breakpoint
CREATE INDEX "whatsapp_numbers_phone_id_idx" ON "whatsapp_numbers" USING btree ("phone_number_id");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_templates_unique_idx" ON "whatsapp_templates" USING btree ("restaurant_id","meta_template_name","language");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_webhook_events_meta_event_idx" ON "whatsapp_webhook_events" USING btree ("meta_event_id");--> statement-breakpoint
CREATE INDEX "whatsapp_webhook_events_restaurant_idx" ON "whatsapp_webhook_events" USING btree ("restaurant_id","received_at");--> statement-breakpoint
CREATE POLICY "message_usage_tenant_all" ON "message_usage" AS PERMISSIVE FOR ALL TO "restaurantos_app" USING ("message_usage"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid) WITH CHECK ("message_usage"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "receipt_links_tenant_all" ON "receipt_links" AS PERMISSIVE FOR ALL TO "restaurantos_app" USING ("receipt_links"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid) WITH CHECK ("receipt_links"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "whatsapp_accounts_tenant_select" ON "whatsapp_accounts" AS PERMISSIVE FOR SELECT TO "restaurantos_app" USING ("whatsapp_accounts"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "whatsapp_accounts_owner_write" ON "whatsapp_accounts" AS PERMISSIVE FOR ALL TO "restaurantos_app" USING ("whatsapp_accounts"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER') WITH CHECK ("whatsapp_accounts"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER');--> statement-breakpoint
CREATE POLICY "whatsapp_credentials_tenant_select" ON "whatsapp_credentials" AS PERMISSIVE FOR SELECT TO "restaurantos_app" USING ("whatsapp_credentials"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "whatsapp_credentials_owner_write" ON "whatsapp_credentials" AS PERMISSIVE FOR ALL TO "restaurantos_app" USING ("whatsapp_credentials"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER') WITH CHECK ("whatsapp_credentials"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER');--> statement-breakpoint
CREATE POLICY "whatsapp_messages_tenant_all" ON "whatsapp_messages" AS PERMISSIVE FOR ALL TO "restaurantos_app" USING ("whatsapp_messages"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid) WITH CHECK ("whatsapp_messages"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "whatsapp_numbers_tenant_select" ON "whatsapp_numbers" AS PERMISSIVE FOR SELECT TO "restaurantos_app" USING ("whatsapp_numbers"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "whatsapp_numbers_owner_write" ON "whatsapp_numbers" AS PERMISSIVE FOR ALL TO "restaurantos_app" USING ("whatsapp_numbers"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER') WITH CHECK ("whatsapp_numbers"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER');--> statement-breakpoint
CREATE POLICY "whatsapp_templates_tenant_select" ON "whatsapp_templates" AS PERMISSIVE FOR SELECT TO "restaurantos_app" USING ("whatsapp_templates"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "whatsapp_templates_owner_write" ON "whatsapp_templates" AS PERMISSIVE FOR ALL TO "restaurantos_app" USING ("whatsapp_templates"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER') WITH CHECK ("whatsapp_templates"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid AND current_setting('app.current_role', true) = 'OWNER');--> statement-breakpoint
CREATE POLICY "whatsapp_webhook_events_tenant_select" ON "whatsapp_webhook_events" AS PERMISSIVE FOR SELECT TO "restaurantos_app" USING ("whatsapp_webhook_events"."restaurant_id" = nullif(current_setting('app.current_tenant_id', true), '')::uuid);