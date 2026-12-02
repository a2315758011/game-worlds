// 甜美少女：程序化角色资源包（按需加载，不进初始加载链）
const M=(c,e=0x000000,ei=0)=>new THREE.MeshStandardMaterial({color:c,emissive:e,emissiveIntensity:ei,roughness:.6,metalness:.1});
export default {
  id:'sweetgirl', name:'甜美少女', ver:1,
  colors:{a:0xff8fb5,d:0xd46a8e,t:0xffb3ca,s:0xffe184},
  apply(pv){
    const add=[];
    const pink=M(0xff8fb5), deep=M(0xd46a8e), yellow=M(0xffe184,0x8a6a10,.3);
    [-1,1].forEach(s=>{
      const tail=new THREE.Mesh(new THREE.CapsuleGeometry(.07,.85,4,8),pink);
      tail.position.set(.26*s,1.55,-.14); tail.rotation.z=.35*s; add.push(tail);
      const tie=new THREE.Mesh(new THREE.SphereGeometry(.055,8,8),yellow);
      tie.position.set(.2*s,1.86,-.12); add.push(tie);
    });
    const skirt=new THREE.Mesh(new THREE.ConeGeometry(.42,.5,12),deep);
    skirt.position.y=.78; add.push(skirt);
    const bow=new THREE.Mesh(new THREE.SphereGeometry(.07,8,6),yellow);
    bow.scale.set(1.4,.7,.6); bow.position.set(0,2.12,.14); add.push(bow);
    add.forEach(m=>{m.castShadow=true;pv.add(m);});
    return add;
  }
};
