import { z } from "zod";
import { pool, limit, keyed } from "./db";
import { Problem } from "./input";

const uuid = z.uuid();
const config = () => {
  const venue = uuid.safeParse(process.env.PAYHERO_VENUE_ID);
  const channel = Number(process.env.PAYHERO_CHANNEL_ID);
  const auth = process.env.PAYHERO_BASIC_AUTH?.trim();
  const origin = process.env.APP_ORIGIN;
  if (process.env.PAYHERO_ENABLED !== "true" || !venue.success || !Number.isSafeInteger(channel) || channel <= 0 || !auth || !origin?.startsWith("https://")) return null;
  return {venue:venue.data,channel,auth:auth.replace(/^Basic\s+/i,""),origin};
};
async function api(path:string, c: NonNullable<ReturnType<typeof config>>, body?:object) {
  return fetch("https://backend.payhero.co.ke/api/v2/"+path,{
    method:body?"POST":"GET", cache:"no-store", redirect:"error",
    headers:{"Authorization":"Basic "+c.auth,"Content-Type":"application/json"},
    body:body?JSON.stringify(body):undefined, signal:AbortSignal.timeout(12000)
  });
}
export async function paymentEnabled(hash:string){const c=config();return !!c && (await pool().query("select venue.payhero_available($1,$2) ok",[hash,c.venue])).rows[0].ok===true}
export async function latestPayment(hash:string) {
  const c=config(); if(!c) return null;
  return (await pool().query("select venue.payhero_latest($1,$2) data",[hash,c.venue])).rows[0].data;
}
type Attempt={id:string,state:string,reference?:string,checkout?:string};
export async function startPayment(hash:string, rawPhone:string) {
  const c=config(); if(!c) throw new Problem("Online payments are not enabled.",503);
  const phone=rawPhone.replace(/[\s-]/g,"").replace(/^\+254/,"0").replace(/^254/,"0");
  if(!/^0[17]\d{8}$/.test(phone)) throw new Problem("Enter a valid Kenyan mobile number.");
  await limit("payhero/phone/"+phone,2,600);
  await limit("payhero/quote/"+hash,3,600);
  await limit("payhero/global",20,600);
  const a=(await pool().query("select venue.payhero_start($1,$2) data",[hash,c.venue])).rows[0].data;
  if(!a) throw new Problem("Payment is unavailable for this quote. Check the date hold, amount or pending payment with the venue.",409);
  if(!a.fresh) return "An existing payment needs reconciliation. Do not send another payment.";
  try {
    const callback=c.origin+"/api/payhero/callback?key="+encodeURIComponent(keyed("payhero-callback",a.id));
    const res=await api("payments",c,{amount:a.amount/100,phone_number:phone,channel_id:c.channel,provider:"m-pesa",external_reference:a.id,callback_url:callback});
    const payload=await res.json().catch(()=>null);
    const reference=typeof payload?.reference==="string"&&payload.reference.length<=200?payload.reference:null;
    const checkout=typeof payload?.CheckoutRequestID==="string"&&payload.CheckoutRequestID.length<=200?payload.CheckoutRequestID:null;
    if(res.ok&&payload?.success===true&&reference){
      await pool().query("select venue.payhero_record($1,$2,$3,$4)",[a.id,reference,checkout,"queued"]);
      return "M-Pesa request sent. Approve it on your phone. This is not a confirmed payment.";
    }
    // A provider error may be ambiguous; never blindly retry a charge.
    await pool().query("select venue.payhero_record($1,$2,$3,$4)",[a.id,reference,checkout,"unknown"]);
    return "Payment request could not be confirmed. Contact the venue before retrying.";
  } catch {
    await pool().query("select venue.payhero_record($1,$2,$3,$4)",[a.id,null,null,"unknown"]);
    return "Payment request status is uncertain. Do not retry until the venue reviews it.";
  }
}
async function reconcile(a:Attempt,c:NonNullable<ReturnType<typeof config>>) {
  if(!a.reference||["review","failed"].includes(a.state)) return a.state;
  const res=await api("transaction-status?reference="+encodeURIComponent(a.reference),c);
  if(!res.ok) return a.state;
  const v=await res.json();
  if(v.reference!==a.reference || (v.CheckoutRequestID && a.checkout && v.CheckoutRequestID!==a.checkout) || v.provider!=="m-pesa") return a.state;
  const status=String(v.status||"").toUpperCase();
  if(!["SUCCESS","FAILED"].includes(status)) return a.state;
  if(status==="SUCCESS"&&v.success!==true)return a.state;
  const receipt=[v.provider_reference,v.third_party_reference].find(x=>typeof x==="string"&&/^[A-Z0-9]{10}$/.test(x))||null;
  return (await pool().query("select venue.payhero_result($1,$2,$3,$4) state",[a.id,a.reference,status,receipt])).rows[0].state as string;
}
export async function checkPayment(hash:string,id:string) {
  const c=config(); if(!c) throw new Problem("Online payments are not enabled.",503);
  await limit("payhero/check/"+hash,12,600);
  await limit("payhero/check/global",60,600);
  const a=(await pool().query("select venue.payhero_lookup($1,$2,$3) data",[uuid.parse(id),hash,c.venue])).rows[0].data;
  if(!a)throw new Problem("Payment unavailable.",404);
  const status=await reconcile(a,c);
  return status==="review"?"PayHero reports success. Staff must verify the amount before confirmation.":status==="failed"?"PayHero reports that the payment failed. You may retry.":"Payment pending or uncertain. Do not pay again until resolved.";
}
export async function callback(id:string,key:string) {
  const c=config();
  if(!c||!uuid.safeParse(id).success||key!==keyed("payhero-callback",id))return false;
  await limit("payhero/callback/"+id,12,600);
  const a=(await pool().query("select venue.payhero_callback_lookup($1,$2) data",[id,c.venue])).rows[0].data;
  if(a) await reconcile(a,c);
  return !!a;
}
