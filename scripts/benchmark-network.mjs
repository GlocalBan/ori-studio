import {initialState} from '../src/engine.js';
import {buildNetwork} from '../src/network.js';
import {performance} from 'node:perf_hooks';

// Time the CPU solver separately from triangulation, worker messages and WebGL.
function benchmark(n,crossings){
  const state=initialState();
  const lines=Array.from({length:n},(_,i)=>{
    const x=200*(i+1)/(n-crossings+1),y=200*(i-n+crossings+1)/(crossings+1);
    const vertical=i<n-crossings;
    return {id:String(i),a:vertical?[x,0]:[0,y],b:vertical?[x,200]:[200,y],
      angle:0,radius:25,stiffness:.85};
  });
  const start=performance.now();
  const net=buildNetwork(state,{type:'crease',lines});
  const setup=performance.now()-start;
  const samples=[];
  for(let i=0;i<40;i++){
    const changes=lines.map(({id},k)=>({id,angle:(k%2?1:-1)*(i+1)}));
    const t=performance.now();
    buildNetwork({...state,net},{type:'foldGroup',changes},true);
    if(i>=5)samples.push(performance.now()-t);
  }
  samples.sort((a,b)=>a-b);
  const ms=x=>Number(x.toFixed(2));
  return {creases:n,crossings:crossings*(n-crossings),triangles:net.tris.length,
    setupMs:ms(setup),previewMedianMs:ms(samples[17]),previewP95Ms:ms(samples[33])};
}
console.table([10,50,100,200].flatMap(n=>[benchmark(n,0),benchmark(n,2)]));
