import type { ProjectCategory } from "../db/schema.js";

/** URL slug ⇄ enum ⇄ display label for the six project disciplines. */
export const CATEGORIES: {
  value: ProjectCategory;
  slug: string;
  label: string;
  blurb: string;
}[] = [
  {
    value: "PHOTOGRAPHY",
    slug: "photography",
    label: "Photography",
    blurb: "Brand shoots and editorial coverage that hold up in print and on screen.",
  },
  {
    value: "SOUND_INSTALLATIONS",
    slug: "sound-installations",
    label: "Sound Installations",
    blurb: "Permanent audio systems, designed for the room and tuned by ear.",
  },
  {
    value: "EVENT_COVERAGE_SOUND",
    slug: "event-coverage-sound",
    label: "Event Sound Coverage",
    blurb: "FOH, monitors and crew for services, concerts, launches and conferences.",
  },
  {
    value: "EVENT_COVERAGE_PHOTOGRAPHY",
    slug: "event-coverage-photography",
    label: "Event Photo Coverage",
    blurb: "Photo and video teams documenting weddings, conferences and productions.",
  },
  {
    value: "LED_SCREENS",
    slug: "led-screens",
    label: "LED Screen Installations",
    blurb: "Indoor and outdoor LED. Supply, structure, mapping and commissioning.",
  },
  {
    value: "STUDIO_DESIGN",
    slug: "studio-design",
    label: "Studio Design & Installations",
    blurb: "Acoustic design and full builds for sound studios and podcast rooms.",
  },
];

export const categoryBySlug = new Map(CATEGORIES.map((c) => [c.slug, c]));
export const categoryByValue = new Map(CATEGORIES.map((c) => [c.value, c]));
