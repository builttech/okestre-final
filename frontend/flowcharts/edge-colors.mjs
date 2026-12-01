export const LABEL_COLORS={
  red:{label:'Vermelho',text:'#fca5a5',background:'#450a0a',svg:'#b91c1c'},
  green:{label:'Verde',text:'#86efac',background:'#052e16',svg:'#15803d'},
  blue:{label:'Azul',text:'#93c5fd',background:'#172554',svg:'#1d4ed8'},
  yellow:{label:'Amarelo',text:'#fde047',background:'#422006',svg:'#a16207'},
};
export const labelColor=value=>Object.hasOwn(LABEL_COLORS,value)?LABEL_COLORS[value]:null;
