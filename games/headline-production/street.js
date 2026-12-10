"use strict";

const streetWidth=900, streetHeight=506.25;
const actDuration=25;
// Retain the original story clock for gestures and props. Spend most of the
// extra time on entry: original 1.85s -> 7.5s, then action until 19s,
// and a full exit by 25s. All routes share the same timing conversion.
const storyClock=[[0,0],[1.85,7.5],[12.24,19],[17.5,25]];
function convertStreetTime(value,from,to){
  for(let i=1;i<storyClock.length;i++){
    const a=storyClock[i-1],b=storyClock[i];
    if(value<=b[from])return a[to]+(value-a[from])/(b[from]-a[from])*(b[to]-a[to]);
  }
  return storyClock[storyClock.length-1][to];
}
const toSceneTime=t=>convertStreetTime(t,0,1);
const toStoryTime=t=>convertStreetTime(t,1,0);
const fallenSheet=[470,303];
const droppedCase=[432,314];
const newsprint=[[707,235,-.2],[721,248,.22],[748,243,-.31],[809,239,-.18],[832,247,.28],[852,236,-.22]];
// Everyone enters from the left and exits fully past the right edge before the cycle resets.
// The action blocking in the middle remains anchored around the original street event.
const routes=[
  // 0: left-side character enters left, exits right.
  [[0,-95,337],[1,120,337],[6,120,337],[7,327,234],[8,567,224],[9,726,230],[10.4,726,230],[11.4,692,210],[13.5,830,216],[16.7,1015,216],[17.5,1060,216]],
  // 1: briefcase carrier enters from the left, collects it after the collision,
  // then exits to the right before the paper is picked up.
  [[0,-140,321],[1.85,342,321],[3,438,317],[3.18,456,316],[3.6,410,316],[5.38,410,316],[6.3,650,321],[7.35,1070,321],[17.5,1120,321]],
  // 2: right-side collision partner enters right and leaves through the left.
  [[0,1060,283],[1.85,644,283],[3,493,308],[3.18,478,313],[3.6,530,308],[5.75,530,308],[6,487,392],[7,234,409],[8.2,66,414],[10.22,66,414],[11.1,-130,451],[17.5,-170,451]],
  // 3: paper picker enters left and exits right, carrying the paper away.
  [[0,-100,328],[5.95,223,328],[7,440,311],[10.6,440,311],[11.75,453,316],[12.23,453,316],[14,770,328],[16.7,1010,328],[17.5,1070,328]],
  // 4: person beside the newspapers enters right and exits left.
  [[0,1050,232],[1.6,830,232],[2.7,797,216],[3.7,815,218],[5.8,817,230],[8.3,831,229],[10,830,232],[13.5,450,232],[16.7,-130,232],[17.5,-170,232]]
];
const timedRoutes=routes.map(route=>route.map(([t,x,y])=>[toSceneTime(t),x,y]));

const smooth=n=>{const x=clamp(n,0,1);return x*x*(3-2*x);};
const cue=(t,start,end)=>smooth((t-start)/(end-start));
const gesture=(t,a,b,c,d)=>cue(t,a,b)*(1-cue(t,c,d));
// Continuous distance-driven animation; only ease to zero at real stops
// or direction reversals, never at ordinary route waypoints.
function walkRoute(route,t){
  const end=Math.max(1,route.findIndex(point=>point[0]>t));
  const [a,x,y]=route[end-1],[b,nx,ny]=route[end];
  const dt=b-a, dx=nx-x,dy=ny-y,length=Math.hypot(dx,dy);
  let distance=0;
  for(let k=1;k<end;k++)distance+=Math.hypot(route[k][1]-route[k-1][1],route[k][2]-route[k-1][2]);
  const raw=clamp((t-a)/dt,0,1);
  if(!length)return {x,y,moving:0,step:distance/18,heading:0};
  const before=route[end-2],after=route[end+1];
  const stopsAt=(u,v)=>Math.hypot(u,v)<.001||(dx*u+dy*v)<0;
  const easeIn=!before||stopsAt(x-before[1],y-before[2]);
  const easeOut=!after||stopsAt(after[1]-nx,after[2]-ny);
  const inRamp=easeIn?Math.min(.33,.19/dt):0;
  const outRamp=easeOut?Math.min(.33,.19/dt):0;
  const norm=1-(inRamp+outRamp)/2;
  let f,velocity;
  if(inRamp&&raw<inRamp){f=raw*raw/(2*inRamp*norm);velocity=raw/inRamp;}
  else if(outRamp&&raw>1-outRamp){f=1-(1-raw)**2/(2*outRamp*norm);velocity=(1-raw)/outRamp;}
  else{f=(raw-inRamp/2)/norm;velocity=1;}
  return {x:x+dx*f,y:y+dy*f,moving:Math.min(1,length/dt/90)*velocity,
    step:(distance+f*length)/18,heading:Math.sign(dx)};
}

function streetMoment(seconds){
  const elapsed=((seconds%actDuration)+actDuration)%actDuration;
  const t=toStoryTime(elapsed);
  const people=timedRoutes.map((route,id)=>{
    const walk=walkRoute(route,elapsed);
    const defaultFacing=id===2||id===4?-1:1;
    return {...walk,id,facing:walk.heading||defaultFacing};
  });
  const reachCase=gesture(t,4.51,4.97,5.13,5.46);
  const reachPaper=gesture(t,7.49,8,8.1,8.61);
  const bow=gesture(t,5.0,5.25,5.4,5.78);
  const shock=gesture(t,3.16,3.30,3.44,3.78);
  const caseLand=cue(t,3.26,3.77);
  const flight=cue(t,3.46,3.95);
  const smoke=gesture(t,8.96,9.26,10.25,10.49);
  const glance=gesture(t,8.76,8.94,9.05,9.18)-gesture(t,9.19,9.37,9.58,9.76);
  const handoff=0;
  return {t,people,reachCase,reachPaper,bow,shock,caseLand,flight,smoke,glance,handoff};
}

function airborneCase(progress){
  const thrower=streetMoment(toSceneTime(3.30)).people[1];
  const [handX,handY]=caseGrip(thrower,true);
  return mixPoint(
    [thrower.x+thrower.facing*handX*streetActorScale,thrower.y+handY*streetActorScale],
    [droppedCase[0],droppedCase[1]-17],progress
  );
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
    const [x,y]=airborneCase(caseLand);
    propCase(c,x,y,1);
  }
  if(t>=3.46&&t<8.1&&flight===1)propPaper(c,...fallenSheet);
  for(const actor of [...m.people].sort((a,b)=>a.y-b.y)){
    drawActor(c,{...actor,performing:true},m,shot.day===1?-1:shot.lean[actor.id]);
  }
  if(t>=3.46&&flight<1){
    const [x,y]=mixPoint([457,278],fallenSheet,flight);
    propPaper(c,x,y,-.55*(1-flight));
  }
}
