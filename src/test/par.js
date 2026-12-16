// zählt Quint-/Oktavparallelen Bass–Oberstimme und Oberstimmen untereinander
const LS=require(process.argv[2]||'../app/engine.js'),fs=require('fs');const E=LS.makeEngine({});
const s=JSON.parse(fs.readFileSync(process.argv[3]));
for (const [kv,kl] of [['',''],['2',''],['','1'],['2','1'],['','-1'],['2','-1']]) {
  s.kvoices=kv; s.klage=kl; const d=E.debugVoices(s); const md=x=>((x%12)+12)%12;
  const bass=n=>{const t=LS.chordTones(n.replace(/^e$/,'Em').replace(/^([a-h])$/,m=>m.toUpperCase()+'m'),{...s,notation:'en'});return t.bass!=null?t.bass:t.root;};
  let out=0, inn=0, list=[];
  for(let i=1;i<d.length;i++){const [n1,u]=d[i-1],[n2,v]=d[i]; if(n1===n2)continue; const b1=bass(n1),b2=bass(n2); if(b1!==b2){const dB=md(b2-b1)<=6?1:-1; for(let k=0;k<v.length;k++){if(u[k]===v[k]||Math.sign(v[k]-u[k])!==dB)continue; const a=md(u[k]-b1),b=md(v[k]-b2); if((a===7||a===0)&&a===b){ if(k===v.length-1){out++;list.push(n1+'→'+n2)} else inn++;}}}
   for(let k=0;k<v.length;k++)for(let l=k+1;l<v.length;l++){if(u[k]===v[k]||u[l]===v[l]||Math.sign(v[k]-u[k])!==Math.sign(v[l]-u[l]))continue;const a=md(u[l]-u[k]),b=md(v[l]-v[k]);if((a===7||a===0)&&a===b)inn++;}}
  const mv=d.slice(1).reduce((a,[n,v],i)=>a+v.reduce((x,y,k)=>x+Math.abs(y-d[i][1][k]),0),0);
  console.log(`${kv||'3'}-stimmig Lage ${kl||'0'}: Außenstimmen ${out} ${[...new Set(list)].join(' ')}, sonst ${inn}, Bewegung ${mv}`);
}
