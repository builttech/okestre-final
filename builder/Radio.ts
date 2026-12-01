// Preserve the existing Radio and add opt-in controlled selection for composite components.
import { RADIO_COMPONENT as original } from './Radio.previous';
export const PREVIOUS_RADIO_COMPONENT=original;
function replace(source:string,needle:string,output:string){
 if(!source.includes(needle))throw Error('Radio controlled contract changed: '+needle);
 return source.replace(needle,()=>output);
}
let s=original;
s=replace(s,"  checked = false,","  checked = false,\n  controlled = false,");
s=replace(s,"  const [selected, setSelected] = useState(Boolean(checked));","  const [localSelected, setSelected] = useState(Boolean(checked));\n  const selected = controlled ? Boolean(checked) : localSelected;");
s=replace(s,"    // A native radio change doesn't fire an event on the radio that the","    if (controlled) return;\n    // A native radio change doesn't fire an event on the radio that the");
s=replace(s,"  }, [resolvedName]);","  }, [resolvedName, controlled]);");
s=replace(s,"    setSelected(event.target.checked);","    if (!controlled) setSelected(event.target.checked);");
export const RADIO_COMPONENT=s;
