import Link from "next/link";
import {actor} from "../../lib/auth";
import {tx,keyed} from "../../lib/db";
import {kes,stamp} from "../../lib/format";
import {Form} from "../forms";
import {Field} from "../fields";
export const dynamic="force-dynamic";
export const metadata={title:"My bookings",robots:{index:false,follow:false}};
type Booking={id:string;event:string;venue:string;state:string;start_at:string;end_at:string;nonce:string|null;total:number|null;deposit:number|null;net:number};
export default async function Customer(){
 const user=await actor();
 if(!user)return <main className="narrow" id="main"><h1>My bookings</h1><p>Sign in with your approved, verified email address. Only bookings linked to that email appear here. If you have not been invited, ask the venue for a private quotation link.</p><Form action="passwordSignIn" label="Sign in with password" reset><Field name="email" type="email" label="Email" autoComplete="username"/><Field name="password" type="password" label="Password" autoComplete="current-password" maxLength={128}/></Form><p>For first-time email verification or OTP access, use the <Link href="/staff">sign-in options</Link>.</p></main>;
 const bookings=process.env.NEON_AUTH_BASE_URL?await tx(user,async c=>(await c.query("select customer_bookings() data")).rows[0].data as Booking[]):[];
 return <main className="desk" id="main"><nav className="deskNav"><Link href="/">Website</Link><Form action="signOut" label="Sign out"/></nav><h1>My bookings</h1><p>Booking history associated with your verified email. Phone-only enquiries are not automatically linked.</p>{!bookings.length&&<p className="empty">No matching bookings. Ask the venue to confirm the contact email.</p>}<div className="crmGrid">{bookings.map(b=><article className="crmCard" key={b.id}><span className="status">{b.state}</span><h3>{b.event}</h3><p>{b.venue} · {stamp(b.start_at)}</p>{b.total!==null&&<><p>Total {kes(Number(b.total))} · Net receipts {kes(Number(b.net))}</p><p>Balance {kes(Math.max(0,Number(b.total)-Number(b.net)))}</p></>}{b.nonce&&b.state!=="cancelled"&&<Link className="button" href={"/quote#"+keyed("quote",b.nonce)}>View private quote and payments</Link>}</article>)}</div></main>;
}