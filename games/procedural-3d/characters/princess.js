// 梦幻公主：程序化角色资源包（按需加载，不进初始加载链）
const M=(c,e=0x000000,ei=0)=>new THREE.MeshStandardMaterial({color:c,emissive:e,emissiveIntensity:ei,roughness:.5,metalness:.3});
export default {
  id:'princess', name:'梦幻公主', ver:1,
  colors:{a:0xb48ce8,d:0x6a4aa8,t:0xd0b3ff,s:0xffd46e},
  apply(pv){
    const add=[];
    const pur=M(0xb48ce8), gold=M(0xf5d47a,0x8a6a10,.4), star=M(0xfff0a0,0xffe184,.8);
    const gown=new THREE.Mesh(new THREE.ConeGeometry(.5,.9,14),pur);
    gown.position.y=.62; add.push(gown);
    const crown=new THREE.Mesh(new THREE.CylinderGeometry(.13,.16,.12,8),gold);
    crown.position.y=2.1; add.push(crown);
    for(let i=0;i<5;i++){
      const sp=new THREE.Mesh(new THREE.ConeGeometry(.03,.1,4),gold);
      const a=i/5*Math.PI*2;
      sp.position.set(Math.cos(a)*.14,2.19,Math.sin(a)*.14); add.push(sp);
    }
    const wand=new THREE.Mesh(new THREE.CylinderGeometry(.015,.015,.5,6),gold);
    wand.position.set(.3,1.5,.1); wand.rotation.z=-.4; add.push(wand);
    const tip=new THREE.Mesh(new THREE.OctahedronGeometry(.07),star);
    tip.position.set(.39,1.73,.1); add.push(tip);
    add.forEach(m=>{m.castShadow=true;pv.add(m);});
    return add;
  }
};
