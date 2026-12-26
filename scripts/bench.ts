import {preview,templates} from '../sdk.ts'
for(const {name,plan} of templates){
let rows=0
const start=performance.now()
for(let i=0;i<10000;i++)rows+=preview(plan).rows.length
console.log(name,rows,'rows / 10000 previews in',(performance.now()-start).toFixed(2),'ms')
}
