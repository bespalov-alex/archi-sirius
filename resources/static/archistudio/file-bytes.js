export function encodeBytes(bytes){
  let text='';
  for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(text);
}
export const decodeBytes=text=>Uint8Array.from(atob(text),char=>char.charCodeAt(0));
export async function readEntry(file,ref){
  if(!file)return null;
  return ref?.role==='file'?encodeBytes(new Uint8Array(await file.arrayBuffer())):file.text();
}
