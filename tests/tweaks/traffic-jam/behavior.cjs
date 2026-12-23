/* Real engines and view entrypoints; deterministic rules and commander input. */
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const root=path.resolve(__dirname,'../../..');
function engine(id){const w={};vm.runInNewContext(fs.readFileSync(path.join(root,'usb/tweaks',id,'assets/engine.js'),'utf8'),{window:w});return w[{snake:'SnakeEngine',minesweeper:'MinesweeperEngine',solitaire:'SolitaireEngine'}[id]];}
const Snake=engine('snake').Game,Mines=engine('minesweeper').Game,Cards=engine('solitaire').Game;
let s=new Snake(()=>0), m=new Mines(()=>0.4), checks=0;
assert.equal(s.body.length,3);assert.equal(s.interval(),260);assert(!s.turn('left'));assert(s.turn('up'));assert(s.turn('left'));assert(!s.turn('down'));s.step();assert.equal(s.direction,'up');s.step();assert.equal(s.direction,'left');checks++;
s.start();s.apple={x:8,y:9};s.step();assert.equal(s.score,1);assert.equal(s.body.length,4);assert(s.interval()<260);assert(!s.body.some(p=>p.x===s.apple.x&&p.y===s.apple.y));checks++;
for(const [direction,x,y,expectedX,expectedY] of [['right',23,9,0,9],['left',0,9,23,9],['up',5,0,5,17],['down',5,17,5,0]]){s.start();s.body=[{x,y}];s.direction=direction;s.apple={x:10,y:10};s.step();assert.equal(s.state,'playing');assert.equal(s.body[0].x,expectedX);assert.equal(s.body[0].y,expectedY);}s.start();s.tick(100000);assert.equal(s.body[0].x,8,'late frame advances at most one cell');s.score=10000;assert.equal(s.interval(),90);checks++;
s.start();s.body=[{x:2,y:2},{x:2,y:3},{x:1,y:3},{x:1,y:2}];s.direction='left';s.apple={x:10,y:10};s.step();assert.equal(s.state,'playing','departing tail is legal');s.body=[{x:2,y:2},{x:1,y:2},{x:1,y:3},{x:2,y:3}];s.direction='left';s.step();assert.equal(s.state,'lost');checks++;
m.flag(true);for(let n=0;n<20;n++)m.flag(true);assert.equal(m.flags,1);assert(m.cells[0].flag);m.reveal();assert(!m.planted,'a flagged field cannot start the game');for(let n=0;n<20;n++)m.flag(false);assert.equal(m.flags,0);assert(!m.cells[0].flag);checks++;
m.reveal();assert(m.planted);assert.equal(m.cells.filter(c=>c.mine).length,30);assert(!m.cells[0].mine);assert.equal(m.cells[0].count,0);assert(m.neighbors(0).every(n=>!m.cells[n].mine));assert(m.opened>1);assert(!m.flag(true),'opened fields cannot be flagged');checks++;
for(let first of [0,15,176,191,88]){m=new Mines(()=>0.23);m.cursor=first;m.reveal();assert(!m.cells[first].mine);assert.equal(m.cells[first].count,0);assert.equal(m.cells.filter(c=>c.mine).length,30);for(let n=0;n<m.cells.length;n++){const expected=m.neighbors(n).filter(i=>m.cells[i].mine).length;assert.equal(m.cells[n].count,expected);}}checks++;
m=new Mines(()=>0.4);m.tick(1000);assert.equal(m.elapsed,0);m.reveal();m.tick(500);assert.equal(m.elapsed,500);m.cursor=m.cells.findIndex(c=>c.mine);m.reveal();assert.equal(m.state,'lost');m.tick(500);assert.equal(m.elapsed,500);checks++;
m=new Mines(()=>0.4);m.reveal();for(let n=0;n<m.cells.length;n++){if(!m.cells[n].mine){m.cursor=n;m.reveal();}}assert.equal(m.state,'won');assert.equal(m.opened,162);m.start();m.move('left');m.move('up');assert.equal(m.cursor,0);checks++;
const C=(rank,suit,up=true)=>({rank,suit,up}),label=c=>c.rank+':'+c.suit;
function table(piles){const g=new Cards(()=>0);g.piles=g.piles.map((_,n)=>piles[n]||[]);return g;}
let c=new Cards(()=>0.37);
assert.equal(c.piles.length,13);assert.equal(c.piles[0].length,24);assert(c.piles[0].every(x=>!x.up));assert.equal(new Set([].concat(...c.piles).map(label)).size,52);
for(let n=0;n<7;n++){const pile=c.piles[6+n];assert.equal(pile.length,n+1);assert(pile.every((x,k)=>x.up===(k===n)));}
assert.notDeepEqual(new Cards(()=>0.9).piles,c.piles);checks++;
c.tick(1000);assert.equal(c.elapsed,0);const order=[];for(let n=0;n<24;n++){assert(c.draw());assert(c.piles[1][n].up);order.push(label(c.piles[1][n]));}
assert.equal(c.piles[0].length,0);assert(c.draw());assert.equal(c.piles[1].length,0);assert(c.piles[0].every(x=>!x.up));assert.equal(c.moves,25);
for(let n=0;n<24;n++){c.draw();assert.equal(label(c.piles[1][n]),order[n],'redeal keeps the stock order');}
c.tick(400);assert.equal(c.elapsed,400);c=table({});assert(!c.draw(),'nothing to draw or redeal');checks++;
c=new Cards(()=>0);for(let n=0;n<9;n++)c.move('right');assert.equal(c.cursor,5);c.move('up');assert.equal(c.cursor,5);c.move('down');assert.equal(c.cursor,12);c.move('right');assert.equal(c.cursor,12);
for(let n=0;n<9;n++)c.move('left');assert.equal(c.cursor,6);c.move('down');assert.equal(c.cursor,6);c.move('up');assert.equal(c.cursor,0);
for(const [column,pile] of [[1,1],[2,1],[3,2],[6,5]]){c.cursor=6+column;c.move('up');assert.equal(c.cursor,pile);}
for(const [pile,column] of [[1,1],[2,3],[5,6]]){c.cursor=pile;c.move('down');assert.equal(c.cursor,6+column);}checks++;
c=table({6:[C(13,0,false),C(7,1),C(6,0)],7:[C(8,3)],8:[C(7,2)],9:[C(7,3)],11:[C(2,1,false),C(9,2)]});
assert(!c.transfer(6,9),'same colour is refused');assert(!c.transfer(6,10),'only a king starts an empty column');assert(!c.transfer(6,0)&&!c.transfer(6,1)&&!c.transfer(6,13));assert.equal(c.moves,0);
assert(c.transfer(6,8));assert.deepEqual(c.piles[8].map(label),['7:2','6:0'],'only the fitting part of a run moves');assert.equal(c.piles[6].length,2);
assert(c.transfer(6,7));assert.deepEqual(c.piles[7].map(label),['8:3','7:1']);assert(c.piles[6][0].up,'uncovered card turns face up');assert.equal(c.state,'playing');checks++;
c=table({1:[C(12,1),C(13,1)],6:[C(5,0,false),C(13,0),C(12,2)],7:[C(9,0,false)]});
assert(c.transfer(6,10));assert.deepEqual(c.piles[10].map(label),['13:0','12:2'],'a king run fills an empty column');assert(c.piles[6][0].up);
assert(c.transfer(1,11));assert.deepEqual(c.piles[11].map(label),['13:1']);assert.equal(c.piles[1].length,1,'only the top waste card moves');assert(!c.transfer(2,6),'foundations are not a source');checks++;
c=table({1:[C(3,2),C(1,2)],6:[C(9,0,false),C(2,2)],7:[C(4,0,false),C(2,3)]});
c.cursor=7;assert(!c.toFoundation());c.cursor=1;assert(c.toFoundation());assert.equal(c.piles[4].length,1,'a card goes to the foundation of its suit');
assert(c.transfer(6,2));assert(c.transfer(1,5));assert.deepEqual(c.piles[4].map(label),['1:2','2:2','3:2']);assert.equal(c.moves,3);assert.equal(c.state,'playing');checks++;
c=table({0:[C(4,1,false)],1:[C(9,1)],6:[C(2,0,false),C(8,0)],7:[C(3,0,false),C(8,3)]});
c.cursor=2;assert(!c.select());c.cursor=9;assert(!c.select());assert.equal(c.selected,-1);
c.cursor=6;assert(c.select());assert.equal(c.selected,6);assert(c.select());assert.equal(c.selected,-1,'pressing the picked pile again drops it');
c.select();c.cursor=7;c.select();assert.equal(c.selected,7,'a refused place picks the new pile instead');c.cursor=3;assert(!c.select());assert.equal(c.selected,7);
c.cursor=1;c.select();assert.equal(c.selected,1);c.cursor=0;assert(c.select());assert.equal(c.selected,-1);assert.equal(c.piles[1].length,2,'pressing the stock draws');assert.equal(c.moves,1);checks++;
c=table({0:[C(5,1,false)],6:[C(6,0,false),C(4,1)],7:[C(5,3)]});c.cursor=6;c.select();c.cursor=7;assert(c.select());
assert.equal(c.state,'won');assert(c.piles.every((pile,n)=>pile.length===(n>1&&n<6?13:0)));assert(c.piles[3].every((x,n)=>x.up&&x.suit===1&&x.rank===n+1));
const time=c.elapsed;c.tick(500);assert.equal(c.elapsed,time);assert(!c.draw()&&!c.select());c.move('right');assert.equal(c.cursor,7,'a finished game ignores the cursor');c.start();assert.equal(c.state,'playing');assert.equal(c.moves,0);checks++;
function view(id){
 let interval,now=1000,disposed,input,message,closed=0,language,suspend,resume,layout,sent=[],events={},docEvents={};
 const context=new Proxy({}, {get(t,k){return t[k]||(t[k]=()=>{});},set(t,k,v){t[k]=v;return true;}});
 function node(){return {style:{},children:[],textContent:'',setAttribute(){},appendChild(n){this.children.push(n);},getContext(){return context;},set innerHTML(v){this.children=[];}};}
 const nodes={};for(const n of ['stage','board','title','metric-label','best-label','best','controls','keyboard','extra','metric','court','shade','dialog','dialog-title','dialog-text','menu'])nodes[n]=node();
 const document={documentElement:{},getElementById:n=>nodes[n],createElement:node,addEventListener(n,f){docEvents[n]=f;},removeEventListener(n){delete docEvents[n];}};
 const sdk={setLayout(value){layout=value;},onSuspend(fn){suspend=fn;},onResume(fn){resume=fn;},t:(k,f)=>f,onInput(f){input=f;},onDispose(f){disposed=f;},onMessage(f){message=f;},loadLanguage(f){language=f;},send(n,v){sent.push([n,v]);},ready(){},close(){closed++;}};
 const w={TrafficJamGame:id,MzdGuiModule:sdk,innerWidth:800,innerHeight:416,setInterval(f){interval=f;return 1;},clearInterval(){interval=null;},addEventListener(n,f){events[n]=f;},removeEventListener(n){delete events[n];}};
 const sandbox={window:w,document,Date:class extends Date{constructor(){super(now);}static now(){return now;}}};
 vm.runInNewContext(fs.readFileSync(path.join(root,'usb/tweaks',id,'assets/engine.js'),'utf8'),sandbox);
 vm.runInNewContext(fs.readFileSync(path.join(root,'usb/tweaks',id,'assets/app.js'),'utf8'),sandbox);
 return {api:w.TrafficJamView,nodes,suspend,resume,layout,sent,input,message,events,docEvents,tick(ms){now+=ms;if(interval)interval();},language,dispose(){disposed();},closed(){return closed;},hasTimer(){return !!interval;}};
}
for(const id of ['snake','minesweeper','solitaire']){
 let factory,handler,ready,current,request,received=[];
 vm.runInNewContext(fs.readFileSync(path.join(root,'usb/tweaks',id,'assets/resident.js'),'utf8'),{window:{MzdGuiResidents:{register(name,fn){assert.equal(name,id);factory=fn;}}}});
 current={token:'secret',source:{postMessage(data){received.push(data);}}};
 factory({view(){return current;},onMessage(fn){handler=fn;},onServiceReady(fn){ready=fn;},service:{request(operation,args,callback){assert.equal(operation,'record');request={args,callback};}}});
 function event(value,token='secret',source=current.source){handler({source,data:{token,type:'mzd-module-'+id+'-record',value:{id:1,value}}});}
 event(50,'wrong');event(50,'secret',{});assert.equal(request,undefined);
 event(undefined);assert.deepEqual(JSON.parse(JSON.stringify(request.args)),{});request.callback(null,{best:0});
 event(50);request.callback('Service starting');event(100);request.callback('Service starting');ready();
 assert.equal(request.args.value,id==='snake'?100:50,'pending record direction survives retry');request.callback(null,{best:id==='snake'?100:50});
 event(200);const callback=request.callback,count=received.length;current=null;callback(null,{best:200});assert.equal(received.length,count,'closed view receives no reply');checks++;
}
for(const id of ['snake','minesweeper','solitaire']){
 const v=view(id);assert.equal(v.api.mode(),'ready');assert.equal(v.sent[0][0],id+'-record');v.language('de_DE','ltr');
 v.input('select','press');v.input('select','release');assert.equal(v.api.mode(),'play');assert.equal(v.nodes.court.style.display,'block');
 if(id==='minesweeper'){
  for(let n=0;n<12;n++){v.input('rotateRight','press');v.input('rotateRight','release');}assert.equal(v.api.game.flags,1);
  for(let n=0;n<12;n++)v.input('rotateLeft','step');assert.equal(v.api.game.flags,0);
  v.input('right','press');assert.equal(v.api.game.cursor,1);v.tick(400);assert.equal(v.api.game.cursor,2);v.input('right','release');v.tick(400);assert.equal(v.api.game.cursor,2);
  v.input('select','press');assert(v.api.game.planted);
 }
 if(id==='solitaire'){
  v.input('rotateRight','step');assert.equal(v.api.game.piles[1].length,1);v.input('select','press');v.input('select','release');assert.equal(v.api.game.piles[1].length,2);assert.equal(v.nodes.extra.textContent,'Moves: 2');
  v.input('right','press');assert.equal(v.api.game.cursor,1);v.input('select','press');assert.equal(v.api.game.selected,1);v.tick(400);assert.equal(v.api.game.cursor,2);v.input('right','release');v.tick(400);assert.equal(v.api.game.cursor,2);
  const ace=v.api.game.piles[1][1];ace.rank=1;v.api.game.cursor=1;v.input('rotateLeft','step');assert.equal(v.api.game.piles[2+ace.suit].length,1);assert.equal(v.api.game.selected,-1);
 }
 v.input('back','press');assert.equal(v.api.mode(),'play');v.input('back','release');assert.equal(v.api.mode(),'paused');assert.equal(v.nodes.court.style.display,'none');
 const value=id==='snake'?v.api.game.body[0].x:v.api.game.elapsed;v.tick(1000);assert.equal(id==='snake'?v.api.game.body[0].x:v.api.game.elapsed,value,'pause freezes gameplay/time');
 const before=v.nodes.menu.children.length;v.input('rotateRight','press');assert.equal(v.nodes.menu.children.length,before,'menu entries remain present after selection changes');assert(v.nodes.menu.children[1].className.includes('selected'));
 v.input('back','step');assert.equal(v.api.mode(),'play');v.events.blur();assert.equal(v.api.mode(),'paused');v.input('back','step');v.tick(3000);assert.equal(v.api.mode(),'paused','suspended view resumes paused');
 v.message({type:'mzd-module-'+id+'-record-result',result:{best:42}});assert.equal(v.nodes.best.textContent,id==='snake'?'42':'0:42');
 v.input('rotateRight','press');v.input('rotateRight','press');v.input('select','press');assert.equal(v.closed(),1);
 v.dispose();assert(!v.hasTimer());assert.deepEqual(Object.keys(v.events),[]);assert.deepEqual(Object.keys(v.docEvents),[]);checks++;
}
for(const id of ['snake','minesweeper','solitaire']){
 const v=view(id);v.input('select','press');v.input('select','release');
 if(id==='snake'){v.api.game.body=[{x:2,y:2},{x:1,y:2},{x:1,y:3},{x:2,y:3}];v.api.game.direction='left';v.tick(300);assert(v.api.game.crash);}
 else if(id==='minesweeper'){v.input('select','press');v.api.game.cursor=v.api.game.cells.findIndex(c=>c.mine);v.input('select','press');}
 else {v.api.game.piles.forEach(pile=>pile.forEach(card=>{card.up=true;}));v.input('select','press');assert.equal(v.api.game.state,'won');assert.equal(v.sent[v.sent.length-1][1].value,1,'a win reports its time');}
 assert.equal(v.api.mode(),'result');assert.equal(v.nodes.court.style.display,'block');assert.equal(v.nodes.dialog.style.display,'none');
 const score=v.api.game.elapsed;v.tick(1000);assert.equal(v.api.game.elapsed,score);v.input('rotateRight','step');assert.equal(v.api.mode(),'result');
 v.input('select','release');assert.equal(v.api.mode(),'result','opening release cannot dismiss final board');
 v.input('select','press');assert.equal(v.api.mode(),'finished');v.input('select','release');v.input('back','step');assert.equal(v.api.mode(),'result');
 v.language('de_DE','ltr');assert.equal(v.api.mode(),'result');assert.equal(v.nodes.court.style.display,'block');
 v.input('back','step');assert.equal(v.api.mode(),'finished');v.dispose();checks++;
}
for(const id of ['snake','minesweeper','solitaire']){
 for(const name of ['app.js','style.css'])assert.equal(fs.readFileSync(path.join(root,'usb/tweaks',id,'assets',name),'utf8'),fs.readFileSync(path.join(root,'development/traffic-jam',name),'utf8'));
 let catalog;vm.runInNewContext(fs.readFileSync(path.join(root,'usb/tweaks',id,'assets/i18n.js'),'utf8'),{window:{MzdGuiI18n:{register(name,value){assert.equal(name,id);catalog=value;}}}});
 assert.deepEqual(Object.keys(catalog.languages.en_US).sort(),Object.keys(catalog.languages.de_DE).sort());
 assert(!JSON.stringify(catalog).includes('\uFFFD'));checks++;
}
console.log('TRAFFIC_JAM_PASSED:',checks,'rules, safe first opening, idempotent flag directions, Klondike moves, commander phases, pause, suspension, menus, config bridge, translations and disposal.');

for(const id of ['snake','minesweeper','solitaire']){
 const v=view(id);assert.equal(v.layout,'with-status-bar');assert.equal(v.nodes.stage.style.transform,'none');
 v.input('select','press');v.input('select','release');if(id!=='snake')v.input('select','press');
 v.suspend();assert.equal(v.api.mode(),'paused');assert(!v.hasTimer());
 const state=JSON.stringify(v.api.game);v.tick(10000);v.input('select','press');assert.equal(JSON.stringify(v.api.game),state);
 v.resume();assert.equal(v.api.mode(),'paused');assert(v.hasTimer());v.tick(500);assert.equal(JSON.stringify(v.api.game),state);
 v.input('select','press');assert.equal(v.api.mode(),'play');v.dispose();v.resume();assert(!v.hasTimer());
}
console.log('TRAFFIC_JAM_PHONE_PASSED: all views opt in, release timers/input, retain board/time and return paused until explicit Continue.');
