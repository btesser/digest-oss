import {storePhoto} from "@/lib/photo-server";
import {getDb} from "@/db";import {photos} from "@/db/schema";import {bucket,fail,guardOrigin,HttpError,json,owner} from "@/lib/server";
export async function POST(request:Request){try{
 guardOrigin(request);const userId=await owner();const size=Number(request.headers.get("content-length")||0);if(size>4_000_000)throw new HttpError(413,"Please choose a photo under 4 MB.");
 const form=await request.formData();const file=form.get("photo");if(!(file instanceof File)||file.size>3_500_000||!file.size)throw new HttpError(400,"Choose a photo under 3.5 MB.");
 const bytes=new Uint8Array(await file.arrayBuffer());
 return json(await storePhoto(userId,crypto.randomUUID(),bytes),201);
}catch(e){return fail(e);}}
