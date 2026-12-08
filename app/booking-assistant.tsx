"use client";
import {useState} from "react";
import {submit} from "./forms";
export default function BookingAssistant({slug}:{slug:string}){
 const [answer,setAnswer]=useState("Choose a topic to learn more about this venue."),[busy,setBusy]=useState(false),[mode,setMode]=useState("guide");
 async function ask(topic:string){if(busy)return;setBusy(true);try{const r=await submit({action:"bookingAssistant",slug,topic});setAnswer(r.answer);setMode(r.mode)}catch{setAnswer("The guide is unavailable. Please contact the venue.");setMode("guide")}finally{setBusy(false)}}
 return <section className="assistantPanel"><p className="kicker">Venue concierge</p><h2>Need help planning?</h2><p>Explore the venue before requesting a quote.</p><div className="assistantTopics">{[["capacity","Capacity"],["packages","Packages"],["booking","How to book"],["payment","Payments"],["location","Location"]].map(([key,label])=><button key={key} type="button" className="quiet" disabled={busy} onClick={()=>ask(key)}>{label}</button>)}</div><p className="assistantAnswer" aria-live="polite">{busy?"Checking venue information…":answer}</p><small>{mode==="ai"?"AI-assisted summary":"Venue information guide"} · No reservation is made by the assistant.</small><p><a href="#enquiry">Request a quote ↗</a></p></section>;
}