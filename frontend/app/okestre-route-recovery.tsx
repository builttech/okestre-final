'use client';
import {useEffect} from 'react';
export default function RouteRecovery(){
 useEffect(()=>{
  if('navigation' in window)return;
  const entry=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined;
  if(entry?.type!=='reload')return;
  const initial=new URL(entry.name);
  if(initial.origin===location.origin&&(initial.pathname!==location.pathname||initial.search!==location.search)){
   location.reload();
  }
 },[]);
 return null;
}
