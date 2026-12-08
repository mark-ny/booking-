import { NextResponse } from "next/server";
import { callback } from "../../../../lib/payhero";
export const dynamic="force-dynamic";
export async function POST(req:Request){
  const length=Number(req.headers.get("content-length")||0);
  if(length>16384)return NextResponse.json({ok:false},{status:413});
  const reader=req.body?.getReader();if(!reader)return NextResponse.json({ok:false},{status:400});
  const chunks:Uint8Array[]=[];let size=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16384){await reader.cancel();return NextResponse.json({ok:false},{status:413})}chunks.push(value);}
    const body=JSON.parse(Buffer.concat(chunks).toString());
    const id=body?.response?.ExternalReference;
    const key=new URL(req.url).searchParams.get("key");
    if(typeof id!=="string"||!key)return NextResponse.json({ok:false},{status:400});
    const ok=await callback(id,key);
    return NextResponse.json({ok},{status:ok?200:404,headers:{"Cache-Control":"no-store"}});
  }catch{return NextResponse.json({ok:false},{status:503})}
}
