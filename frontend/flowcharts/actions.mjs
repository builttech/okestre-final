export const ACTIONS={
  user:{label:'Usuário',symbol:'👤',path:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a8 8 0 0 1 16 0v2'},
  system:{label:'Sistema',symbol:'🖥',path:'M3 3h18v13H3z M12 16v5 M7 21h10'},
  automation:{label:'Automação',symbol:'⚡',path:'M13 2L4 14h7l-1 8 10-13h-7z'},
  ai:{label:'IA',symbol:'✦',path:'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z M20 2v4 M18 4h4'},
  loading:{label:'Loading',symbol:'⟳',path:'M21 12a9 9 0 1 1-9-9'},
  data:{label:'Data',symbol:'▤',path:'M21 5c0 2-4 3-9 3S3 7 3 5s4-3 9-3 9 1 9 3 M3 5v14c0 2 4 3 9 3s9-1 9-3V5 M3 12c0 2 4 3 9 3s9-1 9-3'},
  email:{label:'Email',symbol:'📧',path:'M3 5h18v14H3z M3 5l9 7 9-7 M3 19l6-6 M21 19l-6-6'},
  resend:{label:'Resend',symbol:'↻',path:'M6 21V3h7a5 5 0 0 1 0 10H6 M12 13l7 8'},
  supabase:{label:'Supabase',symbol:'ϟ',path:'M13 2L3 14h9V2 M12 22l9-12h-9v12'},
  bird:{label:'Bird',symbol:'🕊',path:'M3 12l5 1-3-7 8 6 2-6 3 2 4 1-4 3c-1 5-5 8-10 7l-5-7 M16 8h.1'},
};
export function actionLabel(data,legacyIcons=false){const action=ACTIONS[data.actionType];return (action?(legacyIcons?action.symbol:'['+action.label+']')+' ':'')+data.label;}
export function parseAction(label){for(const [actionType,action] of Object.entries(ACTIONS)){for(const prefix of ['['+action.label+'] ',action.symbol+' '])if(label.startsWith(prefix))return {actionType,label:label.slice(prefix.length)};}return {label};}
export function actionSvg(type,x,y,stroke){const a=ACTIONS[type];return a?`<g data-action="${type}" transform="translate(${x},${y}) scale(.7)" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><title>${a.label}</title><path d="${a.path}"/></g>`:'';}
