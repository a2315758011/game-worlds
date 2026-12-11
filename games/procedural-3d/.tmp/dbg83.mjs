const ex=await import(new URL('../dlc/explore.js',import.meta.url));
const store=new Map([['gw3d_explore_v1','{}']]);
globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
class Grp{constructor(){this.userData={};this.children=[];this.position={set(){}};this.rotation={y:0}}add(m){this.children.push(m)}}
const THREE={Group:Grp,Mesh:class{constructor(){this.userData={};this.position={set(){}}}},OctahedronGeometry:class{},CylinderGeometry:class{},BoxGeometry:class{},MeshLambertMaterial:class{}};
const scene={add(){},remove(){}};
let px=0,pz=0; const coins=[]; const toasts=[];
ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
px=100;pz=100;ex.tick(); px=400;pz=100;ex.tick(); px=100;pz=300;ex.tick();
console.log('chests before:',globalThis.__exploreChests());
for(let i=0;i<2;i++){ const cs=globalThis.__exploreChests(); px=cs[0].x; pz=cs[0].z; ex.tick(); console.log('iter',i,'chests now:',globalThis.__exploreChests().length); }
console.log('daily:',globalThis.__exploreDaily());
console.log('toasts:',toasts.join(' | '));
