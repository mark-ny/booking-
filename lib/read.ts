import { pool, tx, keyed, member } from "./db";
export type Space = { id: string; name: string; capacity: number };
export type Package = {
  id: string;
  name: string;
  description: string;
  price: number;
};
export type Store = {
  name: string;
  slug: string;
  location: string;
  description: string;
  contact: string;
  photos: string[];
  brand_theme?: string;
  tagline?: string;
  spaces: Space[];
  packages: Package[];
};
export type Offer = {
  venue: string;
  space: string;
  event: string;
  start: string;
  end: string;
  version: number;
  package: Package;
  extras: { name: string; price: number }[];
  terms: string;
  total: number;
  deposit: number;
  expiry: string;
  net: number;
  state: string;
  reported: boolean;
  payheroEnabled?: boolean;
  payhero?: {id:string;state:string}|null;
  instructions: string | null;
  receipts?:{reference:string;amount:number;verified_at:string}[];
};
export async function storefront(slug: string): Promise<Store | null> {
  return (await pool().query("select venue.storefront($1) data", [slug]))
    .rows[0].data;
}
export async function workspace(user: string, venue?: string, bid?: string) {
  return tx(user, async (c) => {
    const venues = (
      await c.query(
        "select v.*,member_role(id) role from venues v order by name",
      )
    ).rows;
    const admin = (await c.query("select is_admin() ok")).rows[0].ok as boolean;
    const v = venue || venues[0]?.id;
    if (!v) return { venues, admin };
    await member(c, v);
    const config = venues.find((x) => x.id === v);
    const queries = [
      ["select * from spaces where venue_id=$1 order by name", [v]],
      ["select * from packages where venue_id=$1 order by price", [v]],
      [
        `select b.*,s.name space,q.version,q.total,q.deposit,q.expiry,a.net,
     case when b.state<>'quoted' then b.state when q.expiry<=now() then 'expired'
     when sl.validity @> now() then 'quote held' else 'quote sent' end stage,
     (select action from history where booking_id=b.id order by id desc limit 1) last_action,
     exists(select from payments where booking_id=b.id and status='reported') pending
     from bookings b join spaces s on s.id=b.space_id join accounts a on a.id=b.id
     left join lateral(select * from quotes where booking_id=b.id order by version desc limit 1) q on true
     left join slots sl on sl.booking_id=b.id where b.venue_id=$1 order by b.start_at,b.created_at`,
        [v],
      ],
      [
        `select sl.id,sl.booking_id,sl.kind,sl.label,s.name space,lower(period) start_at,upper(period) end_at,upper(validity) expiry
     from slots sl join spaces s on s.id=sl.space_id where sl.venue_id=$1 and validity @> now() and upper(period)>now() order by lower(period)`,
        [v],
      ],
      [
        "select user_id,role from members where venue_id=$1 order by role,user_id",
        [v],
      ],
    ] as const;
    const [spaces, packages, bookings, calendar, team] = await Promise.all(
      queries.map(([sql, args]) => c.query(sql, [...args]).then((r) => r.rows)),
    );
    const notifications = process.env.NEON_AUTH_BASE_URL ? (await c.query("select n.id,n.kind,n.status,n.created_at,b.id booking_id,b.guest,b.event,b.start_at from notification_outbox n join bookings b on b.id=n.booking_id where n.venue_id=$1 and n.status='queued' order by n.created_at desc limit 100",[v])).rows : [];
    const selected = bookings.find((x) => x.id === bid);
    const detail = selected
      ? {
          quotes: (
            await c.query(
              "select version,status,snapshot,total,deposit,expiry,case when status='current' then nonce end nonce from quotes where venue_id=$1 and booking_id=$2 order by version desc",
              [v, bid],
            )
          ).rows.map((q) => ({
            ...q,
            link: q.nonce
              ? process.env.APP_ORIGIN + "/quote#" + keyed("quote", q.nonce)
              : null,
            nonce: undefined,
          })),
          payheroAttempts: process.env.NEON_AUTH_BASE_URL ? (await c.query("select id,state,amount,provider_ref,receipt,created_at from payhero_attempts where venue_id=$1 and booking_id=$2 order by created_at desc",[v,bid])).rows : [],
          payments: (
            await c.query(
              "select id,ref,reported,verified,flag,status,checked_at,checked_by from payments where venue_id=$1 and booking_id=$2 order by created_at desc",
              [v, bid],
            )
          ).rows,
          history: (
            await c.query(
              "select action,detail,actor,created_at from history where venue_id=$1 and booking_id=$2 order by id desc",
              [v, bid],
            )
          ).rows,
        }
      : null;
    return {
      venues,
      admin,
      config,
      spaces,
      packages,
      bookings,
      calendar,
      team,
      selected,
      detail,
      notifications,
    };
  });
}
