const LS=require('../app/engine.js'),fs=require('fs');
const E=LS.makeEngine({}); const s=JSON.parse(fs.readFileSync(process.argv[2]));
fs.writeFileSync(process.argv[3], E.musicXML(s));
