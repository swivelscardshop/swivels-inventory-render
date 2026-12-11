import { timingSafeEqual } from 'node:crypto';
export function tcgPassword(){return process.env.INVENTORY_ACCESS_PASSWORD || process.env.AI_INVENTORY_ADMIN_TOKEN || '';}
export function tcgAuthorized(r:Request){
 const password=tcgPassword();
 if(password.length<16)return false;
 const expected=Buffer.from('Basic '+Buffer.from('swivels:'+password).toString('base64'));
 const actual=Buffer.from(r.headers.get('authorization')||'');
 return actual.length===expected.length&&timingSafeEqual(actual,expected);
}
export function tcgUnauthorized(){return new Response('Inventory access requires a configured password and browser sign-in.',{status:401,headers:{'WWW-Authenticate':'Basic realm="Swivels Inventory", charset="UTF-8"','Cache-Control':'no-store'}});}
