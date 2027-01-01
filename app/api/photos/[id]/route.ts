import {getDb} from "@/db";import {entries,photos} from "@/db/schema";import {and,eq} from "drizzle-orm";
import {photoInUse,bucket,fail,guardOrigin,HttpError,json,owner} from "@/lib/server";
export const dynamic="force-dynamic";
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){try{
 const userId=await owner(),{id}=await params;const p=await getDb().select().from(photos).where(and(eq(photos.id,id),eq(photos.userId,userId))).get();
 if(!p)throw new HttpError(404,"Photo not found.");const object=await bucket().get(p.objectKey);if(!object)throw new HttpError(404,"Photo not found.");
 return new Response(object.body,{headers:{"Content-Type":p.contentType,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'"}});
}catch(e){return fail(e);}}
export async function DELETE(request:Request,{params}:{params:Promise<{id:string}>}){try{
 guardOrigin(request);const userId=await owner(),{id}=await params;const db=getDb();
 const p=await db.select().from(photos).where(and(eq(photos.id,id),eq(photos.userId,userId))).get();if(!p)throw new HttpError(404,"Photo not found.");
 const used=await photoInUse(userId,id);if(used)throw new HttpError(409,"Delete the attached entry first.");
 await bucket().delete(p.objectKey);await db.delete(photos).where(eq(photos.id,id));return json({deleted:true});
}catch(e){return fail(e);}}
