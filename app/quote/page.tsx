import GuestQuote from "./quote";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Private venue quote",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <main className="narrow" id="main">
      <p className="kicker">
        <i />
        Private guest link
      </p>
      <GuestQuote />
    </main>
  );
}
