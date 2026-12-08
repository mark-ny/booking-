import "./style.css";
import Theme from "./theme";
export const metadata = {
  title: "Venue bookings · Mak’sWebsites",
  description: "Venue enquiries, private quotes and confirmed event bookings.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-KE" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{__html:`try{var t=localStorage.getItem("venue-theme");document.documentElement.dataset.theme=t==="dark"?"dark":"light"}catch{}`}} />
        <a className="skip" href="#main">
          Skip to content
        </a>
        {children}
        <Theme/>
      </body>
    </html>
  );
}
