-- Ensure compliance, receipt visibility, and printer management columns exist
ALTER TABLE public.restaurants
  ADD COLUMN IF NOT EXISTS fssai_number text,
  ADD COLUMN IF NOT EXISTS show_phone_on_receipt boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_gstin_on_receipt boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_fssai_on_receipt boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS default_receipt_printer_id uuid,
  ADD COLUMN IF NOT EXISTS default_kitchen_printer_id uuid,
  ADD COLUMN IF NOT EXISTS auto_print_after_billing boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS print_copies integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS enable_cut_command boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_receipt_logo boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_receipt_address boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_receipt_invoice_number boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_receipt_payment_details boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_receipt_qr_code boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS receipt_custom_width_mm integer NOT NULL DEFAULT 80,
  ADD COLUMN IF NOT EXISTS receipt_header_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS show_receipt_gst_details boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_receipt_customer_info boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_receipt_cashier_info boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS gst_type text NOT NULL DEFAULT 'INTRA',
  ADD COLUMN IF NOT EXISTS service_charge_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS service_charge_rate_bps integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS enable_table_management boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS kot_template_config jsonb NOT NULL DEFAULT '{"paperWidth":"80mm","headerTitle":"KITCHEN ORDER TICKET","stationLabel":"MAIN KITCHEN","showKotNumber":true,"showOrderType":true,"showTableNumber":true,"showTimestamp":true,"showModifiers":true,"showSpecialInstructions":true,"showStationName":true,"enableCutCommand":true,"fontSize":"NORMAL","footerText":""}'::jsonb,
  ADD COLUMN IF NOT EXISTS print_routing_config jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS printer_id uuid,
  ADD COLUMN IF NOT EXISTS tax_mode text,
  ADD COLUMN IF NOT EXISTS tax_rate_bps integer;

ALTER TABLE public.menu_items
  ADD COLUMN IF NOT EXISTS tax_mode text,
  ADD COLUMN IF NOT EXISTS tax_rate_bps integer;

ALTER TABLE public.bills
  ADD COLUMN IF NOT EXISTS igst_paise integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gst_type_snapshot text NOT NULL DEFAULT 'INTRA',
  ADD COLUMN IF NOT EXISTS service_charge_rate_bps_snapshot integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS service_charge_paise integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS item_discount_paise integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_splits jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS cash_tendered_paise integer,
  ADD COLUMN IF NOT EXISTS change_due_paise integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS order_type text NOT NULL DEFAULT 'TAKEAWAY',
  ADD COLUMN IF NOT EXISTS table_id uuid,
  ADD COLUMN IF NOT EXISTS table_name_snapshot text;

ALTER TABLE public.bill_items
  ADD COLUMN IF NOT EXISTS discount_type text NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS discount_value_bps integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_paise integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS taxable_paise integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_mode_snapshot text NOT NULL DEFAULT 'EXCLUSIVE',
  ADD COLUMN IF NOT EXISTS tax_rate_bps_snapshot integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_paise integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cgst_paise integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sgst_paise integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS igst_paise integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.restaurant_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  section text NOT NULL DEFAULT 'Main Hall',
  capacity integer NOT NULL DEFAULT 4,
  status text NOT NULL DEFAULT 'AVAILABLE',
  current_bill_id uuid,
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.print_jobs
  ADD COLUMN IF NOT EXISTS printer_id uuid,
  ADD COLUMN IF NOT EXISTS printer_name_snapshot text,
  ADD COLUMN IF NOT EXISTS print_purpose text NOT NULL DEFAULT 'RECEIPT',
  ADD COLUMN IF NOT EXISTS protocol text NOT NULL DEFAULT 'BROWSER',
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS bridge_job_id text,
  ADD COLUMN IF NOT EXISTS routing_decision jsonb,
  ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz;

CREATE TABLE IF NOT EXISTS public.print_bridges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  platform text NOT NULL DEFAULT 'WINDOWS',
  local_endpoint text NOT NULL DEFAULT 'http://127.0.0.1:17420',
  status text NOT NULL DEFAULT 'PENDING_PAIRING',
  token_hash text,
  pairing_code_hash text,
  pairing_code_expires_at timestamptz,
  app_version text,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.restaurant_printers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  manufacturer text NOT NULL DEFAULT 'Generic',
  model text NOT NULL DEFAULT 'Generic ESC/POS',
  model_match_type text NOT NULL DEFAULT 'LISTED',
  connection_type text NOT NULL,
  protocol text NOT NULL DEFAULT 'ESC_POS',
  paper_width text NOT NULL DEFAULT '80mm',
  assigned_role text NOT NULL DEFAULT 'RECEIPT',
  location text NOT NULL DEFAULT 'Main Counter',
  assigned_purposes jsonb NOT NULL DEFAULT '["RECEIPT"]'::jsonb,
  is_default boolean NOT NULL DEFAULT false,
  backup_printer_id uuid,
  connection_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  encrypted_secret text,
  capabilities jsonb NOT NULL DEFAULT '{}'::jsonb,
  connection_status text NOT NULL DEFAULT 'REQUIRES_SETUP',
  last_error text,
  last_connected_at timestamptz,
  last_test_print_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.restaurant_printers
  ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT 'Main Counter',
  ADD COLUMN IF NOT EXISTS assigned_purposes jsonb NOT NULL DEFAULT '["RECEIPT"]'::jsonb;

CREATE TABLE IF NOT EXISTS public.print_job_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  print_job_id uuid NOT NULL REFERENCES public.print_jobs(id) ON DELETE CASCADE,
  printer_id uuid,
  attempt_number integer NOT NULL DEFAULT 1,
  status text NOT NULL,
  adapter text NOT NULL,
  error_code text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Force RLS so even table owners cannot accidentally bypass when role switches,
-- and grant restricted app role access to public schema tables.
GRANT USAGE ON SCHEMA public TO restaurantos_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO restaurantos_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO restaurantos_app;

ALTER TABLE public.restaurants FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.bills FORCE ROW LEVEL SECURITY;
ALTER TABLE public.bill_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.print_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_numbers FORCE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_credentials FORCE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_templates FORCE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_links FORCE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages FORCE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_webhook_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.message_usage FORCE ROW LEVEL SECURITY;
ALTER TABLE public.print_bridges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.print_bridges FORCE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_printers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_printers FORCE ROW LEVEL SECURITY;
ALTER TABLE public.print_job_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.print_job_attempts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_tables FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'print_bridges' AND policyname = 'print_bridges_tenant_all') THEN
    CREATE POLICY print_bridges_tenant_all ON public.print_bridges AS PERMISSIVE FOR ALL TO restaurantos_app
      USING (restaurant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid)
      WITH CHECK (restaurant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'restaurant_printers' AND policyname = 'restaurant_printers_tenant_all') THEN
    CREATE POLICY restaurant_printers_tenant_all ON public.restaurant_printers AS PERMISSIVE FOR ALL TO restaurantos_app
      USING (restaurant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid)
      WITH CHECK (restaurant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'print_job_attempts' AND policyname = 'print_job_attempts_tenant_all') THEN
    CREATE POLICY print_job_attempts_tenant_all ON public.print_job_attempts AS PERMISSIVE FOR ALL TO restaurantos_app
      USING (restaurant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid)
      WITH CHECK (restaurant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'restaurant_tables' AND policyname = 'restaurant_tables_tenant_all') THEN
    CREATE POLICY restaurant_tables_tenant_all ON public.restaurant_tables AS PERMISSIVE FOR ALL TO restaurantos_app
      USING (restaurant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid)
      WITH CHECK (restaurant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.virtual_printers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  profile text NOT NULL DEFAULT 'GENERIC_80MM',
  paper_width text NOT NULL DEFAULT '80mm',
  printable_width_mm integer NOT NULL DEFAULT 72,
  columns_per_line integer NOT NULL DEFAULT 48,
  connection_type text NOT NULL DEFAULT 'USB',
  is_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.restaurant_printers
  ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT 'Main Counter',
  ADD COLUMN IF NOT EXISTS assigned_purposes jsonb NOT NULL DEFAULT '["RECEIPT"]'::jsonb;

CREATE TABLE IF NOT EXISTS public.virtual_printer_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  printer_id uuid REFERENCES public.virtual_printers(id) ON DELETE SET NULL,
  bill_id uuid,
  is_simulated boolean NOT NULL DEFAULT true,
  source_type text NOT NULL DEFAULT 'SAMPLE_BILL',
  bill_ref_label text NOT NULL DEFAULT 'SAMPLE-001',
  printer_name_snapshot text NOT NULL,
  paper_width text NOT NULL DEFAULT '80mm',
  connection_type text NOT NULL DEFAULT 'USB',
  status text NOT NULL DEFAULT 'QUEUED',
  job_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_message text,
  retry_count integer NOT NULL DEFAULT 0,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.virtual_printer_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  paper_width text NOT NULL DEFAULT '80mm',
  print_logo boolean NOT NULL DEFAULT true,
  print_gst boolean NOT NULL DEFAULT true,
  print_qr_code boolean NOT NULL DEFAULT true,
  print_barcode boolean NOT NULL DEFAULT false,
  footer_text text NOT NULL DEFAULT 'Thank you for dining with us!',
  character_spacing integer NOT NULL DEFAULT 0,
  line_spacing integer NOT NULL DEFAULT 30,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.virtual_printers, public.virtual_printer_jobs, public.virtual_printer_settings TO restaurantos_app;

ALTER TABLE public.virtual_printers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.virtual_printers FORCE ROW LEVEL SECURITY;
ALTER TABLE public.virtual_printer_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.virtual_printer_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.virtual_printer_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.virtual_printer_settings FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'virtual_printers' AND policyname = 'virtual_printers_tenant_all') THEN
    CREATE POLICY virtual_printers_tenant_all ON public.virtual_printers AS PERMISSIVE FOR ALL TO restaurantos_app
      USING (restaurant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid)
      WITH CHECK (restaurant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'virtual_printer_jobs' AND policyname = 'virtual_printer_jobs_tenant_all') THEN
    CREATE POLICY virtual_printer_jobs_tenant_all ON public.virtual_printer_jobs AS PERMISSIVE FOR ALL TO restaurantos_app
      USING (restaurant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid)
      WITH CHECK (restaurant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'virtual_printer_settings' AND policyname = 'virtual_printer_settings_tenant_all') THEN
    CREATE POLICY virtual_printer_settings_tenant_all ON public.virtual_printer_settings AS PERMISSIVE FOR ALL TO restaurantos_app
      USING (restaurant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid)
      WITH CHECK (restaurant_id = nullif(current_setting('app.current_tenant_id', true), '')::uuid);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS virtual_printers_restaurant_idx
  ON public.virtual_printers (restaurant_id, created_at);
CREATE INDEX IF NOT EXISTS virtual_printer_jobs_restaurant_created_idx
  ON public.virtual_printer_jobs (restaurant_id, created_at);
CREATE INDEX IF NOT EXISTS virtual_printer_jobs_restaurant_status_idx
  ON public.virtual_printer_jobs (restaurant_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS virtual_printer_settings_restaurant_idx
  ON public.virtual_printer_settings (restaurant_id);

-- Concurrency-safe, tenant-scoped atomic bill number allocator.
-- Uses SECURITY DEFINER so both OWNER and CASHIER roles can allocate the next
-- sequential bill number on finalization without opening direct UPDATE on restaurants.
CREATE OR REPLACE FUNCTION public.allocate_next_bill_number(p_restaurant_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ctx_tenant text;
  v_prefix text;
  v_seq integer;
BEGIN
  v_ctx_tenant := nullif(current_setting('app.current_tenant_id', true), '');
  IF current_user <> 'neondb_owner' AND (v_ctx_tenant IS NULL OR v_ctx_tenant::uuid <> p_restaurant_id) THEN
    RAISE EXCEPTION 'Tenant context mismatch during bill number allocation';
  END IF;

  UPDATE public.restaurants
  SET next_bill_seq = next_bill_seq + 1,
      updated_at = now()
  WHERE id = p_restaurant_id
  RETURNING bill_prefix, next_bill_seq - 1 INTO v_prefix, v_seq;

  IF v_seq IS NULL THEN
    RAISE EXCEPTION 'Restaurant not found for bill number allocation';
  END IF;

  RETURN v_prefix || '-' || lpad(v_seq::text, 4, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.allocate_next_bill_number(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.allocate_next_bill_number(uuid) TO restaurantos_app;

-- Enforce bill immutability at the database level:
-- 1) DRAFT bills can be edited or finalized (DRAFT -> FINALIZED).
-- 2) FINALIZED bills CANNOT have amounts, items, or bill_number silently edited.
--    They can ONLY transition FINALIZED -> CANCELLED by an OWNER (or admin/migration role).
-- 3) CANCELLED bills are completely immutable.
CREATE OR REPLACE FUNCTION public.enforce_bill_immutability()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Cannot delete a % bill', OLD.status;
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Cancelled bills are immutable';
  END IF;

  IF OLD.status = 'FINALIZED' THEN
    -- Allow ONLY transition to CANCELLED with immutable financial fields
    IF NEW.status <> 'CANCELLED' THEN
      RAISE EXCEPTION 'Finalized bills are immutable and cannot be modified';
    END IF;

    IF current_user <> 'neondb_owner' AND current_setting('app.current_role', true) <> 'OWNER' THEN
      RAISE EXCEPTION 'Only restaurant owners can cancel a finalized bill';
    END IF;

    IF NEW.restaurant_id <> OLD.restaurant_id
       OR NEW.bill_number IS DISTINCT FROM OLD.bill_number
       OR NEW.subtotal_paise <> OLD.subtotal_paise
       OR NEW.discount_type <> OLD.discount_type
       OR NEW.discount_value_bps <> OLD.discount_value_bps
       OR NEW.discount_paise <> OLD.discount_paise
       OR NEW.taxable_paise <> OLD.taxable_paise
       OR NEW.tax_paise <> OLD.tax_paise
       OR NEW.cgst_paise <> OLD.cgst_paise
       OR NEW.sgst_paise <> OLD.sgst_paise
       OR NEW.igst_paise <> OLD.igst_paise
       OR NEW.service_charge_paise <> OLD.service_charge_paise
       OR NEW.item_discount_paise <> OLD.item_discount_paise
       OR NEW.round_off_paise <> OLD.round_off_paise
       OR NEW.total_paise <> OLD.total_paise
       OR NEW.payment_method <> OLD.payment_method
       OR NEW.cash_tendered_paise IS DISTINCT FROM OLD.cash_tendered_paise
       OR NEW.change_due_paise <> OLD.change_due_paise
       OR NEW.finalized_at IS DISTINCT FROM OLD.finalized_at
       OR NEW.created_by_user_id <> OLD.created_by_user_id THEN
      RAISE EXCEPTION 'Cannot alter financial snapshot of a finalized bill during cancellation';
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bills_immutability ON public.bills;
CREATE TRIGGER trg_bills_immutability
BEFORE UPDATE OR DELETE ON public.bills
FOR EACH ROW
EXECUTE FUNCTION public.enforce_bill_immutability();

-- Prevent inserting, modifying, or deleting bill_items once parent bill is FINALIZED or CANCELLED
CREATE OR REPLACE FUNCTION public.enforce_bill_items_immutability()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_bill_id uuid;
  v_status text;
BEGIN
  v_bill_id := COALESCE(NEW.bill_id, OLD.bill_id);
  SELECT status INTO v_status FROM public.bills WHERE id = v_bill_id;

  IF v_status IS NOT NULL AND v_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Cannot modify line items of a % bill', v_status;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bill_items_immutability ON public.bill_items;
CREATE TRIGGER trg_bill_items_immutability
BEFORE INSERT OR UPDATE OR DELETE ON public.bill_items
FOR EACH ROW
EXECUTE FUNCTION public.enforce_bill_items_immutability();

-- Customer-safe public digital receipt lookup by unguessable SHA-256 token hash.
-- Returns null when missing, expired, or revoked, without exposing tenant IDs or bill UUIDs.
CREATE OR REPLACE FUNCTION public.get_public_receipt_by_hash(p_token_hash text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_link RECORD;
  v_bill RECORD;
  v_rest RECORD;
  v_items jsonb;
BEGIN
  SELECT id, restaurant_id, bill_id, expires_at, revoked_at
  INTO v_link
  FROM public.receipt_links
  WHERE token_hash = p_token_hash
  LIMIT 1;

  IF NOT FOUND OR v_link.revoked_at IS NOT NULL OR v_link.expires_at < now() THEN
    RETURN NULL;
  END IF;

  SELECT bill_number, status, finalized_at, created_at,
         subtotal_paise, discount_paise, item_discount_paise, service_charge_paise,
         taxable_paise, tax_paise, cgst_paise, sgst_paise, igst_paise, round_off_paise, total_paise,
         tax_mode_snapshot, tax_label_snapshot, tax_rate_bps_snapshot, split_gst_snapshot,
         gst_type_snapshot, currency, payment_method, payment_splits,
         cash_tendered_paise, change_due_paise, order_type, table_name_snapshot, customer_name
  INTO v_bill
  FROM public.bills
  WHERE id = v_link.bill_id AND restaurant_id = v_link.restaurant_id
  LIMIT 1;

  IF NOT FOUND OR v_bill.status = 'DRAFT' THEN
    RETURN NULL;
  END IF;

  SELECT name, address, phone, gstin, fssai_number,
         show_phone_on_receipt, show_gstin_on_receipt, show_fssai_on_receipt,
         receipt_footer, receipt_paper_width, timezone
  INTO v_rest
  FROM public.restaurants
  WHERE id = v_link.restaurant_id
  LIMIT 1;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'itemName', item_name_snapshot,
        'unitPricePaise', unit_price_paise_snapshot,
        'quantity', quantity,
        'discountPaise', discount_paise,
        'taxablePaise', taxable_paise,
        'taxRateBps', tax_rate_bps_snapshot,
        'taxMode', tax_mode_snapshot,
        'taxPaise', tax_paise,
        'cgstPaise', cgst_paise,
        'sgstPaise', sgst_paise,
        'igstPaise', igst_paise,
        'lineTotalPaise', line_total_paise
      )
      ORDER BY created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.bill_items
  WHERE bill_id = v_link.bill_id AND restaurant_id = v_link.restaurant_id;

  RETURN jsonb_build_object(
    'billNumber', v_bill.bill_number,
    'status', v_bill.status,
    'finalizedAt', v_bill.finalized_at,
    'createdAt', v_bill.created_at,
    'subtotalPaise', v_bill.subtotal_paise,
    'discountPaise', v_bill.discount_paise,
    'itemDiscountPaise', v_bill.item_discount_paise,
    'serviceChargePaise', v_bill.service_charge_paise,
    'taxablePaise', v_bill.taxable_paise,
    'taxPaise', v_bill.tax_paise,
    'cgstPaise', v_bill.cgst_paise,
    'sgstPaise', v_bill.sgst_paise,
    'igstPaise', v_bill.igst_paise,
    'roundOffPaise', v_bill.round_off_paise,
    'totalPaise', v_bill.total_paise,
    'taxMode', v_bill.tax_mode_snapshot,
    'taxLabel', v_bill.tax_label_snapshot,
    'taxRateBps', v_bill.tax_rate_bps_snapshot,
    'splitGst', v_bill.split_gst_snapshot,
    'gstType', v_bill.gst_type_snapshot,
    'currency', v_bill.currency,
    'paymentMethod', v_bill.payment_method,
    'paymentSplits', v_bill.payment_splits,
    'cashTenderedPaise', v_bill.cash_tendered_paise,
    'changeDuePaise', v_bill.change_due_paise,
    'orderType', v_bill.order_type,
    'tableName', v_bill.table_name_snapshot,
    'customerName', v_bill.customer_name,
    'restaurantName', v_rest.name,
    'restaurantAddress', v_rest.address,
    'restaurantPhone', CASE WHEN v_rest.show_phone_on_receipt THEN v_rest.phone ELSE NULL END,
    'restaurantGstin', CASE WHEN v_rest.show_gstin_on_receipt THEN v_rest.gstin ELSE NULL END,
    'restaurantFssai', CASE WHEN v_rest.show_fssai_on_receipt THEN v_rest.fssai_number ELSE NULL END,
    'receiptFooter', v_rest.receipt_footer,
    'receiptPaperWidth', v_rest.receipt_paper_width,
    'timezone', v_rest.timezone,
    'expiresAt', v_link.expires_at,
    'items', v_items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_receipt_by_hash(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_receipt_by_hash(text) TO restaurantos_app;
GRANT EXECUTE ON FUNCTION public.get_public_receipt_by_hash(text) TO neondb_owner;

-- Performance indexes for bill filtering, dashboard aggregates, print jobs, and WhatsApp lookups
CREATE INDEX IF NOT EXISTS bills_restaurant_status_finalized_idx
  ON public.bills (restaurant_id, status, finalized_at);
CREATE INDEX IF NOT EXISTS print_jobs_restaurant_created_idx
  ON public.print_jobs (restaurant_id, created_at);
CREATE INDEX IF NOT EXISTS print_jobs_restaurant_status_idx
  ON public.print_jobs (restaurant_id, status, created_at);
CREATE INDEX IF NOT EXISTS print_bridges_restaurant_idx
  ON public.print_bridges (restaurant_id);
CREATE UNIQUE INDEX IF NOT EXISTS print_bridges_token_hash_idx
  ON public.print_bridges (token_hash);
CREATE INDEX IF NOT EXISTS restaurant_printers_restaurant_idx
  ON public.restaurant_printers (restaurant_id);
CREATE INDEX IF NOT EXISTS restaurant_printers_role_idx
  ON public.restaurant_printers (restaurant_id, assigned_role, is_default);
CREATE INDEX IF NOT EXISTS print_job_attempts_job_idx
  ON public.print_job_attempts (restaurant_id, print_job_id, attempt_number);
CREATE INDEX IF NOT EXISTS tenant_subscriptions_restaurant_status_idx
  ON public.tenant_subscriptions (restaurant_id, status);
CREATE INDEX IF NOT EXISTS whatsapp_messages_restaurant_bill_created_idx
  ON public.whatsapp_messages (restaurant_id, bill_id, created_at);
CREATE INDEX IF NOT EXISTS whatsapp_messages_restaurant_created_idx
  ON public.whatsapp_messages (restaurant_id, created_at);
