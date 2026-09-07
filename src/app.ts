import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env, isProd } from "./env.js";
import { errorHandler, notFoundHandler } from "./middleware/error.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { adminClientsRouter, publicClientsRouter } from "./modules/clients/clients.routes.js";
import { adminDashboardRouter } from "./modules/dashboard/dashboard.routes.js";
import { adminEnquiriesRouter, publicEnquiriesRouter } from "./modules/enquiries/enquiries.routes.js";
import { adminInvoicesRouter } from "./modules/invoices/invoices.routes.js";
import { adminMediaRouter } from "./modules/media/media.routes.js";
import { adminProjectsRouter } from "./modules/projects/projects.admin.js";
import { publicProjectsRouter } from "./modules/projects/projects.public.js";
import { adminPromotionsRouter, publicPromotionsRouter } from "./modules/promotions/promotions.routes.js";
import { adminQuotationsRouter } from "./modules/quotations/quotations.routes.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: false,
    }),
  );
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || env.WEB_ORIGINS.includes(origin)) return cb(null, true);
        cb(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(morgan(isProd ? "combined" : "dev"));

  app.get("/health", (_req, res) => res.json({ ok: true, ts: new Date().toISOString() }));
  app.get("/", (_req, res) => res.json({ name: "Sand Creative API", version: "0.1.0" }));

  /* ---------------- public ---------------- */
  const api = express.Router();
  api.use("/auth", authRouter);
  api.use("/projects", publicProjectsRouter);
  api.use("/promotions", publicPromotionsRouter);
  api.use("/clients", publicClientsRouter);
  api.use("/enquiries", publicEnquiriesRouter);

  /* ---------------- admin ----------------- */
  const admin = express.Router();
  admin.use("/dashboard", adminDashboardRouter);
  admin.use("/projects", adminProjectsRouter);
  admin.use("/enquiries", adminEnquiriesRouter);
  admin.use("/promotions", adminPromotionsRouter);
  admin.use("/clients", adminClientsRouter);
  admin.use("/quotations", adminQuotationsRouter);
  admin.use("/invoices", adminInvoicesRouter);
  admin.use("/media", adminMediaRouter);
  api.use("/admin", admin);

  app.use("/api", api);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
