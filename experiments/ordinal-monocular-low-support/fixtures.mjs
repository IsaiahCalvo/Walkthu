/** MIT. Independent analytic pinhole fixtures, no recording/GT/solver-derived input. */
export const MODEL=Object.freeze({width:640,height:480,K:Object.freeze([400,0,320,0,410,240,0,0,1])});
export function truth(step=0){const angle=.04+step*.0003,c=Math.cos(angle),s=Math.sin(angle);return{R:[c,0,s,0,1,0,-s,0,c],t:[.3+step*.015,.05,.02]};}
export function project(world,pose){const q=[0,1,2].map(i=>pose.R[i*3]*world[0]+pose.R[i*3+1]*world[1]+pose.R[i*3+2]*world[2]+pose.t[i]);return[400*q[0]/q[2]+320,410*q[1]/q[2]+240];}
export function pairs(n=12,{planar=false,step=0,wrongConstellation=false}={}){
 const columns=n===12?4:6,rows=n/columns;
 return Array.from({length:n},(_,i)=>{const row=Math.floor(i/columns),column=i%columns,world=[-2.7+column*5.4/(columns-1),-2+row*4/(rows-1),planar?5.4:4.5+((column*5+row*3)%7)*.32];
 return{id:i,world:wrongConstellation?[world[0]+.25,world[1],world[2]]:world,image:project(world,truth(step))};});
}
export function error(a,b){return Math.max(...a.map((v,i)=>Math.abs(v-b[i])));}
