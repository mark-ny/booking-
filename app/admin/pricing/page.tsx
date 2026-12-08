import Link from "next/link";
import {redirect,notFound} from "next/navigation";
import {actor} from "../../../lib/auth";
import {tx,member} from "../../../lib/db";
import {id} from "../../../lib/input";
import {Form} from "../../forms";
import {Field} from "../../fields";
export const dynamic="force-dynamic";
export const metadata={title:"Pricing rules",robots:{index:false,follow:false}};
export default async function Pricing({searchParams}:{searchParams:Promise<{venue?:string}>}){
 const user=await actor();if(!user)redirect("/staff");const v=id.safeParse((await searchParams).venue);if(!v.success)notFound();
 const rules=await tx(user,async c=>{await member(c,v.data,true);return (await c.query("select id,label,kind,percent,starts_on::text starts_on,ends_on::text ends_on,code,active from pricing_rules where venue_id=$1 order by created_at desc limit 100",[v.data])).rows}).catch(()=>null);if(!rules)notFound();
 return <main className="desk" id="main"><nav className="deskNav"><Link href="/admin">Administration</Link><Link href={"/staff?venue="+v.data}>Staff desk</Link></nav><h1>Dynamic pricing</h1><p>Rules adjust the package price only when a new quotation is issued. Weekend and seasonal adjustments plus an optional promo code are additive, limited to -50% to +100%. Existing quotations remain unchanged. Avoid overlapping seasons.</p><section className="paper"><h2>Add rule</h2><Form action="priceRule" values={{venue:v.data}} label="Create pricing rule" reset><Field name="label" label="Rule name" maxLength={100}/><label>Rule type<select name="kind"><option value="weekend">Weekend</option><option value="season">Season</option><option value="promo">Promotional code</option></select></label><Field name="percent" label="Adjustment percent (negative = discount)" type="number" min={-50} max={100} step="1"/><Field name="starts" label="Season start (season only)" type="date" required={false}/><Field name="ends" label="Season end (season only)" type="date" required={false}/><Field name="code" label="Promo code (promo only)" required={false} maxLength={24}/></Form></section><h2>Pricing rules</h2><div className="crmGrid">{rules.map(r=><article className="crmCard" key={r.id}><span className="status">{r.active?"Active":"Disabled"}</span><h3>{r.label}</h3><p>{r.kind} · {r.percent}%</p><p>{r.code||""} {r.starts_on||""} {r.ends_on||""}</p><Form action="priceToggle" values={{venue:v.data,rule:r.id,active:r.active?"no":"yes"}} label={r.active?"Disable rule":"Enable rule"}/></article>)}</div></main>;
}