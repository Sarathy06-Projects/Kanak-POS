CREATE TABLE IF NOT EXISTS "restaurant_tables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL REFERENCES "public"."restaurants"("id") ON DELETE cascade,
	"name" text NOT NULL,
	"section" text DEFAULT 'Main Hall' NOT NULL,
	"capacity" integer DEFAULT 4 NOT NULL,
	"status" text DEFAULT 'AVAILABLE' NOT NULL,
	"current_bill_id" uuid,
	"display_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "restaurant_tables" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "bill_items" ADD COLUMN IF NOT EXISTS "discount_type" text DEFAULT 'NONE' NOT NULL;--> statement-breakpoint
ALTER TABLE "bill_items" ADD COLUMN IF NOT EXISTS "discount_value_bps" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bill_items" ADD COLUMN IF NOT EXISTS "discount_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bill_items" ADD COLUMN IF NOT EXISTS "taxable_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bill_items" ADD COLUMN IF NOT EXISTS "tax_mode_snapshot" text DEFAULT 'EXCLUSIVE' NOT NULL;--> statement-breakpoint
ALTER TABLE "bill_items" ADD COLUMN IF NOT EXISTS "tax_rate_bps_snapshot" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bill_items" ADD COLUMN IF NOT EXISTS "tax_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bill_items" ADD COLUMN IF NOT EXISTS "cgst_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bill_items" ADD COLUMN IF NOT EXISTS "sgst_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bill_items" ADD COLUMN IF NOT EXISTS "igst_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "igst_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "gst_type_snapshot" text DEFAULT 'INTRA' NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "service_charge_rate_bps_snapshot" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "service_charge_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "item_discount_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "payment_splits" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "cash_tendered_paise" integer;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "change_due_paise" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "order_type" text DEFAULT 'TAKEAWAY' NOT NULL;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "table_id" uuid;--> statement-breakpoint
ALTER TABLE "bills" ADD COLUMN IF NOT EXISTS "table_name_snapshot" text;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "tax_mode" text;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "tax_rate_bps" integer;--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN IF NOT EXISTS "tax_mode" text;--> statement-breakpoint
ALTER TABLE "menu_items" ADD COLUMN IF NOT EXISTS "tax_rate_bps" integer;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "gst_type" text DEFAULT 'INTRA' NOT NULL;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "service_charge_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "service_charge_rate_bps" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN IF NOT EXISTS "enable_table_management" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "restaurant_tables_restaurant_idx" ON "restaurant_tables" USING btree ("restaurant_id","display_order");
