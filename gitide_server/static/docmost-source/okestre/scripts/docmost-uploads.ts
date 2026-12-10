// The original Docmost media menu delegates persistence to Okestre.
const bindings=new WeakMap();
export const bindDocumentUploads=(editor,upload,report)=>bindings.set(editor,{upload,report});
export const getEditorUploadTarget=editor=>bindings.has(editor)?{kind:'okestre'}:null;
const send=(file,editor,image)=>{const b=bindings.get(editor);if(b)b.upload(file,image).catch(b.report)};
export const uploadImageAction=(file,editor)=>send(file,editor,true);
export const uploadAttachmentAction=(file,editor)=>send(file,editor,false);
export const uploadPdfAction=(file,editor)=>send(file,editor,'pdf');
export const uploadVideoAction=(file,editor)=>send(file,editor,'video');
export const uploadAudioAction=(file,editor)=>send(file,editor,'audio');
