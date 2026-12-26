// Read only the preview section defined by the DWG header. No model-space
// geometry, layout, or precision dimension data is inferred from a thumbnail.
(function (root) {
  'use strict';

  const marker = [0x1f,0x25,0x6d,0x07,0xd4,0x36,0x28,0x28,0x9d,0x57,0xca,0x3f,0x9d,0x44,0x10,0x2b];
  const signature = [137,80,78,71,13,10,26,10];
  const maxBytes = 12 * 1024 * 1024;
  const safeSize = (w,h) => w > 0 && h > 0 && w <= 8192 && h <= 8192 && w*h <= 12000000;
  const view = src => new DataView(src.buffer,src.byteOffset,src.byteLength);

  function invalid() {
    throw Error('DWG 파일 형식과 미리보기 영역을 확인할 수 없습니다. CAD에서 다시 저장하거나 PDF로 내보내세요.');
  }

  function png(src) {
    if (src.length < 57 || !signature.every((v,i)=>src[i]===v)) return null;
    const data = view(src);
    const width = data.getUint32(16), height = data.getUint32(20);
    if (!safeSize(width,height) || data.getUint32(8)!==13 || data.getUint32(12)!==0x49484452) return null;
    // Bound chunk processing and stop at IEND. Actual decoding is delegated to
    // the browser before any preview image is accepted into the quote.
    let hasPixels=false;
    for (let p=33,n=0; p+12<=src.length && n<4096; n++) {
      const size=data.getUint32(p), type=data.getUint32(p+4);
      p+=size+12;
      if (p>src.length || type===0x49484452 || type===0x6163544c) return null;
      if (type===0x49444154 && size) hasPixels=true;
      if (type===0x49454e44) {
        if (!hasPixels || size!==0) return null;
        return {mime:'image/png',width,height,bytes:new Uint8Array(src.subarray(0,p))};
      }
    }
    return null;
  }

  // A DWG code-2 image is a packed Windows DIB: reconstruct its 14-byte
  // BITMAPFILEHEADER, taking indexed palettes and external bit masks into account.
  function bitmap(src) {
    if (src.length < 40) return null;
    const data=view(src);
    const header=data.getUint32(0,true), width=data.getInt32(4,true), height=Math.abs(data.getInt32(8,true));
    const depth=data.getUint16(14,true), compression=data.getUint32(16,true);
    if (![40,52,56,108,124].includes(header) || !safeSize(width,height) ||
        data.getUint16(12,true)!==1 || ![1,4,8,16,24,32].includes(depth)) return null;
    if (compression!==0 && !(compression===3 && [16,32].includes(depth))) return null;
    const colors=data.getUint32(32,true) || (depth<=8 ? 2**depth : 0);
    if (colors>Math.min(2**depth,65536)) return null;
    const start=header+colors*4+(header===40 && compression===3 ? 12 : 0);
    const end=start+Math.ceil(width*depth/32)*4*height;
    if (end>src.length) return null;
    const bytes=new Uint8Array(14+end), file=view(bytes);
    bytes.set([66,77]);
    file.setUint32(2,bytes.length,true);
    file.setUint32(10,14+start,true);
    bytes.set(src.subarray(0,end),14);
    return {mime:'image/bmp',width,height,bytes};
  }

  function preview(src) {
    if (!(src instanceof Uint8Array) || src.length<64) invalid();
    const version=String.fromCharCode(...src.subarray(0,6));
    if (!/^AC10\d\d$/.test(version)) invalid();
    // Older files precede the R13 preview section layout.
    if (+version.slice(2)<1012) return null;
    const data=view(src), base=data.getUint32(13,true);
    if (base===0 || base===0xffffffff) return null;
    if (base<21 || base+37>src.length || !marker.every((v,i)=>src[base+i]===v)) invalid();
    const end=base+20+data.getUint32(base+16,true), count=src[base+20];
    const recordsEnd=base+21+count*9;
    if (end<recordsEnd || end+16>src.length || !marker.every((v,i)=>src[end+i]===(v^255))) invalid();

    // Addresses are absolute file offsets. Only follow entries entirely
    // between the descriptor table and this preview's closing sentinel.
    const entries=[];
    for (let p=base+21; p<recordsEnd; p+=9) {
      const type=src[p], pos=data.getUint32(p+1,true), size=data.getUint32(p+5,true);
      if ((type!==2 && type!==6) || !size) continue;
      if (pos<recordsEnd || pos+size>end) invalid();
      if (size<=maxBytes) entries.push({type,pos,size});
    }
    // Prefer a PNG over a legacy DIB. Unsupported or absent thumbnails
    // leave the drawing available for manual entry.
    for (const type of [6,2]) {
      for (const entry of entries) {
        if (entry.type!==type) continue;
        const part=src.subarray(entry.pos,entry.pos+entry.size);
        const image=type===6 ? png(part) : bitmap(part);
        if (image) return image;
      }
    }
    return null;
  }

  root.Dwg=Object.freeze({preview});
})(globalThis);
