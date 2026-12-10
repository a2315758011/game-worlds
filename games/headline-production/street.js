"use strict";

const streetWidth=900, streetHeight=506.25;
const actDuration=16;
const streetActorScale=1.08;
const streetActorHeight=128;
const fallenSheet=[470,303];
const droppedCase=[432,314];
const newsprint=[[707,235,-.2],[721,248,.22],[748,243,-.31]];
// Each tuple is [time, feet x, feet y]. The last six seconds return the cast to their marks.
const routes=[
  [[0,53,337],[1,120,337],[6,120,337],[7,327,234],[8,567,224],[9,726,230],[10.4,726,230],[11.4,692,210],[14.8,152,220],[15.76,53,337],[16,53,337]],
  [[0,342,321],[1.85,342,321],[3,438,317],[3.18,456,316],[3.6,410,316],[5.38,410,316],[6,526,337],[7,686,347],[8.4,824,353],[10.15,824,353],[11.75,502,324],[12.22,502,324],[13.45,342,321],[16,342,321]],
  [[0,644,283],[1.85,644,283],[3,493,308],[3.18,478,313],[3.6,530,308],[5.75,530,308],[6,487,392],[7,234,409],[8.2,66,414],[10.22,66,414],[11.1,141,451],[13,610,412],[14.2,644,283],[16,644,283]],
  [[0,223,328],[5.95,223,328],[7,440,311],[10.6,440,311],[11.75,453,316],[12.23,453,316],[14.3,223,328],[16,223,328]],
  [[0,830,232],[1.6,830,232],[2.7,797,216],[3.7,815,218],[5.8,817,230],[8.3,831,229],[10,830,232],[16,830,232]]
];

const smooth=n=>{const x=clamp(n,0,1);return x*x*(3-2*x);};
const cue=(t,start,end)=>smooth((t-start)/(end-start));
const gesture=(t,a,b,c,d)=>cue(t,a,b)*(1-cue(t,c,d));
function walkRoute(route,t){
  const end=route.findIndex(point=>point[0]>t);
  let distance=0;
  for(let i=1;i<end;i++)distance+=Math.hypot(route[i][1]-route[i-1][1],route[i][2]-route[i-1][2]);
  const [a,x,y]=route[end-1], [b,nx,ny]=route[end];
  const f=(t-a)/(b-a), length=Math.hypot(nx-x,ny-y);
  const moving=length?Math.min(1, length/(b-a)/90)*Math.min(1,(t-a)*12,(b-t)*12):0;
  return {x:x+(nx-x)*f,y:y+(ny-y)*f,moving,step:(distance+f*length)/18,heading:length?Math.sign(nx-x):0};
}

function streetMoment(seconds){
  const t=((seconds%actDuration)+actDuration)%actDuration;
  const people=routes.map((route,id)=>{
    const walk=walkRoute(route,t);
    const defaultFacing=id===2||id===4?-1:1;
    const stopTurn=id===1&&t>=3.23&&t<5.38||id===2&&t>=3.23&&t<5.75;
    const returningOwner=id===1&&t>=10.15&&t<13.45;
    return {...walk,id,facing:returningOwner?-1:stopTurn?defaultFacing:walk.heading||defaultFacing};
  });
  const reachCase=gesture(t,4.51,4.97,5.13,5.46);
  const reachPaper=gesture(t,7.49,8,8.1,8.61);
  const bow=gesture(t,5.0,5.25,5.4,5.78);
  const shock=gesture(t,3.16,3.30,3.44,3.78);
  const caseLand=cue(t,3.26,3.77);
  const flight=cue(t,3.46,3.95);
  const smoke=gesture(t,8.96,9.26,10.25,10.49);
  const glance=gesture(t,8.76,8.94,9.05,9.18)-gesture(t,9.19,9.37,9.58,9.76);
  const handoff=gesture(t,11.75,11.98,12.12,12.24);
  return {t,people,reachCase,reachPaper,bow,shock,caseLand,flight,smoke,glance,handoff};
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

function renderStreet(c,shot){
  const m=streetMoment(shot.seconds);
  const {t,flight,caseLand}=m;
  const unstable=shot.stability<38;
  if(unstable!==wasUnstable){
    const base=backdrop.getContext("2d");
    base.setTransform(backdrop.width/streetWidth,0,0,backdrop.height/streetHeight,0,0);
    plaza(base,shot.stability);
    wasUnstable=unstable;
  }
  c.drawImage(backdrop,0,0,streetWidth,streetHeight);
  for(const [x,y,angle] of newsprint)propPaper(c,x,y,angle);
  if(t>=3.30&&t<5.13){
    const [x,y]=mixPoint([467,274],[droppedCase[0],droppedCase[1]-17],caseLand);
    propCase(c,x,y,1);
  }
  if(t>=3.46&&t<8.1&&flight===1)propPaper(c,...fallenSheet);
  for(const actor of [...m.people].sort((a,b)=>a.y-b.y)){
    drawActor(c,actor,m,shot.day===1?-1:shot.lean[actor.id]);
  }
  if(t>=3.46&&flight<1){
    const [x,y]=mixPoint([457,278],fallenSheet,flight);
    propPaper(c,x,y,-.55*(1-flight));
  }
}
