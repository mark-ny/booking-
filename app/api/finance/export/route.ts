import {actor} from "../../../../lib/auth";
import {tx,member} from "../../../../lib/db";
import {id} from "../../../../lib/input";
export const dynamic="force-dynamic";
const cell=(x:unknown)=>{let v=String(x??"");if(/^[\s]*[=+@-]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};
export async function GET(req:Request){
 const user=await actor();if(!user)return new Response("Sign in",{status:401});
 const v=id.safeParse(new URL(req.url).searchParams.get("venue"));if(!v.success)return new Response("Invalid venue",{status:400});
 const rows=await tx(user,async c=>{await member(c,v.data,true);return (await c.query(`select * from (
 select (checked_at at time zone 'Africa/Nairobi')::date::text day,'Receipt' kind,ref description,verified amount from payments where venue_id=$1 and status='verified'
 union all select (created_at at time zone 'Africa/Nairobi')::date::text,'Refund',reason,-amount from refunds where venue_id=$1
 union all select spent_on::text,'Expense',category||': '||description,-amount from expenses where venue_id=$1) x order by day desc limit 20000`,[v.data])).rows}).catch(()=>null);
 if(!rows)return new Response("Access denied",{status:403});
 const csv=[["Date EAT","Type","Description","Amount KES"].map(cell).join(","),...rows.map(r=>[r.day,r.kind,r.description,(Number(r.amount)/100).toFixed(2)].map(cell).join(","))].join("\r\n");
 return new Response(csv,{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=venue-finance.csv","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}