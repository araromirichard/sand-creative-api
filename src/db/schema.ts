import {createId} from "@paralleldrive/cuid2";
import {relations, sql} from "drizzle-orm";
import {
    boolean,
    index,
    integer,
    jsonb,
    numeric,
    pgEnum,
    pgTable,
    text,
    timestamp,
    uniqueIndex,
} from "drizzle-orm/pg-core";

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

const id = () =>
    text("id")
        .primaryKey()
        .$defaultFn(() => createId());

const timestamps = {
    createdAt: timestamp("created_at", {withTimezone: true}).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", {withTimezone: true})
        .notNull()
        .defaultNow()
        .$onUpdate(() => new Date()),
};

/* ------------------------------------------------------------------ */
/* Enums                                                               */
/* ------------------------------------------------------------------ */

export const adminRole = pgEnum("admin_role", ["OWNER", "ADMIN", "EDITOR"]);

/** Public project categories — also drives the /work/[category] sub-pages. */
export const projectCategory = pgEnum("project_category", [
    "PHOTOGRAPHY",
    "SOUND_INSTALLATIONS",
    "EVENT_COVERAGE_SOUND",
    "EVENT_COVERAGE_PHOTOGRAPHY",
    "LED_SCREENS",
    "STUDIO_DESIGN",
]);

export const projectStatus = pgEnum("project_status", ["ONGOING", "COMPLETED"]);
export const publishStatus = pgEnum("publish_status", ["DRAFT", "PUBLISHED"]);

export const enquiryStatus = pgEnum("enquiry_status", ["NEW", "READ", "REPLIED", "ARCHIVED"]);

export const quotationStatus = pgEnum("quotation_status", [
    "DRAFT",
    "SENT",
    "ACCEPTED",
    "DECLINED",
    "EXPIRED",
]);

export const invoiceStatus = pgEnum("invoice_status", [
    "DRAFT",
    "SENT",
    "PARTIALLY_PAID",
    "PAID",
    "OVERDUE",
    "VOID",
]);

export const documentKind = pgEnum("document_kind", ["QUOTATION", "INVOICE"]);

/* ------------------------------------------------------------------ */
/* Admin users                                                         */
/* ------------------------------------------------------------------ */

export const adminUsers = pgTable(
    "admin_users",
    {
        id: id(),
        email: text("email").notNull(),
        passwordHash: text("password_hash").notNull(),
        name: text("name").notNull(),
        role: adminRole("role").notNull().default("ADMIN"),
        lastLoginAt: timestamp("last_login_at", {withTimezone: true}),
        disabledAt: timestamp("disabled_at", {withTimezone: true}),
        ...timestamps,
    },
    (t) => [uniqueIndex("admin_users_email_key").on(sql`lower(
    ${t.email}
    )`)],
);

/* ------------------------------------------------------------------ */
/* Projects                                                            */
/* ------------------------------------------------------------------ */

export const projects = pgTable(
    "projects",
    {
        id: id(),
        slug: text("slug").notNull(),
        title: text("title").notNull(),
        category: projectCategory("category").notNull(),
        client: text("client"),
        location: text("location"),
        year: integer("year"),
        /** short line used on index rows and cards */
        summary: text("summary"),
        /** long-form case study body (markdown) */
        body: text("body"),
        coverImageUrl: text("cover_image_url"),
        coverImagePublicId: text("cover_image_public_id"),
        invoiceUrl: text("invoice_url"),
        invoicePublicId: text("invoice_public_id"),
        status: projectStatus("status").notNull().default("COMPLETED"),
        publishStatus: publishStatus("publish_status").notNull().default("DRAFT"),
        featured: boolean("featured").notNull().default(false),
        sortOrder: integer("sort_order").notNull().default(0),
        /** free-form key/value facts shown in the detail meta column */
        meta: jsonb("meta").$type<Record<string, string>>().notNull().default({}),
        servicesUsed: text("services_used").array().notNull().default(sql`'{}'::text[]`),
        scopeItems: text("scope_items").array().notNull().default(sql`'{}'::text[]`),
        publishedAt: timestamp("published_at", {withTimezone: true}),
        ...timestamps,
    },
    (t) => [
        uniqueIndex("projects_slug_key").on(t.slug),
        index("projects_category_idx").on(t.category),
        index("projects_feed_idx").on(t.publishStatus, t.featured, t.sortOrder),
    ],
);

export const projectImages = pgTable(
    "project_images",
    {
        id: id(),
        projectId: text("project_id")
            .notNull()
            .references(() => projects.id, {onDelete: "cascade"}),
        url: text("url").notNull(),
        publicId: text("public_id"),
        caption: text("caption"),
        width: integer("width"),
        height: integer("height"),
        sortOrder: integer("sort_order").notNull().default(0),
        createdAt: timestamps.createdAt,
    },
    (t) => [index("project_images_project_idx").on(t.projectId, t.sortOrder)],
);

export const projectsRelations = relations(projects, ({many}) => ({
    images: many(projectImages),
}));

export const projectImagesRelations = relations(projectImages, ({one}) => ({
    project: one(projects, {fields: [projectImages.projectId], references: [projects.id]}),
}));

/* ------------------------------------------------------------------ */
/* Clients ("trusted by")                                              */
/* ------------------------------------------------------------------ */

export const clients = pgTable(
    "clients",
    {
        id: id(),
        name: text("name").notNull(),
        logoUrl: text("logo_url"),
        logoPublicId: text("logo_public_id"),
        websiteUrl: text("website_url"),
        featured: boolean("featured").notNull().default(true),
        sortOrder: integer("sort_order").notNull().default(0),
        ...timestamps,
    },
    (t) => [index("clients_sort_idx").on(t.featured, t.sortOrder)],
);

/* ------------------------------------------------------------------ */
/* Enquiries                                                           */
/* ------------------------------------------------------------------ */

export const enquiries = pgTable(
    "enquiries",
    {
        id: id(),
        name: text("name").notNull(),
        email: text("email").notNull(),
        phone: text("phone"),
        service: text("service"),
        message: text("message").notNull(),
        status: enquiryStatus("status").notNull().default("NEW"),
        /** where the enquiry came from: "quick-modal" | "contact-page" | project slug */
        source: text("source"),
        pagePath: text("page_path"),
        ipHash: text("ip_hash"),
        userAgent: text("user_agent"),
        adminNote: text("admin_note"),
        repliedAt: timestamp("replied_at", {withTimezone: true}),
        ...timestamps,
    },
    (t) => [index("enquiries_status_idx").on(t.status, t.createdAt)],
);

/* ------------------------------------------------------------------ */
/* Promotions                                                          */
/* ------------------------------------------------------------------ */

export const promotions = pgTable(
    "promotions",
    {
        id: id(),
        title: text("title").notNull(),
        description: text("description"),
        imageUrl: text("image_url"),
        imagePublicId: text("image_public_id"),
        ctaLabel: text("cta_label"),
        ctaUrl: text("cta_url"),
        /** optional discount badge text, e.g. "10% off" */
        badge: text("badge"),
        startsAt: timestamp("starts_at", {withTimezone: true}),
        endsAt: timestamp("ends_at", {withTimezone: true}),
        active: boolean("active").notNull().default(true),
        sortOrder: integer("sort_order").notNull().default(0),
        ...timestamps,
    },
    (t) => [index("promotions_window_idx").on(t.active, t.startsAt, t.endsAt)],
);

/* ------------------------------------------------------------------ */
/* Document counters (per kind, per year)                              */
/* ------------------------------------------------------------------ */

export const documentCounters = pgTable(
    "document_counters",
    {
        kind: documentKind("kind").notNull(),
        year: integer("year").notNull(),
        lastValue: integer("last_value").notNull().default(0),
    },
    (t) => [uniqueIndex("document_counters_key").on(t.kind, t.year)],
);

/* ------------------------------------------------------------------ */
/* Quotations                                                          */
/* ------------------------------------------------------------------ */

const money = (name: string) => numeric(name, {precision: 14, scale: 2});

export const quotations = pgTable(
    "quotations",
    {
        id: id(),
        /** editable, human-formatted reference e.g. SCS/LWY-05/05.2026 */
        number: text("number").notNull(),
        status: quotationStatus("status").notNull().default("DRAFT"),

        // Bill-to
        clientName: text("client_name").notNull(),
        clientAddress: text("client_address"),
        clientPhone: text("client_phone"),
        clientEmail: text("client_email"),
        clientId: text("client_id").references(() => clients.id, {onDelete: "set null"}),

        /** the "QUOTATION FOR …" title line */
        subject: text("subject").notNull(),

        issueDate: timestamp("issue_date", {withTimezone: true}).notNull().defaultNow(),
        validUntil: timestamp("valid_until", {withTimezone: true}),

        currency: text("currency").notNull().default("NGN"),
        vatRate: numeric("vat_rate", {precision: 5, scale: 2}).notNull().default("7.5"),
        vatInclusive: boolean("vat_inclusive").notNull().default(false),

        subtotal: money("subtotal").notNull().default("0"),
        vatAmount: money("vat_amount").notNull().default("0"),
        total: money("total").notNull().default("0"),
        amountInWords: text("amount_in_words"),

        notes: text("notes"),
        bankAccountName: text("bank_account_name"),
        bankAccountNumber: text("bank_account_number"),
        bankName: text("bank_name"),
        tin: text("tin"),

        sentAt: timestamp("sent_at", {withTimezone: true}),
        acceptedAt: timestamp("accepted_at", {withTimezone: true}),
        convertedInvoiceId: text("converted_invoice_id"),
        createdById: text("created_by_id").references(() => adminUsers.id, {onDelete: "set null"}),
        ...timestamps,
    },
    (t) => [
        uniqueIndex("quotations_number_key").on(t.number),
        index("quotations_status_idx").on(t.status, t.issueDate),
    ],
);

export const quotationItems = pgTable(
    "quotation_items",
    {
        id: id(),
        quotationId: text("quotation_id")
            .notNull()
            .references(() => quotations.id, {onDelete: "cascade"}),
        position: integer("position").notNull().default(0),
        description: text("description").notNull(),
        qty: numeric("qty", {precision: 12, scale: 2}).notNull().default("1"),
        unitCost: money("unit_cost").notNull().default("0"),
        lineTotal: money("line_total").notNull().default("0"),
    },
    (t) => [index("quotation_items_parent_idx").on(t.quotationId, t.position)],
);

export const quotationsRelations = relations(quotations, ({many, one}) => ({
    items: many(quotationItems),
    client: one(clients, {fields: [quotations.clientId], references: [clients.id]}),
    createdBy: one(adminUsers, {fields: [quotations.createdById], references: [adminUsers.id]}),
}));

export const quotationItemsRelations = relations(quotationItems, ({one}) => ({
    quotation: one(quotations, {
        fields: [quotationItems.quotationId],
        references: [quotations.id],
    }),
}));

/* ------------------------------------------------------------------ */
/* Invoices (same shape as quotations + payment fields)               */
/* ------------------------------------------------------------------ */

export const invoices = pgTable(
    "invoices",
    {
        id: id(),
        number: text("number").notNull(),
        status: invoiceStatus("status").notNull().default("DRAFT"),

        quotationId: text("quotation_id").references(() => quotations.id, {onDelete: "set null"}),

        clientName: text("client_name").notNull(),
        clientAddress: text("client_address"),
        clientPhone: text("client_phone"),
        clientEmail: text("client_email"),
        clientId: text("client_id").references(() => clients.id, {onDelete: "set null"}),

        subject: text("subject").notNull(),

        issueDate: timestamp("issue_date", {withTimezone: true}).notNull().defaultNow(),
        dueDate: timestamp("due_date", {withTimezone: true}),

        currency: text("currency").notNull().default("NGN"),
        vatRate: numeric("vat_rate", {precision: 5, scale: 2}).notNull().default("7.5"),
        vatInclusive: boolean("vat_inclusive").notNull().default(false),

        subtotal: money("subtotal").notNull().default("0"),
        vatAmount: money("vat_amount").notNull().default("0"),
        total: money("total").notNull().default("0"),
        amountPaid: money("amount_paid").notNull().default("0"),
        amountInWords: text("amount_in_words"),

        notes: text("notes"),
        bankAccountName: text("bank_account_name"),
        bankAccountNumber: text("bank_account_number"),
        bankName: text("bank_name"),
        tin: text("tin"),

        sentAt: timestamp("sent_at", {withTimezone: true}),
        paidAt: timestamp("paid_at", {withTimezone: true}),
        createdById: text("created_by_id").references(() => adminUsers.id, {onDelete: "set null"}),
        ...timestamps,
    },
    (t) => [
        uniqueIndex("invoices_number_key").on(t.number),
        index("invoices_status_idx").on(t.status, t.issueDate),
    ],
);

export const invoiceItems = pgTable(
    "invoice_items",
    {
        id: id(),
        invoiceId: text("invoice_id")
            .notNull()
            .references(() => invoices.id, {onDelete: "cascade"}),
        position: integer("position").notNull().default(0),
        description: text("description").notNull(),
        qty: numeric("qty", {precision: 12, scale: 2}).notNull().default("1"),
        unitCost: money("unit_cost").notNull().default("0"),
        lineTotal: money("line_total").notNull().default("0"),
    },
    (t) => [index("invoice_items_parent_idx").on(t.invoiceId, t.position)],
);

export const invoicesRelations = relations(invoices, ({many, one}) => ({
    items: many(invoiceItems),
    quotation: one(quotations, {fields: [invoices.quotationId], references: [quotations.id]}),
    client: one(clients, {fields: [invoices.clientId], references: [clients.id]}),
    createdBy: one(adminUsers, {fields: [invoices.createdById], references: [adminUsers.id]}),
}));

export const invoiceItemsRelations = relations(invoiceItems, ({one}) => ({
    invoice: one(invoices, {fields: [invoiceItems.invoiceId], references: [invoices.id]}),
}));

/* ------------------------------------------------------------------ */
/* Inferred types                                                      */
/* ------------------------------------------------------------------ */

export type AdminUser = typeof adminUsers.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
export type ProjectImage = typeof projectImages.$inferSelect;
export type Client = typeof clients.$inferSelect;
export type Enquiry = typeof enquiries.$inferSelect;
export type Promotion = typeof promotions.$inferSelect;
export type Quotation = typeof quotations.$inferSelect;
export type QuotationItem = typeof quotationItems.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type InvoiceItem = typeof invoiceItems.$inferSelect;

export type ProjectCategory = (typeof projectCategory.enumValues)[number];
export type EnquiryStatusValue = (typeof enquiryStatus.enumValues)[number];
