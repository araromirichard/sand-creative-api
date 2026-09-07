import "dotenv/config";
import { z } from "zod";

const bool = (def = false) =>
  z
    .string()
    .optional()
    .transform((v) => (v == null ? def : ["1", "true", "yes", "on"].includes(v.toLowerCase())));

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  API_PUBLIC_URL: z.string().url().default("http://localhost:4000"),
  WEB_ORIGINS: z
    .string()
    .default("http://localhost:3000")
    .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),

  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

  JWT_SECRET: z.string().min(24, "JWT_SECRET must be at least 24 characters"),
  JWT_EXPIRES_IN: z.string().default("7d"),
  COOKIE_DOMAIN: z.string().optional().transform((v) => (v ? v : undefined)),

  SEED_ADMIN_EMAIL: z.string().email().default("admin@sandcreative.co"),
  SEED_ADMIN_PASSWORD: z.string().min(8).default("ChangeMe_2026!"),
  SEED_ADMIN_NAME: z.string().default("Sand Admin"),

  RESEND_API_KEY: z.string().optional(),
  MAIL_FROM: z.string().default("Sand Creative <onboarding@resend.dev>"),
  ENQUIRY_NOTIFY_TO: z.string().default("sandcreativestudios@gmail.com"),

  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  CLOUDINARY_UPLOAD_FOLDER: z.string().default("sand-creative"),

  PUPPETEER_EXECUTABLE_PATH: z.string().optional().transform((v) => (v ? v : undefined)),

  COMPANY_NAME: z.string().default("Sand Creative Limited"),
  COMPANY_ADDRESS: z.string().default("13, Adeyemi Crescent, Pearl Garden Estate, Sangotedo, Lagos"),
  COMPANY_PHONE_1: z.string().default("+234 903 294 2234"),
  COMPANY_PHONE_2: z.string().default("+234 813 878 4122"),
  COMPANY_EMAIL: z.string().default("sandcreativestudios@gmail.com"),
  COMPANY_PORTFOLIO_URL: z.string().default("https://sandcreativestudios.pixieset.com/sandportfolio/"),
  BANK_ACCOUNT_NAME: z.string().default("Sand Creative Limited"),
  BANK_ACCOUNT_NUMBER: z.string().default("1311580201"),
  BANK_NAME: z.string().default("Zenith Bank"),
  COMPANY_TIN: z.string().default("33749184-0001"),
  DEFAULT_VAT_RATE: z.coerce.number().default(7.5),

  RENDER: bool(false),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ Invalid environment configuration:\n");
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
export const mediaConfigured = Boolean(
  env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET,
);
export const mailConfigured = Boolean(env.RESEND_API_KEY);
