import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgRole,
  pgSchema,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// Reference Neon Managed Better Auth schema (read-only foreign key target)
export const neonAuthSchema = pgSchema('neon_auth');

export const neonAuthUsers = neonAuthSchema.table('user', {
  id: uuid('id').primaryKey().notNull(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  emailVerified: boolean('emailVerified').notNull(),
  image: text('image'),
});

// Restricted application role (LOGIN, NOBYPASSRLS) used by all tenant-scoped API transactions
export const appRole = pgRole('restaurantos_app').existing();

const currentTenantIdSql = sql`nullif(current_setting('app.current_tenant_id', true), '')::uuid`;
const isOwnerRoleSql = sql`current_setting('app.current_role', true) = 'OWNER'`;

export const restaurants = pgTable(
  'restaurants',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    name: text('name').notNull(),
    address: text('address'),
    phone: text('phone'),
    logoKey: text('logo_key'),
    logoUrl: text('logo_url'),
    gstin: text('gstin'),
    fssaiNumber: text('fssai_number'),
    showPhoneOnReceipt: boolean('show_phone_on_receipt').default(true).notNull(),
    showGstinOnReceipt: boolean('show_gstin_on_receipt').default(true).notNull(),
    showFssaiOnReceipt: boolean('show_fssai_on_receipt').default(true).notNull(),
    currency: text('currency').default('INR').notNull(),
    timezone: text('timezone').default('Asia/Kolkata').notNull(),
    taxMode: text('tax_mode').default('EXCLUSIVE').notNull(), // NONE | EXCLUSIVE | INCLUSIVE
    taxLabel: text('tax_label').default('GST').notNull(),
    taxRateBps: integer('tax_rate_bps').default(500).notNull(),
    splitGst: boolean('split_gst').default(true).notNull(),
    gstType: text('gst_type').default('INTRA').notNull(), // INTRA | INTER
    serviceChargeEnabled: boolean('service_charge_enabled').default(false).notNull(),
    serviceChargeRateBps: integer('service_charge_rate_bps').default(0).notNull(),
    enableTableManagement: boolean('enable_table_management').default(false).notNull(),
    maxDiscountPercentBps: integer('max_discount_percent_bps').default(2500).notNull(),
    roundToNearestRupee: boolean('round_to_nearest_rupee').default(false).notNull(),
    receiptFooter: text('receipt_footer').default('Thank you for visiting!').notNull(),
    receiptHeaderText: text('receipt_header_text').default('').notNull(),
    receiptPaperWidth: text('receipt_paper_width').default('80mm').notNull(), // 58mm | 80mm | CUSTOM
    receiptCustomWidthMm: integer('receipt_custom_width_mm').default(80).notNull(),
    receiptMarginMm: integer('receipt_margin_mm').default(2).notNull(),
    receiptAlignment: text('receipt_alignment').default('CENTER').notNull(), // LEFT | CENTER
    printerRoute: text('printer_route').default('BROWSER').notNull(), // BROWSER | EDGE_HUB
    printerName: text('printer_name').default('OS Print Dialog').notNull(),
    defaultReceiptPrinterId: uuid('default_receipt_printer_id'),
    defaultKitchenPrinterId: uuid('default_kitchen_printer_id'),
    autoPrintAfterBilling: boolean('auto_print_after_billing').default(false).notNull(),
    printCopies: integer('print_copies').default(1).notNull(),
    enableCutCommand: boolean('enable_cut_command').default(true).notNull(),
    showReceiptLogo: boolean('show_receipt_logo').default(true).notNull(),
    showReceiptAddress: boolean('show_receipt_address').default(true).notNull(),
    showReceiptInvoiceNumber: boolean('show_receipt_invoice_number').default(true).notNull(),
    showReceiptPaymentDetails: boolean('show_receipt_payment_details').default(true).notNull(),
    showReceiptGstDetails: boolean('show_receipt_gst_details').default(true).notNull(),
    showReceiptCustomerInfo: boolean('show_receipt_customer_info').default(true).notNull(),
    showReceiptCashierInfo: boolean('show_receipt_cashier_info').default(true).notNull(),
    showReceiptQrCode: boolean('show_receipt_qr_code').default(false).notNull(),
    kotTemplateConfig: jsonb('kot_template_config')
      .$type<{
        paperWidth: '58mm' | '80mm';
        headerTitle: string;
        stationLabel: string;
        showKotNumber: boolean;
        showOrderType: boolean;
        showTableNumber: boolean;
        showTimestamp: boolean;
        showModifiers: boolean;
        showSpecialInstructions: boolean;
        showStationName: boolean;
        enableCutCommand: boolean;
        fontSize: 'NORMAL' | 'LARGE';
        footerText: string;
      }>()
      .default({
        paperWidth: '80mm',
        headerTitle: 'KITCHEN ORDER TICKET',
        stationLabel: 'MAIN KITCHEN',
        showKotNumber: true,
        showOrderType: true,
        showTableNumber: true,
        showTimestamp: true,
        showModifiers: true,
        showSpecialInstructions: true,
        showStationName: true,
        enableCutCommand: true,
        fontSize: 'NORMAL',
        footerText: '',
      })
      .notNull(),
    printRoutingConfig: jsonb('print_routing_config')
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    billPrefix: text('bill_prefix').default('INV').notNull(),
    nextBillSeq: integer('next_bill_seq').default(1).notNull(),
    cashierJoinCode: text('cashier_join_code'),
    cashierJoinEnabled: boolean('cashier_join_enabled').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('restaurants_cashier_join_code_idx').on(table.cashierJoinCode),
    pgPolicy('restaurants_tenant_select', {
      for: 'select',
      to: appRole,
      using: sql`${table.id} = ${currentTenantIdSql}`,
    }),
    pgPolicy('restaurants_owner_update', {
      for: 'update',
      to: appRole,
      using: sql`${table.id} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
      withCheck: sql`${table.id} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
    }),
  ]
);

export const tenantMemberships = pgTable(
  'tenant_memberships',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => neonAuthUsers.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // OWNER | CASHIER
    status: text('status').default('ACTIVE').notNull(), // ACTIVE | REVOKED
    displayName: text('display_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('tenant_memberships_restaurant_user_idx').on(table.restaurantId, table.userId),
    index('tenant_memberships_user_idx').on(table.userId),
    pgPolicy('memberships_tenant_select', {
      for: 'select',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
    pgPolicy('memberships_owner_write', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
    }),
  ]
);

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    printerId: uuid('printer_id'),
    taxMode: text('tax_mode'), // nullable: NONE | EXCLUSIVE | INCLUSIVE (null = inherit restaurant)
    taxRateBps: integer('tax_rate_bps'), // nullable: null = inherit restaurant
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('categories_restaurant_order_idx').on(table.restaurantId, table.displayOrder),
    pgPolicy('categories_tenant_select', {
      for: 'select',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
    pgPolicy('categories_owner_insert', {
      for: 'insert',
      to: appRole,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
    }),
    pgPolicy('categories_owner_update', {
      for: 'update',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
    }),
    pgPolicy('categories_owner_delete', {
      for: 'delete',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
    }),
  ]
);

export const menuItems = pgTable(
  'menu_items',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    pricePaise: integer('price_paise').notNull(),
    isAvailable: boolean('is_available').default(true).notNull(),
    taxMode: text('tax_mode'), // nullable: NONE | EXCLUSIVE | INCLUSIVE (null = inherit category/restaurant)
    taxRateBps: integer('tax_rate_bps'), // nullable: null = inherit category/restaurant
    description: text('description'),
    imageUrl: text('image_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('menu_items_restaurant_cat_idx').on(table.restaurantId, table.categoryId),
    pgPolicy('menu_items_tenant_select', {
      for: 'select',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
    pgPolicy('menu_items_owner_insert', {
      for: 'insert',
      to: appRole,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
    }),
    pgPolicy('menu_items_owner_update', {
      for: 'update',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
    }),
    pgPolicy('menu_items_owner_delete', {
      for: 'delete',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
    }),
  ]
);

export const bills = pgTable(
  'bills',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    billNumber: text('bill_number'),
    status: text('status').default('DRAFT').notNull(), // DRAFT | FINALIZED | CANCELLED
    idempotencyKey: text('idempotency_key'),
    subtotalPaise: integer('subtotal_paise').notNull(),
    discountType: text('discount_type').default('NONE').notNull(),
    discountValueBps: integer('discount_value_bps').default(0).notNull(),
    discountPaise: integer('discount_paise').default(0).notNull(),
    taxablePaise: integer('taxable_paise').notNull(),
    taxPaise: integer('tax_paise').default(0).notNull(),
    cgstPaise: integer('cgst_paise').default(0).notNull(),
    sgstPaise: integer('sgst_paise').default(0).notNull(),
    igstPaise: integer('igst_paise').default(0).notNull(),
    gstTypeSnapshot: text('gst_type_snapshot').default('INTRA').notNull(),
    serviceChargeRateBpsSnapshot: integer('service_charge_rate_bps_snapshot').default(0).notNull(),
    serviceChargePaise: integer('service_charge_paise').default(0).notNull(),
    itemDiscountPaise: integer('item_discount_paise').default(0).notNull(),
    roundOffPaise: integer('round_off_paise').default(0).notNull(),
    totalPaise: integer('total_paise').notNull(),
    taxModeSnapshot: text('tax_mode_snapshot').notNull(),
    taxLabelSnapshot: text('tax_label_snapshot').notNull(),
    taxRateBpsSnapshot: integer('tax_rate_bps_snapshot').notNull(),
    splitGstSnapshot: boolean('split_gst_snapshot').notNull(),
    currency: text('currency').default('INR').notNull(),
    paymentMethod: text('payment_method').default('CASH').notNull(), // CASH | UPI | CARD | SPLIT
    paymentSplits: jsonb('payment_splits')
      .$type<Array<{ method: 'CASH' | 'UPI' | 'CARD'; amountPaise: number }>>()
      .default([])
      .notNull(),
    cashTenderedPaise: integer('cash_tendered_paise'),
    changeDuePaise: integer('change_due_paise').default(0).notNull(),
    orderType: text('order_type').default('TAKEAWAY').notNull(), // DINE_IN | TAKEAWAY | DELIVERY
    tableId: uuid('table_id'),
    tableNameSnapshot: text('table_name_snapshot'),
    customerName: text('customer_name'),
    billNote: text('bill_note'),
    createdByUserId: uuid('created_by_user_id').notNull(),
    createdByName: text('created_by_name').notNull(),
    finalizedAt: timestamp('finalized_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByUserId: uuid('cancelled_by_user_id'),
    cancelledByName: text('cancelled_by_name'),
    cancellationReason: text('cancellation_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('bills_restaurant_bill_number_idx')
      .on(table.restaurantId, table.billNumber)
      .where(sql`${table.billNumber} IS NOT NULL`),
    uniqueIndex('bills_restaurant_idempotency_idx')
      .on(table.restaurantId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    index('bills_restaurant_created_idx').on(table.restaurantId, table.createdAt),
    index('bills_restaurant_status_finalized_idx').on(
      table.restaurantId,
      table.status,
      table.finalizedAt
    ),
    pgPolicy('bills_tenant_select', {
      for: 'select',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
    pgPolicy('bills_tenant_insert', {
      for: 'insert',
      to: appRole,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
    pgPolicy('bills_tenant_update', {
      for: 'update',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
    pgPolicy('bills_draft_delete', {
      for: 'delete',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${table.status} = 'DRAFT'`,
    }),
  ]
);

export const billItems = pgTable(
  'bill_items',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id, { onDelete: 'cascade' }),
    menuItemId: uuid('menu_item_id').references(() => menuItems.id, { onDelete: 'set null' }),
    itemNameSnapshot: text('item_name_snapshot').notNull(),
    unitPricePaiseSnapshot: integer('unit_price_paise_snapshot').notNull(),
    quantity: integer('quantity').notNull(),
    discountType: text('discount_type').default('NONE').notNull(), // NONE | PERCENT | FLAT
    discountValueBps: integer('discount_value_bps').default(0).notNull(),
    discountPaise: integer('discount_paise').default(0).notNull(),
    taxablePaise: integer('taxable_paise').default(0).notNull(),
    taxModeSnapshot: text('tax_mode_snapshot').default('EXCLUSIVE').notNull(),
    taxRateBpsSnapshot: integer('tax_rate_bps_snapshot').default(0).notNull(),
    taxPaise: integer('tax_paise').default(0).notNull(),
    cgstPaise: integer('cgst_paise').default(0).notNull(),
    sgstPaise: integer('sgst_paise').default(0).notNull(),
    igstPaise: integer('igst_paise').default(0).notNull(),
    taxTreatmentSnapshot: text('tax_treatment_snapshot').notNull(),
    lineTotalPaise: integer('line_total_paise').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('bill_items_bill_idx').on(table.billId),
    pgPolicy('bill_items_tenant_select', {
      for: 'select',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
    pgPolicy('bill_items_tenant_insert', {
      for: 'insert',
      to: appRole,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
    pgPolicy('bill_items_draft_delete', {
      for: 'delete',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
  ]
);

export const printJobs = pgTable(
  'print_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    billId: uuid('bill_id').references(() => bills.id, { onDelete: 'cascade' }),
    printerId: uuid('printer_id'),
    printerNameSnapshot: text('printer_name_snapshot'),
    printPurpose: text('print_purpose').default('RECEIPT').notNull(), // RECEIPT | KITCHEN | COUNTER | BACKUP | TEST
    protocol: text('protocol').default('BROWSER').notNull(), // ESC_POS | STAR_PRNT | WINDOWS_DRIVER | BROWSER
    jobType: text('job_type').notNull(), // INITIAL | REPRINT | TEST
    printerRoute: text('printer_route').notNull(), // BROWSER | EDGE_HUB
    paperWidth: text('paper_width').notNull(), // 58mm | 80mm
    status: text('status').notNull(), // PENDING | QUEUED | SENT | PRINTED | FAILED | UNKNOWN
    attempts: integer('attempts').default(1).notNull(),
    idempotencyKey: text('idempotency_key'),
    bridgeJobId: text('bridge_job_id'),
    routingDecision: jsonb('routing_decision').$type<Record<string, unknown> | null>(),
    errorDetails: text('error_details'),
    triggeredByUserId: uuid('triggered_by_user_id').notNull(),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('print_jobs_restaurant_bill_idx').on(table.restaurantId, table.billId),
    index('print_jobs_restaurant_created_idx').on(table.restaurantId, table.createdAt),
    index('print_jobs_restaurant_status_idx').on(table.restaurantId, table.status, table.createdAt),
    pgPolicy('print_jobs_tenant_all', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
  ]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    actorUserId: uuid('actor_user_id').notNull(),
    actorName: text('actor_name').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_restaurant_created_idx').on(table.restaurantId, table.createdAt),
    pgPolicy('audit_logs_tenant_select', {
      for: 'select',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
    pgPolicy('audit_logs_tenant_insert', {
      for: 'insert',
      to: appRole,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
  ]
);

export const tenantSubscriptions = pgTable(
  'tenant_subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    planCode: text('plan_code').notNull(), // BASIC | GROWTH
    billingPeriod: text('billing_period').notNull(), // MONTHLY | YEARLY
    status: text('status').default('ACTIVE').notNull(), // ACTIVE | SUPERSEDED | CANCELLED
    idempotencyKey: text('idempotency_key').notNull(),
    basePricePaise: integer('base_price_paise').notNull(),
    gstRateBps: integer('gst_rate_bps').default(1800).notNull(),
    gstPaise: integer('gst_paise').notNull(),
    totalPayablePaise: integer('total_payable_paise').notNull(),
    currency: text('currency').default('INR').notNull(),
    createdByUserId: uuid('created_by_user_id').notNull(),
    activatedAt: timestamp('activated_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('tenant_subscriptions_one_active_idx')
      .on(table.restaurantId)
      .where(sql`${table.status} = 'ACTIVE'`),
    uniqueIndex('tenant_subscriptions_idempotency_idx').on(
      table.restaurantId,
      table.idempotencyKey
    ),
    index('tenant_subscriptions_restaurant_idx').on(table.restaurantId, table.createdAt),
    index('tenant_subscriptions_restaurant_status_idx').on(table.restaurantId, table.status),
    pgPolicy('subscriptions_tenant_select', {
      for: 'select',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
    pgPolicy('subscriptions_owner_insert', {
      for: 'insert',
      to: appRole,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
    }),
    pgPolicy('subscriptions_owner_update', {
      for: 'update',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
    }),
  ]
);

export const whatsappAccounts = pgTable(
  'whatsapp_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    wabaId: text('waba_id').notNull(),
    businessDisplayName: text('business_display_name').notNull(),
    connectionStatus: text('connection_status').default('CONNECTED').notNull(), // CONNECTED | DISCONNECTED | ERROR
    connectionMode: text('connection_mode').default('META_CLOUD').notNull(), // META_CLOUD | SANDBOX
    autoSendOnFinalize: boolean('auto_send_on_finalize').default(false).notNull(),
    defaultTemplateName: text('default_template_name').default('bill_receipt_utility').notNull(),
    connectedAt: timestamp('connected_at', { withTimezone: true }).defaultNow().notNull(),
    disconnectedAt: timestamp('disconnected_at', { withTimezone: true }),
    lastSuccessfulSendAt: timestamp('last_successful_send_at', { withTimezone: true }),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('whatsapp_accounts_restaurant_idx').on(table.restaurantId),
    pgPolicy('whatsapp_accounts_tenant_select', {
      for: 'select',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
    pgPolicy('whatsapp_accounts_owner_write', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
    }),
  ]
);

export const whatsappNumbers = pgTable(
  'whatsapp_numbers',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    whatsappAccountId: uuid('whatsapp_account_id')
      .notNull()
      .references(() => whatsappAccounts.id, { onDelete: 'cascade' }),
    phoneNumberId: text('phone_number_id').notNull(),
    maskedNumber: text('masked_number').notNull(),
    displayNumber: text('display_number').notNull(),
    verificationStatus: text('verification_status').default('VERIFIED').notNull(),
    qualityRating: text('quality_rating').default('GREEN').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('whatsapp_numbers_restaurant_phone_idx').on(
      table.restaurantId,
      table.phoneNumberId
    ),
    index('whatsapp_numbers_phone_id_idx').on(table.phoneNumberId),
    pgPolicy('whatsapp_numbers_tenant_select', {
      for: 'select',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
    pgPolicy('whatsapp_numbers_owner_write', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
    }),
  ]
);

export const whatsappCredentials = pgTable(
  'whatsapp_credentials',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    whatsappAccountId: uuid('whatsapp_account_id')
      .notNull()
      .references(() => whatsappAccounts.id, { onDelete: 'cascade' }),
    accountRef: text('account_ref').notNull(),
    encryptedAccessToken: text('encrypted_access_token').notNull(),
    keyVersion: integer('key_version').default(1).notNull(),
    tokenType: text('token_type').default('META_OAUTH').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    rotatedAt: timestamp('rotated_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('whatsapp_credentials_restaurant_idx').on(table.restaurantId),
    pgPolicy('whatsapp_credentials_tenant_select', {
      for: 'select',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
    pgPolicy('whatsapp_credentials_owner_write', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
    }),
  ]
);

export const whatsappTemplates = pgTable(
  'whatsapp_templates',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    metaTemplateName: text('meta_template_name').notNull(),
    language: text('language').default('en').notNull(),
    category: text('category').default('UTILITY').notNull(),
    approvalStatus: text('approval_status').default('APPROVED').notNull(),
    version: text('version').default('1').notNull(),
    bodyText: text('body_text').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('whatsapp_templates_unique_idx').on(
      table.restaurantId,
      table.metaTemplateName,
      table.language
    ),
    pgPolicy('whatsapp_templates_tenant_select', {
      for: 'select',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
    pgPolicy('whatsapp_templates_owner_write', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql} AND ${isOwnerRoleSql}`,
    }),
  ]
);

export const receiptLinks = pgTable(
  'receipt_links',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    tokenCiphertext: text('token_ciphertext').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('receipt_links_token_hash_idx').on(table.tokenHash),
    uniqueIndex('receipt_links_bill_idx').on(table.restaurantId, table.billId),
    pgPolicy('receipt_links_tenant_all', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
  ]
);

export const whatsappMessages = pgTable(
  'whatsapp_messages',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    billId: uuid('bill_id')
      .notNull()
      .references(() => bills.id, { onDelete: 'cascade' }),
    phoneNumberId: text('phone_number_id').notNull(),
    recipientPhoneMasked: text('recipient_phone_masked').notNull(),
    recipientPhoneCiphertext: text('recipient_phone_ciphertext').notNull(),
    customerConsent: boolean('customer_consent').default(true).notNull(),
    consentCapturedAt: timestamp('consent_captured_at', { withTimezone: true }).defaultNow().notNull(),
    templateName: text('template_name').notNull(),
    metaMessageId: text('meta_message_id'),
    receiptUrl: text('receipt_url').notNull(),
    status: text('status').default('QUEUED').notNull(), // QUEUED | SENT | DELIVERED | READ | FAILED
    idempotencyKey: text('idempotency_key').notNull(),
    attempts: integer('attempts').default(1).notNull(),
    maxAttempts: integer('max_attempts').default(3).notNull(),
    nextRetryAt: timestamp('next_retry_at', { withTimezone: true }),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('whatsapp_messages_idempotency_idx').on(table.restaurantId, table.idempotencyKey),
    uniqueIndex('whatsapp_messages_meta_id_idx')
      .on(table.metaMessageId)
      .where(sql`${table.metaMessageId} IS NOT NULL`),
    index('whatsapp_messages_bill_idx').on(table.restaurantId, table.billId),
    index('whatsapp_messages_restaurant_bill_created_idx').on(
      table.restaurantId,
      table.billId,
      table.createdAt
    ),
    index('whatsapp_messages_restaurant_created_idx').on(table.restaurantId, table.createdAt),
    pgPolicy('whatsapp_messages_tenant_all', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
  ]
);

export const whatsappWebhookEvents = pgTable(
  'whatsapp_webhook_events',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id').references(() => restaurants.id, { onDelete: 'set null' }),
    metaEventId: text('meta_event_id').notNull(),
    eventType: text('event_type').default('status').notNull(),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    processingStatus: text('processing_status').default('RECEIVED').notNull(), // RECEIVED | PROCESSED | IGNORED | FAILED
    errorDetails: text('error_details'),
  },
  (table) => [
    uniqueIndex('whatsapp_webhook_events_meta_event_idx').on(table.metaEventId),
    index('whatsapp_webhook_events_restaurant_idx').on(table.restaurantId, table.receivedAt),
    pgPolicy('whatsapp_webhook_events_tenant_select', {
      for: 'select',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
  ]
);

export const messageUsage = pgTable(
  'message_usage',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    messageId: uuid('message_id')
      .notNull()
      .references(() => whatsappMessages.id, { onDelete: 'cascade' }),
    billingPeriod: text('billing_period').notNull(), // YYYY-MM
    messageCategory: text('message_category').default('UTILITY').notNull(),
    billable: boolean('billable').default(true).notNull(),
    providerUsageMeta: jsonb('provider_usage_meta').$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('message_usage_message_idx').on(table.messageId),
    index('message_usage_restaurant_period_idx').on(table.restaurantId, table.billingPeriod),
    pgPolicy('message_usage_tenant_all', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
  ]
);

export interface PrinterCapabilitiesConfig {
  characterEncoding: string;
  supportsAlignment: boolean;
  supportsBold: boolean;
  supportsFontSize: boolean;
  supportsImage: boolean;
  supportsQrCode: boolean;
  supportsBarcode: boolean;
  supportsCut: boolean;
  supportsCashDrawer: boolean;
  supportsDensity: boolean;
  supportsSpeed: boolean;
}

export interface PrinterConnectionConfig {
  ipAddress?: string;
  port?: number;
  usbVendorId?: string;
  usbProductId?: string;
  usbDeviceName?: string;
  bluetoothAddress?: string;
  bluetoothDeviceName?: string;
  serialPort?: string;
  baudRate?: number;
  windowsPrinterName?: string;
  bridgeId?: string;
  stationTag?: string;
  printDensity?: number;
  printSpeed?: number;
  timeoutMs?: number;
  retryLimit?: number;
}

export const printBridges = pgTable(
  'print_bridges',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    platform: text('platform').default('WINDOWS').notNull(), // WINDOWS | MACOS | LINUX
    localEndpoint: text('local_endpoint').default('http://127.0.0.1:17420').notNull(),
    status: text('status').default('PENDING_PAIRING').notNull(), // ONLINE | OFFLINE | PENDING_PAIRING | REVOKED
    tokenHash: text('token_hash'),
    pairingCodeHash: text('pairing_code_hash'),
    pairingCodeExpiresAt: timestamp('pairing_code_expires_at', { withTimezone: true }),
    appVersion: text('app_version'),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('print_bridges_restaurant_idx').on(table.restaurantId),
    uniqueIndex('print_bridges_token_hash_idx').on(table.tokenHash),
    pgPolicy('print_bridges_tenant_all', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
  ]
);

export const restaurantPrinters = pgTable(
  'restaurant_printers',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    manufacturer: text('manufacturer').default('Generic').notNull(),
    model: text('model').default('Generic ESC/POS').notNull(),
    modelMatchType: text('model_match_type').default('LISTED').notNull(), // LISTED | UNLISTED | UNKNOWN
    connectionType: text('connection_type').notNull(), // USB | BLUETOOTH | LAN | WIFI | SERIAL | WINDOWS_DRIVER | BROWSER
    protocol: text('protocol').default('ESC_POS').notNull(), // ESC_POS | STAR_PRNT | WINDOWS_DRIVER | BROWSER
    paperWidth: text('paper_width').default('80mm').notNull(), // 58mm | 80mm
    location: text('location').default('Main Counter').notNull(),
    assignedRole: text('assigned_role').default('RECEIPT').notNull(), // RECEIPT | KITCHEN | BAR | COUNTER | PACKING | BACKUP
    assignedPurposes: jsonb('assigned_purposes')
      .$type<string[]>()
      .default(['RECEIPT'])
      .notNull(),
    isDefault: boolean('is_default').default(false).notNull(),
    backupPrinterId: uuid('backup_printer_id'),
    connectionConfig: jsonb('connection_config')
      .$type<PrinterConnectionConfig>()
      .default({})
      .notNull(),
    encryptedSecret: text('encrypted_secret'),
    capabilities: jsonb('capabilities')
      .$type<PrinterCapabilitiesConfig>()
      .default({
        characterEncoding: 'CP437',
        supportsAlignment: true,
        supportsBold: true,
        supportsFontSize: true,
        supportsImage: true,
        supportsQrCode: true,
        supportsBarcode: true,
        supportsCut: true,
        supportsCashDrawer: false,
        supportsDensity: false,
        supportsSpeed: false,
      })
      .notNull(),
    connectionStatus: text('connection_status').default('REQUIRES_SETUP').notNull(), // CONNECTED | DISCONNECTED | CONNECTING | ERROR | REQUIRES_SETUP
    lastError: text('last_error'),
    lastConnectedAt: timestamp('last_connected_at', { withTimezone: true }),
    lastTestPrintAt: timestamp('last_test_print_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('restaurant_printers_restaurant_idx').on(table.restaurantId),
    index('restaurant_printers_role_idx').on(table.restaurantId, table.assignedRole, table.isDefault),
    pgPolicy('restaurant_printers_tenant_all', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
  ]
);

export const printJobAttempts = pgTable(
  'print_job_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    printJobId: uuid('print_job_id')
      .notNull()
      .references(() => printJobs.id, { onDelete: 'cascade' }),
    printerId: uuid('printer_id'),
    attemptNumber: integer('attempt_number').default(1).notNull(),
    status: text('status').notNull(), // PENDING | SENT | PRINTED | FAILED | UNKNOWN
    adapter: text('adapter').notNull(), // BROWSER | BRIDGE_LAN | BRIDGE_USB | BRIDGE_SERIAL | BRIDGE_WINDOWS | WEBSERIAL | WEBUSB
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('print_job_attempts_job_idx').on(table.restaurantId, table.printJobId, table.attemptNumber),
    pgPolicy('print_job_attempts_tenant_all', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
  ]
);

export const restaurantTables = pgTable(
  'restaurant_tables',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    section: text('section').default('Main Hall').notNull(),
    capacity: integer('capacity').default(4).notNull(),
    status: text('status').default('AVAILABLE').notNull(), // AVAILABLE | OCCUPIED
    currentBillId: uuid('current_bill_id'),
    displayOrder: integer('display_order').default(0).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('restaurant_tables_restaurant_idx').on(table.restaurantId, table.displayOrder),
    pgPolicy('restaurant_tables_tenant_all', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
  ]
);

export const virtualPrinters = pgTable(
  'virtual_printers',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    profile: text('profile').default('GENERIC_80MM').notNull(), // GENERIC_58MM | GENERIC_80MM | GENERIC_3INCH
    paperWidth: text('paper_width').default('80mm').notNull(), // 58mm | 80mm
    printableWidthMm: integer('printable_width_mm').default(72).notNull(),
    columnsPerLine: integer('columns_per_line').default(48).notNull(),
    connectionType: text('connection_type').default('USB').notNull(), // USB | BLUETOOTH | NETWORK | SERIAL | BROWSER
    isEnabled: boolean('is_enabled').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('virtual_printers_restaurant_idx').on(table.restaurantId, table.createdAt),
    pgPolicy('virtual_printers_tenant_all', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
  ]
);

export const virtualPrinterJobs = pgTable(
  'virtual_printer_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    printerId: uuid('printer_id').references(() => virtualPrinters.id, { onDelete: 'set null' }),
    billId: uuid('bill_id'),
    isSimulated: boolean('is_simulated').default(true).notNull(),
    sourceType: text('source_type').default('SAMPLE_BILL').notNull(), // EXISTING_BILL | SAMPLE_BILL | CUSTOM_BILL
    billRefLabel: text('bill_ref_label').default('SAMPLE-001').notNull(),
    printerNameSnapshot: text('printer_name_snapshot').notNull(),
    paperWidth: text('paper_width').default('80mm').notNull(), // 58mm | 80mm
    connectionType: text('connection_type').default('USB').notNull(),
    status: text('status').default('QUEUED').notNull(), // QUEUED | PROCESSING | PRINTED_SIMULATED | FAILED | CANCELLED
    jobPayload: jsonb('job_payload').$type<Record<string, unknown>>().default({}).notNull(),
    errorMessage: text('error_message'),
    retryCount: integer('retry_count').default(0).notNull(),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [
    index('virtual_printer_jobs_restaurant_created_idx').on(table.restaurantId, table.createdAt),
    index('virtual_printer_jobs_restaurant_status_idx').on(table.restaurantId, table.status),
    pgPolicy('virtual_printer_jobs_tenant_all', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
  ]
);

export const virtualPrinterSettings = pgTable(
  'virtual_printer_settings',
  {
    id: uuid('id').defaultRandom().primaryKey().notNull(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    paperWidth: text('paper_width').default('80mm').notNull(),
    printLogo: boolean('print_logo').default(true).notNull(),
    printGst: boolean('print_gst').default(true).notNull(),
    printQrCode: boolean('print_qr_code').default(true).notNull(),
    printBarcode: boolean('print_barcode').default(false).notNull(),
    footerText: text('footer_text').default('Thank you for dining with us!').notNull(),
    characterSpacing: integer('character_spacing').default(0).notNull(),
    lineSpacing: integer('line_spacing').default(30).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('virtual_printer_settings_restaurant_idx').on(table.restaurantId),
    pgPolicy('virtual_printer_settings_tenant_all', {
      for: 'all',
      to: appRole,
      using: sql`${table.restaurantId} = ${currentTenantIdSql}`,
      withCheck: sql`${table.restaurantId} = ${currentTenantIdSql}`,
    }),
  ]
);
