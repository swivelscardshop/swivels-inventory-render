import { NextResponse } from 'next/server';
import { tcgAuthorized,tcgPassword,tcgUnauthorized } from './lib/tcg-auth';
export function proxy(request:Request){
 if(tcgPassword().length>=16&&!tcgAuthorized(request))return tcgUnauthorized();
 return NextResponse.next();
}
export const config={matcher:['/']};
