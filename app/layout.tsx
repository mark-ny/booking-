import "./style.css";
export const metadata = {
  title: "Venue bookings · Mak’sWebsites",
  description: "Venue enquiries, private quotes and confirmed event bookings.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-KE">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
