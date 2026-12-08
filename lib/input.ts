import { z } from "zod";
export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export const id = z.uuid();
export const line = (max = 160) => z.string().trim().min(1).max(max);
export const optionalText = z.string().trim().max(1200).default("");
export const money = z
  .string()
  .regex(
    /^\d{1,7}(\.\d{1,2})?$/,
    "Use a KES amount with up to two decimal places.",
  )
  .transform((s) => Math.round(Number(s) * 100))
  .pipe(z.number().int().positive());
export const localTime = z
  .string()
  .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/, "Enter a Nairobi date and time.")
  .transform((s, ctx) => {
    const d = new Date(s + ":00+03:00");
    if (
      !Number.isFinite(+d) ||
      new Date(+d + 10800000).toISOString().slice(0, 16) !== s
    ) {
      ctx.addIssue({ code: "custom", message: "Enter a valid date and time." });
      return z.NEVER;
    }
    return d.toISOString();
  });
const contact = line().refine(
  (s) =>
    z.email().safeParse(s).success ||
    (/^\+?[\d ()-]{8,22}$/.test(s) && s.replace(/\D/g, "").length >= 8),
  "Enter a phone number or email address.",
);
export const enquiry = z
  .object({
    space: id,
    guest: line(100),
    contact,
    event: line(80),
    guests: z.coerce.number().int().min(1).max(100000),
    start: localTime,
    end: localTime,
    notes: optionalText,
  })
  .refine((x) => x.end > x.start && +new Date(x.start) > Date.now(), {
    message: "Start must be in the future and end must follow start.",
    path: ["end"],
  });
export const ref = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{10}$/, "Enter the ten-character M-Pesa reference.");
export const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const slug = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
export const photo = z
  .string()
  .trim()
  .max(500)
  .refine(
    (s) => /^\/media\/[a-zA-Z0-9._-]+$/.test(s) || /^https:\/\/[^\s]+$/.test(s),
    "Use an HTTPS photo URL or /media/filename.",
  );
