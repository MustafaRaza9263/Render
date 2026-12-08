import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import fs from 'fs';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(process.argv[2]);
await doc.transform(dequantize());
const out = [];
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue;
  const M = node.getWorldMatrix();
  for (const p of mesh.listPrimitives()) {
    const pos = p.getAttribute('POSITION'); const idx = p.getIndices();
    const mat = p.getMaterial()?.getName() || '';
    const n = idx ? idx.getCount() : pos.getCount();
    const v = [0,0,0];
    const tris = [];
    for (let i = 0; i < n; i++) {
      const k = idx ? idx.getScalar(i) : i; pos.getElement(k, v);
      const x = M[0]*v[0]+M[4]*v[1]+M[8]*v[2]+M[12], y = M[1]*v[0]+M[5]*v[1]+M[9]*v[2]+M[13], z = M[2]*v[0]+M[6]*v[1]+M[10]*v[2]+M[14];
      tris.push(+x.toFixed(3), +y.toFixed(3), +z.toFixed(3));
    }
    out.push({ node: node.getName(), mat, tris });
  }
}
fs.writeFileSync(process.argv[3], JSON.stringify(out));
console.log(out.length, out.map(o => o.node + ':' + o.mat + ':' + o.tris.length / 9).join(' | ').slice(0, 1500));
