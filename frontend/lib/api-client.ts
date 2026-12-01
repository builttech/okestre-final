/**
 * Typed external HTTP boundary. Never put backend secrets in client code.
 * NEXT_PUBLIC_API_BASE_URL is configured by the application owner.
 */
export class ApiError extends Error {
 constructor(public status:number,public payload:unknown){
  super('API request failed with HTTP '+status);
  this.name='ApiError';
 }
}
export interface ApiRequestOptions<TBody=unknown> extends Omit<RequestInit, 'body'> {
 body?:TBody;
 bearerToken?:string;
}
export async function apiRequest<TResponse, TBody = unknown>(
 path:string, options:ApiRequestOptions<TBody>={}
):Promise<TResponse>{
 if(!path.startsWith('/')||path.startsWith('//'))throw new Error('API path must be relative');
 const {bearerToken,body,...init}=options;
 const base=(process.env.NEXT_PUBLIC_API_BASE_URL||'').replace(/\/+$/,'');
 const headers=new Headers(init.headers);
 if(bearerToken)headers.set('Authorization','Bearer '+bearerToken);
 let payload:BodyInit|undefined;
 if(body!==undefined){
  if(body instanceof FormData)payload=body;
  else if(typeof body==='string')payload=body;
  else {payload=JSON.stringify(body);if(!headers.has('Content-Type'))headers.set('Content-Type','application/json');}
 }
 const response=await fetch(base+path,{...init,headers,body:payload});
 let result:unknown;
 const type=response.headers.get('content-type')||'';
 if(response.status===204)result=undefined;
 else if(type.includes('application/json'))result=await response.json();
 else result=await response.text();
 if(!response.ok)throw new ApiError(response.status,result);
 return result as TResponse;
}
