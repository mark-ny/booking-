import Image from "next/image";
import { notFound } from "next/navigation";
import { pool } from "../../../lib/db";
import { storefront } from "../../../lib/read";
import { kes } from "../../../lib/format";
import { Form } from "../../forms";
import BookingAssistant from "../../booking-assistant";
import { EnquiryFields } from "../../fields";
export const dynamic = "force-dynamic";
export async function generateMetadata({params}:{params:Promise<{slug:string}>}){const v=await storefront((await params).slug);return v?{title:v.name+" | Event venue",description:v.description.slice(0,155),robots:{index:!v.name.toLowerCase().includes("demo"),follow:true}}:{title:"Venue unavailable"};}
export default async function VenuePage({
  params,searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams:Promise<{ref?:string}>;
}) {
  const v = await storefront((await params).slug);
  if (!v) notFound();
  const ref=(await searchParams).ref||"";const campaign=/^[a-z0-9_-]{3,40}$/.test(ref)?ref:"";
  const reviews:{rating:number;comment:string}[]=process.env.NEON_AUTH_BASE_URL?(await pool().query("select venue.public_reviews($1) data",[v.slug])).rows[0].data:[];
  const initials = v.name
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join("");
  return (
    <div className={"venueTheme theme-"+(v.brand_theme||"forest")}>
      <header className="mast">
        <a className="brand" href="#main">
          <i className="monogram">{initials}</i>
          {v.name}
        </a>
        <nav>
          <a href="#spaces">The venue</a>
          <a href="#packages">Packages</a>
          <a className="navbtn" href="#enquiry">
            Request a quote <span>↗</span>
          </a>
        </nav>
      </header>
      <main id="main">
        {v.slug === "reeds-house" && v.name.includes("Demo") && <p className="demoNotice publicDemo">Demo venue · For testing only. Do not submit real personal information or transfer money.</p>}
        <section className="hero">
          <div className="heroCopy">
            <p className="kicker">
              <i />
              {v.location}
            </p>
            <h1>{v.name}</h1>
            {v.tagline && <p className="venueTagline">{v.tagline}</p>}
            <p className="intro">{v.description}</p>
            <a className="button" href="#enquiry">
              Request a quote <span>↗</span>
            </a>
          </div>
          <div className="heroPhoto">
            {v.photos[0] && (
              <Image
                src={v.photos[0]}
                alt={"Event setting at " + v.name}
                fill
                unoptimized
                loading="eager"
                sizes="(max-width: 700px) 100vw, 55vw"
              />
            )}
          </div>
        </section>
        <section className="facts" id="spaces">
          <div>
            <small>Location</small>
            <strong>{v.location}</strong>
          </div>
          <div>
            <small>Event space</small>
            <strong>{v.spaces.map((x) => x.name).join(" · ")}</strong>
          </div>
          <div>
            <small>Capacity</small>
            <strong>
              Up to {Math.max(0, ...v.spaces.map((s) => s.capacity))} guests
            </strong>
          </div>
        </section>
        <section className="collection" id="packages">
          <div>
            <p className="kicker">
              <i />
              Venue hire
            </p>
            <h2>Packages</h2>
          </div>
          <div className="offers">
            {v.packages.map((p) => (
              <article key={p.id}>
                <div>
                  <h3>{p.name}</h3>
                  <p>{p.description}</p>
                </div>
                <strong>{kes(p.price)}</strong>
              </article>
            ))}
          </div>
        </section>
        {v.photos.length > 1 && (
          <section className="gallery" aria-label="Venue gallery">
            {v.photos.slice(1).map((src, i) => (
              <Image
                key={src + i}
                src={src}
                alt={v.name + " venue photograph " + (i + 2)}
                width={800}
                height={380}
                unoptimized
                loading="lazy"
              />
            ))}
          </section>
        )}
        {!!reviews.length && <section className="assistantPanel"><h2>Guest reviews</h2>{reviews.map((r,i)=><article className="paper" key={i}><strong>{r.rating}/5</strong><p>{r.comment}</p></article>)}</section>}
        <BookingAssistant slug={v.slug}/>
        <section className="inquire" id="enquiry">
          <div>
            <p className="kicker">
              <i />
              Event enquiries
            </p>
            <h2>Request a quote</h2>
            <p>
              Tell us about your event. An enquiry does not reserve the space.
            </p>
            <p className="contact">{v.contact}</p>
          </div>
          <Form
            action="enquire"
            values={{ slug: v.slug, campaign }}
            label="Send enquiry ↗"
            refresh={false}
            reset
          >
            <EnquiryFields spaces={v.spaces} />
          </Form>
        </section>
      </main>
      <footer>
        <span>{v.name}</span>
        <span>
          Booking by Mak’sWebsites · <a href="/customer">My bookings</a> · <a href="/staff">Staff sign-in</a>
        </span>
      </footer>
    </div>
  );
}
