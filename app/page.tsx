import { redirect } from "next/navigation";
export const dynamic = "force-dynamic";
export default function Home() {
  redirect("/v/" + (process.env.DEFAULT_VENUE_SLUG || "reeds-house"));
}
