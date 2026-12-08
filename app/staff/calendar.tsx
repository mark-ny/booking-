"use client";
import {useState,useEffect} from "react";
import {stamp} from "../../lib/format";
type Entry={id:string;label:string;kind:string;start_at:string;end_at:string;booking_id:string|null;space:string;expiry:string|null};
const day=(x:string|number)=>new Date(new Date(x).getTime()+10800000).toISOString().slice(0,10);
export function Month({entries,venue,month}:{entries:Entry[];venue:string;month?:string}){
 const [now,setNow]=useState(0),[space,setSpace]=useState(""),[kind,setKind]=useState("");
 useEffect(()=>{const tick=()=>setNow(Date.now());const first=setTimeout(tick,0);const timer=setInterval(tick,15000);return()=>{clearTimeout(first);clearInterval(timer)}},[]);
 const today=day(now||Date.now()), selected=month&&/^20\d{2}-(0[1-9]|1[012])$/.test(month)?month:today.slice(0,7);
 const first=new Date(selected+"-01T12:00:00Z"),offset=(first.getUTCDay()+6)%7,days=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
 const nav=(step:number)=>"/staff?venue="+venue+"&month="+new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+step,1)).toISOString().slice(0,7)+"#calendar";
 const filtered=entries.filter(e=>(!space||e.space===space)&&(!kind||e.kind===kind)&&(!e.expiry||!now||Date.parse(e.expiry)>now));
 return <div className="month"><div className="pair"><label>Event space<select value={space} onChange={e=>setSpace(e.target.value)}><option value="">All spaces</option>{[...new Set(entries.map(e=>e.space))].sort().map(x=><option key={x}>{x}</option>)}</select></label><label>Status<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">All statuses</option><option value="hold">Held</option><option value="confirmed">Confirmed</option><option value="block">Blocked</option></select></label></div>
 <div className="monthHead"><a href={nav(-1)} aria-label="Previous month">←</a><h3>{first.toLocaleString("en-GB",{timeZone:"Africa/Nairobi",month:"long",year:"numeric"})}</h3><a href={nav(1)} aria-label="Next month">→</a></div>
 <div className="calendarLegend"><span className="slot-hold">Held</span><span className="slot-confirmed">Confirmed</span><span className="slot-block">Blocked</span></div>
 <div className="monthGrid">{["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(d=><strong className="weekday" key={d}>{d}</strong>)}{Array.from({length:offset},(_,i)=><div aria-hidden key={"pad"+i}/>)}{Array.from({length:days},(_,i)=>{const key=selected+"-"+String(i+1).padStart(2,"0");const items=filtered.filter(e=>day(e.start_at)<=key&&day(Date.parse(e.end_at)-1)>=key);return <div className={"cell "+(items.length?"occupied ":"")+(today===key?"today":"")} key={key}><time dateTime={key}>{i+1}</time>{items.map(e=><a className={"slot-"+e.kind} key={e.id} href={"#slot-"+e.id} title={e.label+" · "+e.space+" · "+stamp(e.start_at)}>{e.label}</a>)}</div>})}</div>
 <h3>Active holds</h3>{filtered.filter(e=>e.kind==="hold"&&e.expiry).length===0?<p>No active holds.</p>:filtered.filter(e=>e.kind==="hold"&&e.expiry).map(e=><p key={e.id}><a href={"#slot-"+e.id}>{e.label}</a> · {now?Math.max(0,Math.ceil((Date.parse(e.expiry!)-now)/60000))+" minutes remaining":stamp(e.expiry!)}</p>)}
 </div>
}