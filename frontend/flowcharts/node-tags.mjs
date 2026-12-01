export const NODE_TAGS={
  new:{label:'Novo',text:'#86efac',background:'#052e16',border:'#22c55e',width:44},
  updated:{label:'Atualização',text:'#bfdbfe',background:'#172554',border:'#60a5fa',width:76},
};
export function tagLabel(data){return data.label+(NODE_TAGS[data.statusTag]?' ['+NODE_TAGS[data.statusTag].label+']':'');}
export function parseTag(label){for(const [statusTag,tag] of Object.entries(NODE_TAGS)){const suffix=' ['+tag.label+']';if(label.endsWith(suffix))return {label:label.slice(0,-suffix.length),statusTag};}return {label};}
export function tagSvg(type,x,y){const tag=NODE_TAGS[type];return tag?`<g data-node-tag="${type}"><rect x="${x+180-tag.width}" y="${y-22}" width="${tag.width}" height="18" rx="3" fill="${tag.background}" stroke="${tag.border}"/><text x="${x+180-tag.width/2}" y="${y-10}" text-anchor="middle" fill="${tag.text}" font-size="9">${tag.label}</text></g>`:'';}
