import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {init,json,read} from './model.mjs';

/// <summary>六份自足的排版練習。所有圖形都由原始幾何構成，範例可離線重建，不依賴任何遊戲資源或生圖服務。</summary>
export function sample(folder){
  const cases=[
    ['radar','Signal','深海戰術','鎖定訊號','深海掃描保留中心視野，分開顯示深度、座標和 72% 能量，允許發射探測波。'],
    ['lake','Reeds','水墨敘事','渡口','暮色山水中的無人渡口，讓玩家選擇等船或沿岸走。'],
    ['bag','BitVault','像素冒險','背包','像素地城裝備庫顯示八個物品格、目前選取的藥水、持有數與使用。'],
    ['cafe','PuffCafe','甜點經營','訂單','奶油色點心鋪以主視覺展示新訂單，列出交付品項、數量與報酬。'],
    ['beats','Pulse','音樂節奏','練習','直式四軌練習畫面，需要連擊、獨立音符、判定線與暫停。'],
    ['cards','Nocturne','奇幻卡牌','收藏','直式星象收藏，顯示金色卡面、卡號、費用及加入牌組操作。']
  ];
  mkdirSync(folder);
  const raw=join(folder,'brief.md'),dir=join(folder,'project');
  writeFileSync(raw,cases.map(c=>c[4]).join('\n')+'\n');
  init(dir,[raw],true);
  const file=join(dir,'design.json'),d=read(file);
  Object.assign(d,{title:'六款遊戲介面習作',projectId:'StyleStudy',size:[960,540],direction:'依原案分別設計六種視覺語言，獨立入口。',theme:'original'});
  const paint=d.paints;
  /// <summary>每個文字實例保留實際文字及排版，重複的字型樣式共用。</summary>
  function label(id,text,x,y,w,h,size,color,align='left'){
    const font='t'+size+'_'+color.slice(1).toLowerCase()+'_'+align;
    d.fonts[font]={size,color,align};
    return {id,text,font,rect:[x,y,w,h]};
  }
  /// <summary>樣式可在主題檔中替換，避免將介面文字烘焙到圖片。</summary>
  function box(id,x,y,w,h,fill,radius=0,stroke,line=1){
    const key='p_'+id;
    paint[key]=typeof fill==='object'&&fill.paths?fill:{fill,radius,stroke,line};
    return {id,paint:key,rect:[x,y,w,h]};
  }
  /// <summary>可直接點擊的外部意圖，試走時只顯示效果。</summary>
  function key(id,title,x,y,w,h,fill,ink,radius=0,size=20){
    return {...box(id,x,y,w,h,fill,radius),...label(id,title,x,y,w,h,size,ink,'center'),button:{to:'@'+id,effect:'遊戲端操作 · '+title}};
  }
  /// <summary>使用獨立路徑圖層，將座標系對齊正方形視框。</summary>
  function art(id,x,y,w,paths,unit=100){return box(id,x,y,w,w,{box:unit,paths});}
  const stroke=(d,color,line=1)=>({d,stroke:color,line});
  const shape=(d,fill)=>({d,fill});
  /// <summary>產生閉合圓周，曲線指令適用於透明圖示及星圖。</summary>
  function circle(x,y,r){return 'M '+(x-r)+' '+y+' a '+r+' '+r+' 0 1 1 '+2*r+' 0 a '+r+' '+r+' 0 1 1 '+(-2*r)+' 0 Z';}
  /// <summary>分案保留需求對照和固定測試尺寸。</summary>
  function add(i,children,size=d.size){
    const [id,name,screen,state,need]=cases[i];
    d.requirements.push({id,source:'s1',need,quote:need,at:'L'+(i+1),views:[id]});
    d.views.push({id,name,screen,state,req:id,size,layout:{id:'root',flow:'overlay',children}});
  }

  const mint='#56F3C4',soft='#A5CCD4',deep='#041720',white='#FFFFFF';
  const rings=[shape(circle(50,50,46),'#082C35'),shape('M50 50 L50 4 A46 46 0 0 1 89.84 27 Z','#13534F')];
  for(const r of [13,25,37,46]){rings.push(stroke(circle(50,50,r),'#2D6C70',.26));}
  for(let i=0;i<60;i++){
    const a=i*Math.PI/30,x=Math.cos(a),y=Math.sin(a),r=i%5?47:46;
    rings.push(stroke('M '+(50+x*r)+' '+(50+y*r)+' L '+(50+x*48)+' '+(50+y*48),soft,.26));
  }
  rings.push(stroke('M4 50H96 M50 4V96 M18 18L82 82 M82 18L18 82','#307873',.25),stroke('M50 50L89.84 27',mint,.5));
  for(const [x,y] of [[28,65],[59,29],[72,62],[36,27],[49,44]]){rings.push(shape(circle(x,y,1.05),mint));}
  rings.push(stroke(circle(71,38,5),'#FF7652',.55),shape(circle(71,38,1.7),'#FF7652'));
  paint.power=mint;
  add(0,[box('ocean',0,0,960,540,[deep,'#071F2C']),art('scope',236,26,488,rings),
    label('code','SONAR   /   08',42,41,210,30,17,mint),label('zone','北緯測站',40,76,230,58,40,white),
    box('dash',42,156,50,3,mint),label('tag','深度   /   M',42,211,140,28,15,soft),
    label('depth','2,480',40,240,182,70,55,white),label('fix','24° 16′ N   124° 09′ E',42,316,193,32,16,soft),
    label('batt','能量    72%',42,419,190,32,19,mint),{...box('track',42,461,156,8,'#255260'),meter:{fill:'power',value:.72}},
    label('mode','●   在線',748,44,166,32,17,mint,'right'),label('contacts','偵測到訊號',740,306,174,35,20,soft,'right'),
    label('range','860 m',705,340,209,56,39,white,'right'),key('scan','發射探測波',719,423,195,64,mint,deep,3)]);

  const ink='#273F40',ivory='#F5EFDB',vermilion='#A63826';
  const ridge=shape('M0 79 L8 52 L21 61 L36 32 L48 53 L59 38 L74 57 L86 42 L100 46 V100 H0Z','#9FB4A9');
  const close=shape('M0 85 L9 68 L16 73 L34 49 L40 69 L55 63 L69 75 L81 62 L100 72 V100 H0Z','#4C746C');
  add(1,[box('paper',0,0,960,540,[ivory,'#DFD6B2']),
    box('sun',647,72,136,136,'#CF583C',68),art('hills',394,1,539,[ridge,close,shape('M0 95 L23 71 L41 88 L54 77 L68 92 L84 76 L100 92 V100H0Z','#295352')]),
    box('water',0,427,960,113,['#BDD0BA','#F3EAD0']),
    art('ferry',626,342,176,[shape('M7 60 Q44 67 94 56 L82 66 H21Z',ink),shape('M42 56 L45 18 L70 54 Z',ink),
      stroke('M45 13 V62 M16 73 H60 M47 78 H80 M33 84 H52',ink,1.2)]),
    art('geese',476,69,132,[stroke('M5 48 Q16 42 24 54 Q28 43 42 40 M48 20 Q56 18 62 25 Q70 17 78 18',ink,1.7)]),
    box('seal',58,53,36,74,vermilion,3),label('seal_name','秋\n分',58,54,36,70,20,ivory,'center'),
    label('chapter','第  三  章     /     歸  途',117,60,280,45,17,ink),
    label('story','暮  江  渡',55,154,334,88,59,ink),box('divider',61,259,53,2,vermilion),
    label('line','岸上只剩一盞燈。\n船家說，風停了才肯渡江。',60,280,320,86,21,ink),
    key('wait','等船來',60,410,135,56,ink,ivory,2),key('walk','沿岸走',209,410,135,56,'#FCF8ED',ink,2)]);

  const plum='#311E45',yellow='#FFE087',pink='#FB6881';
  const textures=['#FC6174','#5FCCD1','#C596FF','#FFBB62','#92D25C','#4F93DA','#F483C3','#FFE087'];
  /// <summary>用像素邊界描述三類道具，保留色塊與高光。</summary>
  function pixel(i){
    const color=textures[i];
    if(i%3===0){return [shape('M5 1H11V3H5Z',yellow),shape('M5 3H11V7H13V9H15V14H13V15H3V14H1V9H3V7H5Z','#F7EFF4'),
      shape('M3 9H13V13H12V14H4V13H3Z',color),shape('M4 10H6V12H4Z',white)];}
    if(i%3===1){return [shape('M2 5H5V2H11V5H14V11H11V14H5V11H2Z',color),shape('M4 5H7V4H10V6H7V9H4Z',white)];}
    return [shape('M3 2H13V14H3Z',color),shape('M5 3H12V5H5Z M5 11H12V13H5Z',yellow),shape('M7 6H10V10H7Z',plum)];
  }
  const slots=textures.flatMap((c,i)=>{
    const x=54+i%4*119,y=170+Math.floor(i/4)*122;
    return [box('item_'+i,x,y,106,108,i?'#44325F':'#673A5E',2,i?'#67528A':yellow,4),art('icon_'+i,x+21,y+14,64,pixel(i),16),
      label('qty_'+i,'× '+[3,9,1,1,5,2,8,4][i],x+14,y+77,78,22,15,white,'right')];
  });
  add(2,[box('vault',0,0,960,540,plum),box('violet',0,0,960,10,pink),
    label('pack','旅 人 背 包',50,43,350,63,40,yellow),label('filled','08  /  24',313,56,201,42,22,white,'right'),
    box('rule',54,129,455,3,'#725795'),...slots,label('floor','地窟   03      /      消耗品',54,437,382,38,20,'#CAB0E2'),
    box('detail',557,44,356,450,'#43315C',4,'#8566A6',5),art('bottle',655,77,160,pixel(0),16),
    label('potion','赤莓藥水',578,255,314,56,35,white,'center'),label('effect','恢復  40  點體力',579,315,312,38,20,yellow,'center'),
    key('use','使用道具',603,390,264,65,yellow,plum,3,23)]);

  const cocoa='#59302A',coral='#B54435',cream='#FFF7E5';
  const pancake=[shape('M8 61 Q48 48 94 61 Q94 86 50 86 Q10 85 8 61Z','#F6AB5E'),
    shape('M9 61 Q12 39 52 40 Q90 40 94 61 Q83 75 49 75 Q14 74 9 61Z','#FFF1BE'),
    shape('M14 47 Q16 31 50 31 Q88 30 88 49 V58 Q84 68 51 68 Q15 68 14 56 Z','#D88743'),
    shape('M14 47 Q15 29 51 29 Q88 29 88 47 Q86 61 51 61 Q15 61 14 47Z','#FFDA81'),
    shape('M26 43 Q28 33 55 34 Q84 35 79 47 Q70 50 70 61 Q68 68 64 62 L64 52 Q54 56 40 52 Q38 72 33 62 Q35 52 26 43Z','#CE6932'),
    shape(circle(48,33,13),'#FFF6E1'),shape(circle(62,26,10),'#DB4440'),shape('M62 18 Q62 8 71 5 Q69 15 62 18Z','#478769'),
    shape(circle(59,23,2),white),shape(circle(39,79,1.3),cocoa),shape(circle(60,79,1.3),cocoa),stroke('M47 79 Q50 83 53 79',cocoa,.9)];
  add(3,[box('peach',0,0,960,540,'#FFDAAD'),...Array.from({length:10},(_,i)=>box('stripe_'+i,i*96,0,48,540,'#FFE6BF')),
    box('order',32,31,896,478,cream,42),box('peach_disc',71,82,369,369,'#FBE6C6',188),art('pancake',69,74,372,pancake),
    box('status',503,85,154,40,'#FCE1D4',20),label('fresh','新 訂 單    12',503,85,154,40,17,coral,'center'),
    label('dessert','櫻桃鬆餅',498,149,376,81,55,cocoa),label('note','再加一匙蜂蜜，謝謝！',504,236,374,48,23,cocoa),
    box('coffee_rule',505,302,370,2,'#E9CDA9'),label('amount','數量   ×  2',505,321,160,49,22,cocoa),
    label('reward','＋ 180 金幣',682,321,192,49,24,coral,'right'),key('serve','送上餐點',503,396,371,70,coral,cream,35,24)]);

  const pinkKey='#FF5BAB',aqua='#46ECD5';
  const tracks=[];
  for(let i=0;i<4;i++){
    const x=25+i*108,color=i%2?pinkKey:aqua;
    tracks.push(box('lane_'+i,x,254,103,492,['#15102D','#39245D']),
      box('pad_'+i,x,757,103,58,color,7),
      label('pad_text_'+i,['D','F','J','K'][i],x,757,103,58,23,'#160F2B','center'));
    for(let j=0;j<2;j++){
      const y=286+i*41+j*193+(i%2)*31;
      tracks.push(box('beat_'+i+'_'+j,x+7,y,89,18,color,8));
    }
  }
  add(4,[box('stage',0,0,480,854,'#120C25'),label('song','PHASE   /   09',28,33,241,39,22,aqua),
    key('pause','暫停',362,29,91,44,'#483176',white,22,16),label('combo','128',40,89,400,100,84,white,'center'),
    label('streak','C O M B O',40,191,400,32,19,pinkKey,'center'),...tracks,
    box('hit_line',25,703,427,4,white)],[480,854]);

  const brass='#F4D092',navy='#18182B',violet='#45385B';
  const starPaths=[stroke(circle(50,50,43),brass,.35),stroke(circle(50,50,39),brass,.18),
    shape('M50 4 L57 38 L80 20 L62 43 L96 50 L62 57 L80 80 L57 62 L50 96 L43 62 L20 80 L38 57 L4 50 L38 43 L20 20 L43 38Z',brass),
    shape(circle(50,50,14),navy),shape(circle(50,50,10),brass),shape(circle(54,47,9),navy)];
  for(let i=0;i<25;i++){
    const a=i*2.39996,r=25+i%4*3;
    starPaths.push(shape(circle(50+Math.cos(a)*r,50+Math.sin(a)*r,i%3?.45:1),brass));
  }
  add(5,[box('sky',0,0,480,854,[violet,navy]),label('archive','星   圖   典   藏',28,34,424,42,24,brass,'center'),
    box('foil',49,113,382,584,'#201E37',24,brass,3),box('inner',62,126,356,558,['#282341','#403055'],18,'#B89974',1),
    label('arc','X V I I',88,149,305,43,22,brass,'center'),art('moon',86,205,308,starPaths),
    label('cardname','弦 月 使 者',76,537,328,59,35,cream,'center'),label('mana','月相   /   消耗  3',84,610,312,42,19,brass,'center'),
    key('deck','加入牌組',60,744,360,72,brass,navy,8,24)],[480,854]);

  mkdirSync(join(dir,'themes'));
  json(join(dir,'themes/original.json'),{});
  json(join(dir,'themes/dusk.json'),{paints:{p_ocean:{fill:['#241B40','#321F42']},power:'#FF84CE',p_scan:'#FF84CE'}});
  json(file,d);
  json(join(dir,'locks.json'),[{view:'radar',id:'track',value:.72,rect:[42,461,156,8]},
    {view:'lake',id:'wait',to:'@wait'},{view:'bag',id:'potion',text:'赤莓藥水'},
    {view:'cafe',id:'amount',text:'數量   ×  2'},{view:'beats',id:'combo',text:'128'},
    {view:'cards',id:'deck',enabled:true}]);
  writeFileSync(join(dir,'coverage.md'),'# 六款原創介面習作\n\n'+cases.map(([id,,screen,state,need],i)=>
    '- L'+(i+1)+' · '+id+' · '+screen+' / '+state+'　'+need).join('\n')+
    '\n\n六案各自獨立。操作在試走頁顯示意圖，遊戲程式接線、音訊及裝置適配不在範例內。\n');
  return {dir,views:d.views.length};
}
