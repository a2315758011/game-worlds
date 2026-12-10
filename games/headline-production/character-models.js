"use strict";

// Shared character definitions and rendering for the live scene, guide and stills.
const streetActorScale=1.08;
const streetActorHeight=128;

const characterModels = [
  {name:"中立",portrait:"neutral",role:2},
  {name:"方",portrait:"square", color:"#1F3A5F", trim:"#f3dfa7"},
  {name:"菱",portrait:"diamond", color:"#8B1E2D", trim:"#edf0ec"},
  {name:"星",portrait:"star", color:"#2F6BFF", trim:"#fcfaff"},
  {name:"角",portrait:"angle", color:"#4B3FA0", trim:"#eee3de"},
  {name:"圆",portrait:"circle", color:"#D92B2B", trim:"#eed087"}
];
const factions=characterModels.slice(1);
const neutralModel=characterModels[0];
function loadPortrait(name){
  const image=new Image();
  image.src=`portraits/${name}.webp?v=4`;
  return image;
}
const characterPortraits=characterModels.map(({portrait})=>loadPortrait(portrait));
const profilePortraits=characterModels.map(({portrait})=>loadPortrait(portrait+"-side"));

// Each outfit has a front and a profile built from the same face.
const neutralWardrobe=["jacket","tailored",null,"overcoat","shirt"];
const neutralOutfits=neutralWardrobe.map(outfit=>outfit?loadPortrait("neutral-"+outfit):characterPortraits[0]);
const profileOutfits=neutralWardrobe.map(outfit=>outfit?loadPortrait("neutral-"+outfit+"-side"):profilePortraits[0]);
const portraitAssets=[...new Set([...characterPortraits,...profilePortraits,...neutralOutfits,...profileOutfits])];

function poly(c, color, points, line, width = 1.5) {
  c.beginPath();
  points.forEach(([x,y], i) => i ? c.lineTo(x,y) : c.moveTo(x,y));
  c.closePath();
  if(color){ c.fillStyle=color; c.fill(); }
  if(line){ c.strokeStyle=line; c.lineWidth=width; c.stroke(); }
}
function ellipse(c,x,y,rx,ry,color,line,width=1) {
  c.beginPath(); c.ellipse(x,y,rx,ry,0,0,Math.PI*2);
  if(color){ c.fillStyle=color;c.fill(); }
  if(line){ c.strokeStyle=line;c.lineWidth=width;c.stroke(); }
}
function stroke(c,color,width,...points) {
  c.beginPath(); c.moveTo(...points[0]); points.slice(1).forEach(p=>c.lineTo(...p));
  c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function box(c,color,x,y,w,h){c.fillStyle=color;c.fillRect(x,y,w,h);}
function badge(c,i,x,y,scale) {
  const {color,trim}=factions[i];
  c.save();c.translate(x,y);c.scale(scale,scale);
  const edge="#282a2a";
  if(i===0){
    poly(c,color,[[-13,-13],[13,-13],[13,13],[-13,13]],edge,2);
    stroke(c,trim,1.7,[-9,-2],[-6,5],[0,0],[6,5],[9,-2],[8,8],[-8,8],[-9,-2]);
    stroke(c,"#e4e9e9",1,[-11,-8],[10,-8]);
  }else if(i===1){
    poly(c,color,[[0,-16],[13,-3],[8,7],[0,16],[-8,7],[-13,-3]],edge,2);
    stroke(c,trim,1.6,[-8,0],[3,-10]);stroke(c,trim,1.6,[-4,6],[8,-5]);
    box(c,trim,1,5,2,2);
  }else if(i===2){
    const pts=Array.from({length:10},(_,n)=>{
      const a=n*Math.PI/5-Math.PI/2, r=n%2?7:16;
      return [Math.cos(a)*r,Math.sin(a)*r];
    });
    poly(c,color,pts,edge,2);stroke(c,trim,1.7,[-4,0],[4,0]);stroke(c,trim,1.7,[0,-4],[0,4]);
  }else if(i===3){
    poly(c,color,[[0,-15],[15,12],[-15,12]],edge,2);
    stroke(c,trim,2,[-6,5],[4,-5]);stroke(c,"#d75859",2,[-2,9],[8,0]);stroke(c,trim,1,[8,9],[11,9]);
  }else{
    ellipse(c,0,0,14,14,color,edge,2);
    stroke(c,trim,2,[-9,-5],[8,-5],[8,7],[-5,7],[-5,-1],[4,-1],[4,3],[-1,3]);
  }
  c.restore();
}
const ink="#272a2c", skin="#c9ac94", skinShade="#ab8d77";
const civilianStyles=[
  {coat:"#66696a",shade:"#474b4d",hair:"#383638",hem:-53},
  {coat:"#4d5256",shade:"#383d40",hair:"#353638",hem:-48},
  {coat:"#797c7c",shade:"#575c5e",hair:"#424142",hem:-47},
  {coat:"#898783",shade:"#62615e",hair:"#373637",hem:-28},
  {coat:"#666b69",shade:"#484f4c",hair:"#494442",hem:-47}
];
const mixPoint=(a,b,f)=>[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
function pixelWidth(c,pixels){
  const {a,b}=c.getTransform();
  return pixels/Math.max(1,Math.hypot(a,b));
}
const clothing=(c,color,points)=>poly(c,color,points,ink,pixelWidth(c,1.8));

function propPaper(c,x,y,angle=0,held=false){
  c.save();c.translate(x,y);c.rotate(angle);
  clothing(c,"#f3efe7",held?[[-4,-10],[7,-11],[8,7],[-4,8]]:[[-13,0],[2,-7],[13,-2],[-2,6]]);
  if(held)stroke(c,"#92928a",.9,[-1,-5],[4,-5]);
  else stroke(c,"#92928a",.9,[-6,-1],[3,-4],[8,-2]);
  c.restore();
}

function propCase(c,x,y,open=0,tote=false){
  c.save();c.translate(x,y);
  stroke(c,ink,1.4,[-6,4],[-5,0],[5,0],[6,4]);
  clothing(c,tote?"#77736b":"#35383b",[[-10,3],[10,3],[12,17],[-11,17]]);
  if(!tote){
    clothing(c,"#535758",[[-10,3],[10,3],[9,9-open*14],[-10,9-open*14]]);
    box(c,"#b1a895",-1,7-open*14,3,2);
  }
  c.restore();
}

function limb(c,a,b,d,color,width){
  stroke(c,ink,width+pixelWidth(c,3.6),a,b,d);
  stroke(c,color,width,a,b,d);
}
function sideParticles(c,type,t){
  const {trim}=factions[type];
  for(const side of [-1,1]){
    for(let n=0;n<3;n++){
      const x=side*(28+n*4),y=-18-((n*12+t*27)%42);
      if(type===0)stroke(c,"#eeeef0",.9,[x-4,y],[x+5,y]);
      if(type===1)poly(c,trim,[[x,y-2],[x+3,y],[x,y+3],[x-1,y]]);
      if(type===2){
        stroke(c,trim,1.1,[x-3,y],[x+3,y]);stroke(c,trim,1.1,[x,y-3],[x,y+3]);
      }
      if(type===3){
        c.beginPath();c.arc(side*23,-32,6+n*4+t*4,side<0?2.7:-.44,side<0?3.59:.44);
        c.strokeStyle=trim;c.lineWidth=.9;c.stroke();
      }
      if(type===4)stroke(c,trim,1,[x-3,y],[x+3,y],[x+3,y+4],[x,y+4],[x,y+2]);
    }
  }
}
// Keep the foot anchor fixed while the upper body follows the street pose.
function drawCharacterPortrait(c,image,stride,tilt,bend){
  const h=115,w=h*image.naturalWidth/image.naturalHeight;
  const seam=Math.round(image.naturalHeight*.64), bottom=h*(1-seam/image.naturalHeight);
  const lowered=12*bend;
  c.save();
  c.transform(1,0,.14*stride,1,0,0);
  c.drawImage(image,0,seam,image.naturalWidth,image.naturalHeight-seam,-w/2,-bottom+lowered,w,bottom-lowered+.2);
  c.restore();
  c.save();
  c.translate(-bottom*.14*stride,-bottom+lowered);
  c.rotate(tilt*.8);
  c.drawImage(image,0,0,image.naturalWidth,seam,-w/2,-h+bottom,w,h-bottom+.4);
  c.restore();
  return ([u,v])=>{
    const angle=tilt*.8, localY=v+bottom;
    return [u*Math.cos(angle)-localY*Math.sin(angle)-bottom*.14*stride,
      u*Math.sin(angle)+localY*Math.cos(angle)-bottom+lowered];
  };
}

function caseGrip(actor,profile){
  const swing=Math.sin(actor.step)*actor.moving;
  return [profile?8+swing*2:16+swing*2,-42+Math.abs(swing)];
}

function drawActor(c,actor,moment,type=-1,scale=streetActorScale){
  const {id,x,y,facing,moving,step}=actor;
  const {t,reachCase,reachPaper,bow,shock,caseLand,flight,smoke,glance,handoff}=moment;
  const style=civilianStyles[id];
  const team=factions[type];
  const coat=team?.color??style.coat, trim=team?.trim??"#c1bfba";
  const stride=Math.sin(step)*moving, lift=Math.cos(step)*moving;
  const bend=id===1?reachCase:id===2?bow:id===3?reachPaper:0;
  const pivotY=-42+16*bend+Math.abs(stride)*1.6;
  const tilt=bend*(id===2?1.02:1.2)+(id===2?.19*flair(moving):.06*moving)-(id===1?.42*shock:.22*shock*(id===2));
  const offset=type===1?-1:0;
  const body=(u,v)=>[u*Math.cos(tilt)-v*Math.sin(tilt)+offset,u*Math.sin(tilt)+v*Math.cos(tilt)+pivotY];
  const bodyPoly=(color,points)=>clothing(c,color,points.map(([u,v])=>body(u,v)));
  const target=([px,py])=>[(px-x)/scale*facing,(py-y)/scale];
  c.save();c.translate(x,y);
  c.scale(scale,scale);
  ellipse(c,1,0,20,4,"#30323439");
  if(team){
    ellipse(c,0,0,22,6,null,coat,2.6);
    ellipse(c,0,0,22,6,null,trim,.55);
    sideParticles(c,type,(t%1.7)/1.7);
  }
  c.scale(facing,1);
  const profile=actor.moving>.045||reachCase>0&&id===1||reachPaper>0&&id===3;
  const outfit=profile?profileOutfits[id]:neutralOutfits[id];
  const factionPortrait=(profile?profilePortraits:characterPortraits)[type+1];
  const portrait=type>=0?factionPortrait:outfit.naturalWidth?outfit:characterPortraits[0];
  if(portrait?.naturalWidth){
    const portraitPoint=drawCharacterPortrait(c,portrait,stride,tilt,bend);
    const separateArm=!team&&id!==neutralModel.role;
    if(separateArm||actor.performing&&id!==neutralModel.role){
      const shoulder=portraitPoint([profile?3.5:12,-73]);
      const grip=caseGrip(actor,profile);
      let hand=portraitPoint([grip[0]+(id===1||id===4?0:stride*4),grip[1]]);
      let briefcase=false,tote=false,sheet=false;
      if(actor.performing){
        if(id===1){
          hand=mixPoint(hand,target([droppedCase[0],droppedCase[1]-17]),reachCase);
          briefcase=t<3.30||t>=5.13;
        }
        if(id===3){
          sheet=t>=8.1&&t<12.03;
          if(sheet)hand=portraitPoint([16,-50]);
          hand=mixPoint(mixPoint(hand,target(fallenSheet),reachPaper),target([478,282]),handoff);
        }
        if(id===0&&smoke)hand=mixPoint(hand,portraitPoint([12,-80]),smoke);
        if(id===4)tote=true;
      }
      const visibleArm=separateArm||briefcase||tote||sheet||id===3&&reachPaper||id===0&&smoke;
      if(visibleArm){
        const elbow=mixPoint(shoulder,[hand[0]+(profile?-5:6),hand[1]],.54);
        const sleeveWidth=6;
        if(id===4&&!team){
          limb(c,shoulder,elbow,hand,skin,4);
          limb(c,shoulder,mixPoint(shoulder,elbow,.5),elbow,coat,sleeveWidth);
        }else limb(c,shoulder,elbow,hand,coat,sleeveWidth);
        if(briefcase||tote)propCase(c,...hand,briefcase?handoff:0,tote);
        if(sheet)propPaper(c,...hand,-.15,true);
        ellipse(c,...hand,2.45,2.65,skin,ink,.65);
        if(actor.performing&&id===0&&smoke){
          stroke(c,"#ede5d6",1.1,hand,[hand[0]+6,hand[1]-1]);
          if(smoke>.55)ellipse(c,hand[0]+8,hand[1]-7-(t%.4)*21,2.2,1.2,"#d8d3c588");
        }
      }
    }
    c.restore();
    if(team)badge(c,type,x,y-137*scale,.72*scale);
    return;
  }

  for(const side of [-1,1]){
    const foot=[side*(8+stride*10),-2-Math.max(0,side*lift)*5];
    const knee=[side*7+stride*2+8*bend,(pivotY+foot[1])*.49];
    limb(c,body(side*7,0),knee,foot,side<0?"#494b4c":"#35383b",8);
    if(team){
      const ribbon=foot[1]-5;
      stroke(c,team.color,3.1,[foot[0]-4,ribbon],[foot[0]+4,ribbon]);
      stroke(c,team.trim,.9,[foot[0]-4,ribbon],[foot[0]+4,ribbon]);
    }
    clothing(c,id===2?"#ddd9cf":"#353739",[[foot[0]-5,foot[1]-3],[foot[0]+5,foot[1]-3],[foot[0]+9,foot[1]+1],[foot[0]+8,foot[1]+3],[foot[0]-5,foot[1]+3]]);
  }

  bodyPoly("#383b3d",[[-11,-14],[10,-14],[11,3],[-10,3]]);
  const hem=style.hem+42, shoulder=type===1?-27:-25;
  if(id===2){
    bodyPoly("#424346",[[-15,-28],[-7,-24],[-8,-5],[-20,-4],[-23,-11],[-21,-24]]);
    stroke(c,"#9a9690",1.3,body(-12,-25),body(-17,-20),body(-18,-11));
  }
  const backHand=type===2?[-26,-51]:[-16-stride*5,-38];
  limb(c,body(-12,shoulder+3),mixPoint(body(-12,shoulder+3),backHand,.55),backHand,team?coat:style.shade,7);
  ellipse(c,...backHand,2.6,2.7,skin,ink,.7);
  if(id===4)propCase(c,...backHand,0,true);
  bodyPoly(coat,[[-13,shoulder],[-6,-31],[7,-31],[14,shoulder+1],[12,hem],[2,hem+1],[-12,hem]]);
  if(!team)bodyPoly(style.shade,[[-13,shoulder],[-8,-22],[-6,hem],[-12,hem]]);
  if(id===1||type===0){
    bodyPoly(team?trim:"#e1ddd2",[[-6,-30],[7,-30],[5,-22],[1,-15],[-4,-22]]);
    bodyPoly(ink,[[0,-26],[3,-26],[4,-18],[2,-15],[0,-18]]);
  }else if(id===2){
    bodyPoly(trim,[[4,-24],[5,-24],[7,-13],[6,-13]]);
    bodyPoly(trim,[[-3,-24],[-2,-24],[-1,-15],[-2,-15]]);
  }else{
    stroke(c,trim,.8,body(1,-25),body(3,hem));
  }
  if(id===2&&!team){
    stroke(c,"#414346",2.8,body(9,-27),body(8,-16),body(7,-11));
    bodyPoly("#65696a",[[-6,-11],[6,-11],[8,-7],[-7,-7]]);
  }
  if(team)drawFactionGear(c,type,body,bodyPoly,coat,trim);

  const faceX=id===3?glance*3.5:0;
  const head=(u,v)=>body(u*1.14+faceX,v);
  const headShape=(color,points)=>clothing(c,color,points.map(([u,v])=>head(u,v)));
  if(id===2)headShape(coat,[[-20,-34],[-22,-53],[-16,-64],[2,-68],[15,-62],[20,-49],[16,-32],[7,-25],[-13,-27]]);
  headShape(skin,[[-13,-53],[-7,-61],[7,-60],[15,-54],[16,-42],[11,-34],[2,-30],[-8,-33],[-13,-42]]);
  headShape(skinShade,[[-13,-53],[-9,-46],[-9,-40],[-4,-34],[2,-30],[-8,-33],[-13,-42]]);
  const hair=id===0
    ?[[-17,-54],[-14,-63],[-5,-69],[7,-68],[16,-62],[18,-51],[10,-55],[3,-57],[-4,-48],[-8,-45],[-8,-35],[-16,-37],[-20,-43]]
    :[[-17,-53],[-21,-56],[-16,-60],[-19,-63],[-11,-64],[-5,-69],[-7,-73],[4,-70],[10,-65],[16,-65],[14,-62],[20,-56],[17,-50],[9,-56],[6,-51],[3,-55],[-5,-46],[-6,-52],[-12,-46],[-11,-42],[-16,-45]];
  headShape(style.hair,hair);
  poly(c,id===4?"#64564f":"#71615a",[[-13,-60],[-5,-65],[3,-65],[-1,-61],[-7,-57]].map(([u,v])=>head(u,v)));
  if(id===2){
    headShape(coat,[[-19,-44],[-14,-39],[-10,-31],[0,-29],[13,-37],[16,-31],[4,-24],[-7,-24],[-17,-30]]);
    stroke(c,trim,.8,head(-13,-33),head(-1,-29),head(8,-32));
  }
  if(id===4||type===0||type===1||type===4){
    const crown=type===0
      ?[[-16,-59],[-15,-67],[-8,-72],[9,-72],[16,-66],[16,-59]]
      :[[-17,-53],[-16,-64],[-9,-70],[5,-71],[13,-66],[17,-57],[16,-52]];
    headShape(team?coat:"#74736e",crown);
    stroke(c,team?trim:ink,1.3,head(-18,type===0?-59:-53),head(19,type===0?-59:-53));
    if(type===0)badge(c,0,...head(3,-66),.24);
    if(type===1){
      headShape(trim,[[-17,-53],[-13,-58],[-10,-54],[-11,-44],[-17,-44]]);
      badge(c,1,...head(5,-63),.28);
    }
    if(type===4)badge(c,4,...head(7,-63),.3);
  }
  if(type===2)badge(c,2,...head(-10,-64),.42);
  if(type===3){
    stroke(c,ink,1,head(-18,-42),head(-26,-79));
    headShape(coat,[[-26,-79],[-8,-75],[-22,-69]]);
    stroke(c,trim,.72,head(-22,-76),head(-18,-74),head(-22,-73),head(-22,-76));
  }
  const worried=id===1&&t>=4.27&&t<=5.53;
  const look=id===3?glance*4:0;
  for(const eye of [1+look,10+look]){
    stroke(c,ink,2,head(eye,-46),head(eye+(worried?1.6:0),-42));
  }
  stroke(c,ink,.95,head(5+look,-37),head(7+look,-36.3),head(9+look,-37));
  if(type===0){
    for(const eye of [1,10]){
      const [a,b,d,e]=[[eye-3,-48],[eye+3,-48],[eye+3,-41],[eye-3,-41]].map(([u,v])=>head(u,v));
      stroke(c,ink,.75,a,b,d,e,a);
    }
    stroke(c,ink,.85,head(4,-46),head(7,-46));
  }

  let hand=type===2?[29,-56]:type===3?[29,-49]:[17+stride*6,-37];
  const holdingCase=id===1&&(t<3.30||t>=5.13);
  const holdingSheet=id===3&&t>=8.1&&t<12.03;
  if(id===1){
    if(holdingCase)hand=mixPoint([21+stride*5,-37],target([droppedCase[0],droppedCase[1]-17]),reachCase);
    else hand=mixPoint(hand,target([droppedCase[0],droppedCase[1]-17]),reachCase);
    if(holdingCase)propCase(c,...hand,handoff);
  }
  if(id===3&&(bend||holdingSheet||handoff)){
    hand=mixPoint([20,-46],target(fallenSheet),bend);
    hand=mixPoint(hand,target([478,282]),handoff);
    if(holdingSheet)propPaper(c,...hand,-.15,true);
  }
  if(id===0&&smoke)hand=mixPoint(hand,head(12,-37),smoke);
  const armStart=body(12,shoulder+2);
  limb(c,armStart,mixPoint(armStart,[hand[0]+6,hand[1]+4],.55),hand,coat,7.2);
  ellipse(c,...hand,2.8,2.8,skin,ink,.65);
  if(id===0&&smoke){
    stroke(c,"#eee9de",1.2,hand,[hand[0]+7,hand[1]-1]);
    box(c,"#a26049",hand[0]+6,hand[1]-1,1,1);
    for(let n=0;n<3;n++){
      const age=((t-9+n*.16)% .47+ .47)% .47;
      ellipse(c,hand[0]+7+age*17,hand[1]-3-age*23,1+age*3,1+age*2,"#d8d3c588");
    }
  }
  c.restore();
  if(team)badge(c,type,x,y-137*scale,.72*scale);
}
function flair(value){return Math.min(1,value*1.6);}
function drawFactionGear(c,i,body,shape,color,trim){
  if(i===0){
    shape(color,[[-13,-28],[-7,-33],[-6,-22],[-12,-19]]);
    shape(color,[[7,-33],[13,-28],[12,-19],[6,-22]]);
    stroke(c,trim,1,body(-12,-27),body(-11,-15),body(-12,-3));
    stroke(c,trim,1,body(11,-27),body(11,-15),body(12,-3));
    shape("#a0a29e",[[-18,-24],[-8,-26],[-7,-12],[-17,-11]]);
    stroke(c,trim,.8,body(7,-25),body(9,-17),body(7,-14));
    ellipse(c,...body(7,-14),1.9,1.9,trim,ink,.5);
  }else if(i===1){
    shape(color,[[-14,-29],[13,-29],[13,-23],[-4,-21],[-10,-12],[-14,-14]]);
    stroke(c,trim,1.6,body(-12,-23),body(11,-27));
    stroke(c,trim,1.5,body(-13,-16),body(-6,-22));
    badge(c,1,...body(7,-19),.22);
  }else if(i===2){
    stroke(c,trim,1,body(-9,-27),body(2,-12),body(10,-26));
    shape("#303236",[[-3,-15],[8,-15],[8,-8],[-3,-8]]);
    ellipse(c,...body(3,-11),2,2,trim,ink,.6);
    badge(c,2,...body(-7,-21),.19);
    ellipse(c,...body(10,-21),.9,.9,trim);
  }else if(i===3){
    shape(color,[[-12,-28],[13,-28],[12,-21],[3,-16],[-9,-22]]);
    stroke(c,trim,1.5,body(-11,-25),body(3,-18),body(12,-24));
    stroke(c,"#b3444b",1.4,body(-3,-26),body(6,-21));
    shape(color,[[20,-17],[29,-24],[33,-23],[31,-19],[22,-14]]);
    shape(trim,[[29,-24],[34,-29],[36,-25],[33,-23]]);
    badge(c,3,...body(-6,-17),.21);
  }else{
    stroke(c,"#3d3b39",3.5,body(-9,-27),body(-7,-10));
    stroke(c,"#3d3b39",3.5,body(9,-27),body(7,-10));
    stroke(c,ink,3.5,body(-10,-8),body(11,-8));
    shape("#766453",[[8,-9],[13,-9],[13,-1],[8,-1]]);
    badge(c,4,...body(1,-8),.22);
  }
}



// Procedural articulated cel rig: clothing, pants and joints are drawn every frame.
// Portraits are reserved for the guide and identity references, not pasted onto moving bodies.
function drawRiggedActor(c,actor,moment,type=-1,scale=streetActorScale){
  const {id,x,y,facing,moving,step}=actor;
  const {t,reachCase,reachPaper,bow,shock,smoke,glance,handoff}=moment;
  const style=civilianStyles[id],team=factions[type];
  const coat=team?.color??style.coat,shade=team?.color??style.shade;
  const trim=team?.trim??"#c8c1b6";
  const swing=Math.sin(step)*moving, lift=Math.cos(step)*moving;
  const crouch=id===1?reachCase:id===2?bow:id===3?reachPaper:0;
  const lean=crouch*(id===2?.62:.76)+(id===1?.19:0)*shock;
  const pivotY=-52+16*crouch;
  const joint=(side)=>{
    const thigh=side*9, ankle=side*(10+12*swing)-2*crouch;
    const footY=-Math.max(0,side*lift)*7;
    const kneeX=side*9+side*6*swing+13*crouch;
    const kneeY=-27+6*crouch+side*lift*2;
    return {hip:[thigh,pivotY+10],knee:[kneeX,kneeY],ankle:[ankle,footY-3],toe:[ankle+8,footY+2]};
  };
  c.save();c.translate(x,y);c.scale(scale,scale);
  ellipse(c,0,1,22,4,"#272a2a33");
  if(team){ellipse(c,0,0,22,6,null,coat,2.5);sideParticles(c,type,(t%1.7)/1.7);}
  c.scale(facing,1);
  // Two real knees and articulated pant legs, with fabric re-drawn on every animation frame.
  for(const side of [-1,1]){
    const j=joint(side);
    limb(c,j.hip,j.knee,j.ankle,side<0?"#37383a":"#454547",8.6);
    stroke(c,"#65666a",.85,j.hip,j.knee);
    ellipse(c,...j.knee,4.4,4.3,side<0?"#414245":"#515257");
    clothing(c,"#323538",[[j.ankle[0]-5,j.ankle[1]-1],[j.ankle[0]+5,j.ankle[1]-2],[j.toe[0]+3,j.toe[1]],[j.toe[0]+1,j.toe[1]+2],[j.ankle[0]-6,j.toe[1]+2]]);
  }
  const torso=(u,v)=>[u*Math.cos(lean)-v*Math.sin(lean),u*Math.sin(lean)+v*Math.cos(lean)+pivotY];
  const fabric=(color,points)=>clothing(c,color,points.map(([u,v])=>torso(u,v)));
  fabric("#343638",[[-11,-2],[10,-2],[11,15],[-10,15]]);
  const longCoat=id===0||id===3;
  const hem=longCoat?29:17;
  // Jacket fronts, sleeves and hem form geometry; no garment is a static image overlay.
  fabric(coat,[[-15,-22],[-7,-27],[8,-27],[16,-22],[14,hem],[2,hem+2],[-14,hem]]);
  fabric(shade,[[-14,-21],[-6,-19],[-4,hem],[-14,hem]]);
  fabric(trim,[[-5,-25],[5,-25],[3,-15],[0,-10],[-3,-16]]);
  stroke(c,trim,1,torso(1,-15),torso(2,hem));
  const headCenter=torso(0,-43);
  ellipse(c,headCenter[0],headCenter[1],14,17,skin,ink,1.3);
  poly(c,style.hair,[[-15,-47],[-13,-55],[-4,-60],[9,-57],[15,-50],[12,-42],[6,-47],[-4,-45],[-10,-41]].map(([a,b])=>torso(a,b)));
  const eye=torso(7+glance*2,-43);
  ellipse(c,eye[0],eye[1],1.55,2.1,ink);
  if(type>=0){badge(c,type,...torso(1,-61),.31);}
  const shoulderBack=torso(-13,-21),shoulderFront=torso(13,-21);
  let leftHand=[-18-7*swing,-2+Math.abs(swing)*2],rightHand=[18+7*swing,-2+Math.abs(swing)*2];
  if(id===1)rightHand=mixPoint(rightHand,[(droppedCase[0]-x)/scale*facing,(droppedCase[1]-17-y)/scale],reachCase);
  if(id===3)rightHand=mixPoint(rightHand,[(fallenSheet[0]-x)/scale*facing,(fallenSheet[1]-y)/scale],reachPaper);
  if(id===3)rightHand=mixPoint(rightHand,[(478-x)/scale*facing,(282-y)/scale],handoff);
  if(id===0&&smoke)rightHand=mixPoint(rightHand,torso(15,-41),smoke);
  for(const [start,hand] of [[shoulderBack,leftHand],[shoulderFront,rightHand]]){
    const elbow=mixPoint(start,[hand[0]+(hand===leftHand?-8:8),hand[1]+5],.54);
    limb(c,start,elbow,hand,coat,6.5);
    ellipse(c,...hand,2.8,2.9,skin,ink,.6);
  }
  if(id===1&&(t<3.30||t>=5.13))propCase(c,...rightHand,handoff);
  if(id===4)propCase(c,...leftHand,0,true);
  if(id===3&&t>=8.1&&t<12.03)propPaper(c,...rightHand,-.14,true);
  if(id===0&&smoke){stroke(c,"#eee6d8",1.1,rightHand,[rightHand[0]+7,rightHand[1]-1]);}
  c.restore();
  if(team)badge(c,type,x,y-137*scale,.72*scale);
}
