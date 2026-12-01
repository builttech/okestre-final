'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
export type AsyncState<T> =
 |{status:'idle';data:null;error:null}
 |{status:'loading';data:null;error:null}
 |{status:'success';data:T;error:null}
 |{status:'error';data:null;error:Error};
export function useAsyncOperation<T,TArgs extends unknown[]>(
 operation:(signal:AbortSignal,...args:TArgs)=>Promise<T>
){
 const [state,setState]=useState<AsyncState<T>>({status:'idle',data:null,error:null});
 const controller=useRef<AbortController|null>(null);
 const sequence=useRef(0);
 const run=useCallback(async(...args:TArgs):Promise<T>=>{
  controller.current?.abort();
  const active=new AbortController();controller.current=active;
  const version=++sequence.current;
  setState({status:'loading',data:null,error:null});
  try{
   const data=await operation(active.signal,...args);
   if(!active.signal.aborted&&version===sequence.current)setState({status:'success',data,error:null});
   return data;
  }catch(cause){
   if(!active.signal.aborted&&version===sequence.current)setState({status:'error',data:null,error:cause instanceof Error?cause:new Error(String(cause))});
   throw cause;
  }
 },[operation]);
 const cancel=useCallback(()=>{controller.current?.abort();sequence.current++;setState({status:'idle',data:null,error:null});},[]);
 useEffect(()=>()=>{controller.current?.abort();sequence.current++;},[]);
 return {state,run,cancel};
}
