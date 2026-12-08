import Link from "next/link";
import {tx} from "../lib/db";
import {id} from "../lib/input";
export async function selectVenue(user:string,requested:string|undefined,owner:boolean){
 if(requested&&!id.safeParse(requested).success)return null;
 return tx(user,async c=>(await c.query("select id from venues where ($1::uuid is null or id=$1) and (not $2::boolean or member_role(id)='owner') and member_role(id) is not null order by name,id limit 1",[requested||null,owner])).rows[0]?.id as string|undefined||null);
}
export function VenueUnavailable(){return <main id="main" className="narrow"><h1>Choose a venue</h1><p>No accessible venue matches this page. An owner must grant you access, or select one of your venues from the dashboard.</p><Link className="button" href="/staff">Staff desk</Link> <Link href="/admin">Administration</Link></main>}
