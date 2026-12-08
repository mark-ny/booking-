"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="narrow" id="main"><h1>Venue temporarily unavailable</h1><p>Please try again shortly. No booking or payment has been created by this page.</p><button className="button" onClick={() => reset()}>Try again</button></main>;
}
