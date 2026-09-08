import { Router } from "express";
import { z } from "zod";
import { signUpload } from "../../lib/cloudinary.js";
import { asyncHandler, sendOk } from "../../lib/http.js";
import { authRequired } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";

export const adminMediaRouter = Router();
adminMediaRouter.use(authRequired);

const signBody = z.object({
  /** optional sub-folder, e.g. "projects", "promotions", "clients" */
  folder: z.enum(["projects", "promotions", "clients", "invoices", "misc"]).default("misc"),
});

/** POST /api/admin/media/sign — returns a signed direct-upload payload for the browser. */
adminMediaRouter.post(
  "/sign",
  validate({ body: signBody }),
  asyncHandler(async (req, res) => {
    const { folder } = req.body as z.infer<typeof signBody>;
    sendOk(res, signUpload(folder));
  }),
);
