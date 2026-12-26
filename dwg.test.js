'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
require('./dwg.js');
const {preview}=globalThis.Dwg;

// Minimal test containers: only a file header and bounded preview records.
// All image bytes use the repository's OCR test image or synthetic pixels.
const png=readFileSync(join(__dirname,'ocrtest','test0.png'));
const marker=Buffer.from('1f256d07d43628289d57ca3f9d44102b','hex');
const base=448, first=base+21;
function drawing(entries,version='AC1032') {
  const size=1+entries.length*9+entries.reduce((sum,[,bytes])=>sum+bytes.length,0);
  const file=Buffer.alloc(base+20+size+16);
  file.write(version);
  file.writeUInt32LE(base,13);
  marker.copy(file,base);
  file.writeUInt32LE(size,base+16);
  file[base+20]=entries.length;
  let addr=first+9*entries.length;
  entries.forEach(([code,bytes],i)=>{
    const p=first+i*9;
    file[p]=code;
    file.writeUInt32LE(addr,p+1);
    file.writeUInt32LE(bytes.length,p+5);
    bytes.copy(file,addr);
    addr+=bytes.length;
  });
  marker.map(x=>x^255).copy(file,addr);
  return file;
}
function dib(bits=8) {
  // 3 x 2 pixels, each scanline rounded to a 4-byte boundary.
  const palette=bits===8?1024:0;
  const bytes=Buffer.alloc(40+palette+Math.ceil(bits*3/32)*8);
  bytes.writeUInt32LE(40);
  bytes.writeInt32LE(3,4);
  bytes.writeInt32LE(bits===24?-2:2,8);
  bytes.writeUInt16LE(1,12);
  bytes.writeUInt16LE(bits,14);
  return bytes;
}
test('DWG PNG extraction uses absolute offsets relative to the input view',()=>{
  const file=drawing([[1,Buffer.alloc(80)],[6,png]]);
  const bytes=Buffer.concat([Buffer.alloc(53),file]).subarray(53);
  const image=preview(bytes);
  assert.equal(image.mime,'image/png');
  assert.equal(image.width,png.readUInt32BE(16));
  assert.equal(image.height,png.readUInt32BE(20));
  assert.deepEqual(Buffer.from(image.bytes),png);
  assert.equal(image.bytes.buffer.byteLength,png.length);
});
test('DWG indexed DIB and top-down RGB DIB get the correct BMP header and row padding',()=>{
  for(const depth of [8,24]) {
    const pixels=dib(depth);
    const image=preview(drawing([[1,Buffer.alloc(80)],[2,pixels]],'AC1014'));
    assert.deepEqual([image.mime,image.width,image.height],['image/bmp',3,2]);
    const bmp=Buffer.from(image.bytes);
    assert.equal(bmp.toString('ascii',0,2),'BM');
    assert.equal(bmp.readUInt32LE(2),pixels.length+14);
    assert.equal(bmp.readUInt32LE(10),depth===8?1078:54);
    assert.deepEqual(bmp.subarray(14),pixels);
  }
});
test('DWG prefers PNG when several thumbnail formats exist',()=>{
  const file=drawing([[2,dib()],[6,png]]);
  assert.equal(preview(file).mime,'image/png');
});
test('DWG without a supported preview does not search for unrelated images',()=>{
  assert.equal(preview(drawing([])),null);
  assert.equal(preview(drawing([[1,Buffer.alloc(80)]])),null);
  assert.equal(preview(drawing([[3,png]])),null);
  const file=drawing([[6,png]]);
  file.writeUInt32LE(0,13);
  assert.equal(preview(file),null);
});
test('DWG rejects wrong signatures and corrupt section boundaries',()=>{
  assert.throws(()=>preview(png),/DWG/);
  assert.throws(()=>preview(Buffer.from('AC1032')),/DWG/);
  const file=drawing([[6,png]]);
  assert.throws(()=>preview(file.subarray(0,-1)),/DWG/);
  for(const addr of [13,base,base+16,base+20,first+4,first+8,file.length-1]){
    const modified=Buffer.from(file);
    modified[addr]^=255;
    assert.throws(()=>preview(modified),/DWG/);
  }
});
test('DWG ignores unsafe dimensions and incomplete image payloads',()=>{
  const huge=Buffer.from(png);
  huge.writeUInt32BE(0xffffffff,16);
  const invalidPalette=dib();
  invalidPalette.writeUInt32LE(257,32);
  for (const record of [[6,huge],[6,png.subarray(0,-12)],[2,dib().subarray(0,-1)],[2,invalidPalette]]) {
    assert.equal(preview(drawing([record])),null);
  }
});
