import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { env } from "../env.js";
import { amountInWords, computeTotals } from "../lib/money.js";
import { slugify } from "../lib/slug.js";
import { db, pool } from "./client.js";
import {
  adminUsers,
  clients,
  projectImages,
  projects,
  promotions,
  quotationItems,
  quotations,
  type NewProject,
} from "./schema.js";

const img = (seed: string, w = 1600, h = 1000) => `https://picsum.photos/seed/${seed}/${w}/${h}`;

const PROJECTS: (Omit<NewProject, "slug"> & { gallery?: string[] })[] = [
  {
    title: "Professional Audio Installation",
    category: "SOUND_INSTALLATIONS",
    client: "LandWey Investment Ltd",
    location: "Isimi Chapel, Lagos",
    year: 2026,
    summary: "Even, natural coverage for spoken word and live music in a minimalist chapel.",
    body: "The chapel needed even coverage for spoken word and live music without cluttering the architecture. We specified six FDB two-way column arrays on custom brackets, a single power amplifier and an 18-channel digital mixer, with a power sequencer and surge protection. The system was tuned on site across a full service rehearsal.",
    status: "COMPLETED",
    publishStatus: "PUBLISHED",
    featured: true,
    sortOrder: 0,
    meta: { Client: "LandWey Investment Ltd", Location: "Isimi Lagos, Epe", Year: "2026" },
    servicesUsed: ["Audio Installation", "Event Sound Production"],
    scopeItems: [
      "2-way FDB column arrays ×6",
      "Wall-mount brackets + install ×6",
      "Power amplifier ×1",
      "18-channel digital mixer ×1",
      "4-in-1 handheld microphone",
      "SK-191 lavalier microphone",
      "Power sequencer / surge protector",
      "Cables & connectors",
      "Labour & workmanship",
    ],
  },
  {
    title: "Cinema Screen Installation",
    category: "LED_SCREENS",
    client: "Isimi Lagos",
    location: "Epe, Lagos",
    year: 2025,
    summary: "Professional screen installation for an immersive viewing experience.",
    body: "Turn-key indoor cinema screen: structure, screen, mounting and commissioning for a private residential clubhouse.",
    status: "COMPLETED",
    publishStatus: "PUBLISHED",
    featured: true,
    sortOrder: 1,
    servicesUsed: ["LED Screen Installation"],
  },
  {
    title: "Outdoor Bamboo LED Screen Reinstallation",
    category: "LED_SCREENS",
    client: "Isimi Lagos",
    location: "Isimi, Lagos",
    year: 2026,
    summary: "Uninstalling and reinstalling an outdoor bamboo-clad LED screen.",
    status: "COMPLETED",
    publishStatus: "PUBLISHED",
    featured: false,
    sortOrder: 2,
    servicesUsed: ["LED Screen Installation"],
  },
  {
    title: "LandWey Brand Film & Event Coverage",
    category: "EVENT_COVERAGE_PHOTOGRAPHY",
    client: "LandWey",
    location: "Sangotedo, Lagos",
    year: 2025,
    summary: "Photo and video coverage across a multi-day brand activation.",
    status: "COMPLETED",
    publishStatus: "PUBLISHED",
    featured: true,
    sortOrder: 3,
    servicesUsed: ["Event Coverage", "Photo & Video"],
  },
  {
    title: "Podcast Studio Build",
    category: "STUDIO_DESIGN",
    client: "Private client",
    location: "Lekki, Lagos",
    year: 2024,
    summary: "Acoustic treatment, furniture and full A/V fit-out for a two-person podcast room.",
    status: "ONGOING",
    publishStatus: "PUBLISHED",
    featured: true,
    sortOrder: 4,
    servicesUsed: ["Studio Design & Installation", "Podcast Production"],
  },
  {
    title: "Auditorium Sound Reinforcement",
    category: "EVENT_COVERAGE_SOUND",
    client: "Secondary school",
    location: "Lekki, Lagos",
    year: 2025,
    summary: "FOH and monitors for a 600-seat school auditorium programme.",
    status: "COMPLETED",
    publishStatus: "PUBLISHED",
    featured: false,
    sortOrder: 5,
    servicesUsed: ["Event Sound Production"],
  },
  {
    title: "Corporate Brand Photography",
    category: "PHOTOGRAPHY",
    client: "Fintech brand",
    location: "Victoria Island, Lagos",
    year: 2025,
    summary: "A library of team, product and lifestyle images for web and print.",
    status: "COMPLETED",
    publishStatus: "PUBLISHED",
    featured: false,
    sortOrder: 6,
    servicesUsed: ["Photo & Video"],
  },
];

const CLIENTS = ["LandWey", "Isimi Lagos"];

async function main() {
  console.log("▶ Seeding database…");

  // Admin
  const passwordHash = await bcrypt.hash(env.SEED_ADMIN_PASSWORD, 12);
  await db
    .insert(adminUsers)
    .values({
      email: env.SEED_ADMIN_EMAIL,
      passwordHash,
      name: env.SEED_ADMIN_NAME,
      role: "OWNER",
    })
    .onConflictDoNothing();
  console.log(`  ✓ admin: ${env.SEED_ADMIN_EMAIL}`);

  // Projects (idempotent by slug)
  for (const p of PROJECTS) {
    const { gallery, ...rest } = p;
    const slug = slugify(p.title);
    const existing = await db.query.projects.findFirst({ where: (t, { eq }) => eq(t.slug, slug) });
    if (existing) continue;
    const [row] = await db
      .insert(projects)
      .values({ ...rest, slug, publishedAt: new Date() })
      .returning();
    if (row && gallery?.length) {
      await db.insert(projectImages).values(
        gallery.map((url, i) => ({ projectId: row.id, url, sortOrder: i })),
      );
    }
  }
  console.log(`  ✓ ${PROJECTS.length} projects`);

  // Clients — idempotent by name (no unique index, so check first)
  for (const [i, name] of CLIENTS.entries()) {
    const [existing] = await db.select({ id: clients.id }).from(clients).where(eq(clients.name, name)).limit(1);
    if (!existing) {
      await db.insert(clients).values({ name, featured: true, sortOrder: i });
    }
  }
  console.log(`  ✓ ${CLIENTS.length} clients`);

  // Promotions (idempotent by title)
  const PROMOS = [
    {
      title: "Set up your LED screen",
      description:
        "Book your LED screen setup with only a 50% deposit, then spread the balance across two months.",
      badge: "50% deposit",
      imageUrl: "/brand/promo-led-screen.jpg",
      ctaLabel: "Enquire now",
      ctaUrl: "/work/led-screens",
      active: true,
      sortOrder: 0,
    },
    {
      title: "Studio Design Package",
      description: "10% off sound-studio and podcast-room installations booked this quarter.",
      badge: "10% off",
      ctaLabel: "Enquire now",
      ctaUrl: "/contact",
      endsAt: new Date(Date.now() + 60 * 86_400_000),
      active: true,
      sortOrder: 1,
    },
  ];
  for (const promo of PROMOS) {
    const exists = await db.query.promotions.findFirst({
      where: (t, { eq }) => eq(t.title, promo.title),
    });
    if (!exists) await db.insert(promotions).values(promo);
  }
  console.log(`  ✓ ${PROMOS.length} promotions`);

  // Sample quotation (matches the reference PDF)
  const quoteExists = await db.query.quotations.findFirst();
  if (!quoteExists) {
    const items = [
      { description: "2-way Speakers (FDB Column Array)", qty: 6, unitCost: 650_000 },
      { description: "Wall Mount Bracket + Installations", qty: 6, unitCost: 70_000 },
      { description: "Power Amplifier", qty: 1, unitCost: 1_100_000 },
      { description: "18-channel Digital Mixer", qty: 1, unitCost: 1_200_000 },
      { description: "DBass 4-in-1 Handheld Microphone", qty: 1, unitCost: 650_000 },
      { description: "DBass Sk-191 Lavalier Microphone", qty: 1, unitCost: 950_000 },
      { description: "Power Sequencer/Surge Protector", qty: 1, unitCost: 180_000 },
      { description: "Cables and Connectors", qty: 1, unitCost: 350_000 },
      { description: "Labour Cost/Workmanship", qty: 1, unitCost: 300_000 },
    ];
    const totals = computeTotals(items, 7.5, false);
    const [q] = await db
      .insert(quotations)
      .values({
        number: "SCS/LWY-05/05.2026",
        status: "ACCEPTED",
        clientName: "LandWey Investment Limited",
        clientAddress: "Km 42, Lekki-Epe Express Way\nOko-Ado, Sangotedo\nLagos",
        clientPhone: "+234 906 562 5919",
        subject: "Professional Audio Installation at Isimi Chapel, Lagos",
        issueDate: new Date("2026-05-01"),
        validUntil: new Date("2026-05-10"),
        vatRate: "7.5",
        subtotal: totals.subtotal,
        vatAmount: totals.vatAmount,
        total: totals.total,
        amountInWords: amountInWords(totals.total, "NGN"),
      })
      .returning();
    if (q) {
      await db.insert(quotationItems).values(
        items.map((it, i) => ({
          quotationId: q.id,
          position: i,
          description: it.description,
          qty: String(it.qty),
          unitCost: String(it.unitCost),
          lineTotal: totals.lineTotals[i] ?? "0",
        })),
      );
      console.log(`  ✓ sample quotation ${q.number} (total ${totals.total})`);
    }
  }

  // reset counters so future auto-numbers don't collide with the sample
  await db.execute(sql`select 1`);

  console.log("✔ Seed complete");
  await pool.end();
}

main().catch(async (err) => {
  console.error("✖ Seed failed:", err);
  await pool.end();
  process.exit(1);
});
