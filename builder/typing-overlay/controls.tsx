const encode=(chars:string)=>encodeURIComponent(JSON.stringify({chars})).replace(/'/g,'%27');
export const defaultTyping=encode('/@');
export function TypingControls({value,save}:{value?:string;save:(encoded:string)=>void}){
 const chars=JSON.parse(decodeURIComponent(value||defaultTyping)).chars??'/@';
 return <label style={{fontSize:12}}>Caracteres de abertura
  <input aria-label="Caracteres de abertura" maxLength={24} defaultValue={chars}
   style={{width:'100%',padding:6,borderRadius:6,background:'var(--bg-input, #8882)',border:'1px solid #8885',font:'inherit',color:'inherit'}}
   onChange={e=>save(encode(e.currentTarget.value))}/>
 </label>;
}
