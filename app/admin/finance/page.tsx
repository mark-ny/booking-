import Link from "next/link";
import {redirect,notFound} from "next/navigation";
import {actor} from "../../../lib/auth";
import {tx,member} from "../../../lib/db";
import {id} from "../../../lib/input";
import {kes} from "../../../lib/format";
import {Form} from "../../forms";
import {Field} from "../../fields";
export const dynamic="force-dynamic";
export const metadata={title:"Venue finances",robots:{index:false,follow:false}};
export default async function Finance({searchParams}:{searchParams:Promise<{venue?:string}>}){
 const user=await actor();if(!user)redirect("/staff");
 const parsed=id.safeParse((await searchParams).venue);if(!parsed.success)notFound();const v=parsed.data;
 const data=await tx(user,async c=>{
  await member(c,v,true);
  const venue=(await c.query("select name from venues where id=$1",[v])).rows[0];
  const totals=(await c.query(`select
  coalesce((select sum(verified) from payments where venue_id=$1 and status='verified'),0) received,
  coalesce((select sum(amount) from refunds where venue_id=$1),0) refunded,
  coalesce((select sum(amount) from expenses where venue_id=$1),0) expenses,
  coalesce((select sum(greatest(q.total-a.net,0)) from quotes q join accounts a on a.id=q.booking_id join bookings b on b.id=q.booking_id where q.venue_id=$1 and q.status='current' and b.state in ('confirmed','completed')),0) outstanding`,[v])).rows[0];
  const expenses=(await c.query("select id,amount,category,description,spent_on::text spent_on from expenses where venue_id=$1 order by spent_on desc,created_at desc limit 100",[v])).rows;
  const monthly=(await c.query(`select to_char(date_trunc('month',checked_at at time zone 'Africa/Nairobi'),'YYYY-MM') month,sum(verified) received from payments where venue_id=$1 and status='verified' and checked_at is not null group by 1 order by 1 desc limit 12`,[v])).rows;
  return {venue,totals,expenses,monthly};
 }).catch(()=>null);if(!data)notFound();
 const t=data.totals,net=Number(t.received)-Number(t.refunded);
 return <main className="desk" id="main"><nav className="deskNav"><Link href="/admin">Administration</Link><Link href={"/staff?venue="+v}>Staff desk</Link></nav><p className="kicker">Financial management</p><h1>{data.venue.name}</h1><p>All-time verified receipts and recorded expenses. Cash movement, not statutory profit or tax accounting.</p><div className="metricGrid">{[["Verified receipts",Number(t.received)],["Refunds",Number(t.refunded)],["Net receipts",net],["Expenses",Number(t.expenses)],["Net cash after expenses",net-Number(t.expenses)],["Confirmed outstanding",Number(t.outstanding)]].map(([label,value])=><article className="metricCard" key={label}><small>{label}</small><strong>{kes(Number(value))}</strong></article>)}</div>
 <section><h2>Monthly verified receipts</h2>{data.monthly.length===0?<p>No verified receipts yet.</p>:<div className="tableScroll"><table className="financeTable"><thead><tr><th>Month (EAT)</th><th>Receipts</th></tr></thead><tbody>{data.monthly.map(m=><tr key={m.month}><td>{m.month}</td><td>{kes(Number(m.received))}</td></tr>)}</tbody></table></div>}</section>
 <section className="paper"><h2>Record expense</h2><Form action="expense" values={{venue:v}} label="Save expense" reset><Field name="date" label="Date" type="date"/><label>Category<select name="category">{["Operations","Staff","Supplies","Marketing","Utilities","Other"].map(x=><option key={x}>{x}</option>)}</select></label><Field name="description" label="Description" maxLength={200}/><Field name="amount" label="Amount (KES)" type="number" min=".01" step=".01"/></Form></section>
 <section><h2>Recent expenses</h2><a className="button" href={"/api/finance/export?venue="+v}>Download finance CSV</a><div className="tableScroll"><table className="financeTable"><thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Amount</th></tr></thead><tbody>{data.expenses.map(e=><tr key={e.id}><td>{e.spent_on}</td><td>{e.category}</td><td>{e.description}</td><td>{kes(e.amount)}</td></tr>)}</tbody></table></div></section></main>;
}
