import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {read,sha,requireThat as ok,root} from '../model.mjs';

const vocabulary=read(join(root,'src/names/vocabulary.json'));
const word=/^[A-Z][A-Za-z0-9]{0,63}$/;
const common={'畫布':'PageBackground','共用頂列':'Header','共用導覽':'Navigation','底層':'Backdrop','內容':'Content','確認送出':'ConfirmSend','返回':'Back','關閉':'Close','繼續':'Continue','取消':'Cancel','設定':'Settings','開始':'Start'};
/// <summary>機器來源鍵允許底線和數字，業務詞只保留完整的英文字，不截斷過長單詞。</summary>
function english(s){
  if(!s||!/^[a-zA-Z][a-zA-Z0-9 _.-]*$/.test(s)){return null;}
  const name=s.split(/[ _.-]+/).filter(Boolean).map(a=>a[0].toUpperCase()+a.slice(1)).join('');
  return word.test(name)?name:null;
}
/// <summary>兼容舊稿的正整數身份。清單中的既有編號優先，改名不會參與雜湊。</summary>
export function legacyId(key){return (parseInt(sha(key).slice(0,8),16)&0x7fffffff)||1;}

/// <summary>直排清單用資料項而非位置，貨幣用綁定，頁籤用所屬群組。明確提供的穩定鍵優先。</summary>
export function identities(v){
  const map=new Map(v.layers.map(l=>[l.id,l]));
  const groups=new Map(),layers=new Map();
  for(const l of v.layers){
    const row=/^(d\d+)_\d+_(grid|list)_i\d+/.exec(l.id);
    const counter=/^(currency_icon|currency|value)_(\d+)$/.exec(l.id);
    let key=l.id,g=l.group;
    if(row&&map.has(row[0]+'_name')){
      const item=map.get(row[0]+'_name');
      const identity=item.sourceKey||item.binding||item.text;
      const prefix=row[1]+'/'+row[2]+'/'+identity;
      key=prefix+l.id.slice(row[0].length);
      g=prefix+(l.id.startsWith(row[0]+'_go')?'/action':'/item');
    }else if(counter&&map.get('value_'+counter[2])?.binding){
      key=counter[1]+'/'+map.get('value_'+counter[2]).binding;
    }else if(/^tab_\d+/.test(l.id)){key=l.id.replace(/^tab_\d+/,l.group);}
    const group=l.groupKey??g;
    ok(!groups.has(l.group)||groups.get(l.group)===group,v.id+' 群組身份不一致 '+l.group);
    groups.set(l.group,group);
    layers.set(l.id,l.sourceKey??key);
  }
  ok(new Set(groups.values()).size===groups.size&&new Set(layers.values()).size===layers.size,v.id+' 身份重複，請指定 groupKey 或 sourceKey');
  return {groups,layers};
}

/// <summary>在同一個真實父層內預留既有名稱，分配可重現的中性編號。</summary>
function allocate(){
  const taken=new Set();
  return (suggestion,kind,locked)=>{
    let name=suggestion||kind;
    ok(word.test(name),'核心詞須為 1 到 64 字元的英文大駝峰 '+name);
    if(!suggestion||taken.has(name.toLowerCase())){
      ok(!locked,'已指定的同級名稱重複 '+name);
      let n=1;
      do{name=(suggestion||kind)+String(n++).padStart(2,'0');}while(taken.has(name.toLowerCase()));
    }
    ok(word.test(name),'名稱過長 '+name);
    taken.add(name.toLowerCase());
    return name;
  };
}
/// <summary>讀入只含資料的專案決策，按文件和穩定鍵生成審稿與輸出共用的名稱表。</summary>
export function planNames(dir,spec,profile){
  const local=join(dir,'naming.json');
  const file=!existsSync(local)&&existsSync(join(dir,'composition.json'))?join(dir,'../naming.json'):local;
  const input=profile??(existsSync(file)?read(file):{});
  const terms=new Map(Object.entries({...common,...input.terms}));
  const projectId=input.projectId??english(spec.title)??'Project'+sha(spec.title).slice(0,12);
  ok(word.test(projectId)&&(!input.title||input.title===spec.title),'命名表所屬專案不符');
  const output={projectId,title:spec.title,terms:input.terms??{},views:Object.create(null)};
  const fileNames=allocate(),ids=new Set();
  const views=spec.views.slice().sort((a,b)=>a.id.localeCompare(b.id,'en'));
  for(const v of views){
    const key=v.viewKey??v.id;
    ok(!ids.has(key),'視圖身份重複 '+key);ids.add(key);
    const prior=Object.hasOwn(input.views??{},key)?input.views[key]:{};
    const screen=terms.get(v.screen)??english(v.screen);
    const repeats=views.some(x=>x!==v&&x.screen===v.screen);
    const phase=terms.get(v.state)??english(v.state);
    const candidate=prior.name??(screen&&(!repeats||phase)?screen+(repeats?phase:''):english(v.id));
    const name=fileNames(candidate,'Screen',!!prior.name);
    const page=output.views[key]={name,groups:Object.create(null),layers:Object.create(null)};
    const keys=identities(v),unique=new Set();
    const reserved=new Set([...Object.values(prior.layers??{}),...Object.values(prior.groups??{})].map(e=>e.id));
    const allocated=new Set();
    // 對既有映射保留身份。新增列若佔用舊位置，改以資料項鍵分配新編號。
    for(const [bucket,map] of [['groups',keys.groups],['layers',keys.layers]]){
      for(const [source,identity] of map){
        if(prior[bucket]?.[identity]?.id){continue;}
        const type=bucket==='groups'?'group/':'layer/';
        const original=legacyId(type+source);
        const id=reserved.has(original)?legacyId(type+'stable/'+identity):original;
        ok(!reserved.has(id)&&!allocated.has(id),v.id+' 圖層編號衝突 '+source);
        allocated.add(id);
      }
    }
    /// <summary>舊決策須符合父層和角色。編號在同一文件內不得複用。</summary>
    function row(bucket,k,original,tag,parent,choice,kind,assign,evidence){
      const saved=Object.hasOwn(prior[bucket]??{},k)?prior[bucket][k]:null;
      const type=bucket==='groups'?'group/':'layer/';
      const old=legacyId(type+original);
      const id=saved?.id??(reserved.has(old)?legacyId(type+'stable/'+k):old);
      ok(Number.isInteger(id)&&id>0&&id<=2147483647&&!unique.has(id),v.id+' 圖層編號衝突 '+k);
      unique.add(id);
      ok((!saved?.tag||saved.tag===tag)&&(saved?.parentId===undefined||saved.parentId===parent),v.id+' 鎖定父層或角色改變 '+k);
      const base=assign(saved?.base??choice,kind,!!saved?.base);
      return page[bucket][k]={id,base,tag,parentId:parent,status:saved?.status??(choice?'derived':'neutral'),evidence:saved?.evidence??evidence,candidate:Object.hasOwn(vocabulary.aliases,evidence)?vocabulary.aliases[evidence]:undefined};
    }
    const groupName=allocate();
    // 既有角色先取名，插入新列時不佔用已確認名稱。
    const ordered=[...keys.groups].sort((a,b)=>Number(!!prior.groups?.[b[1]])-Number(!!prior.groups?.[a[1]])||a[1].localeCompare(b[1],'en'));
    for(const [group,gkey] of ordered){
      const control=v.controls?.find(c=>c.group===group);
      const members=v.layers.filter(l=>l.group===group);
      const text=members.filter(l=>l.text);
      const action=v.actions.find(a=>members.some(l=>l.id===a.from));
      const tag=control?.type==='button'?'bt':control?'sld':'panel';
      const role=tag==='bt'?'Action':tag==='sld'?'Progress':'Section';
      const effect=action?.effect??(tag==='bt'&&text.length===1?text[0].text:null);
      const token=terms.get(group)??terms.get(effect)??english(group)??(control&&!/^d\d+_|^tab_/.test(control.background)?english(control.background):null);
      const parent=row('groups',gkey,group,tag,null,token,role,groupName,effect??group);
      const leafName=allocate();
      members.sort((a,b)=>Number(!!prior.layers?.[keys.layers.get(b.id)])-Number(!!prior.layers?.[keys.layers.get(a.id)])||a.id.localeCompare(b.id,'en'));
      for(const l of members){
        const type=l.id===control?.background?'bg':l.id===control?.fill?'fill':l.text?'txt':'img';
        const binding=terms.get(l.binding)??english(l.binding);
        const generic=/^d\d+_|^tab_/.test(l.id);
        const hint=generic?null:english(l.id);
        let purpose=terms.get(l.id)??hint;
        if(type==='bg'){purpose='Background';}
        if(type==='fill'){purpose='Fill';}
        if(type==='txt'){
          purpose=tag==='bt'&&text.length===1?'Label':binding??terms.get(l.id)??(generic?english(l.id.split('_').at(-1)):hint);
        }
        if(type==='img'&&!purpose){purpose=english(l.asset);}
        row('layers',keys.layers.get(l.id),l.id,type,parent.id,purpose,l.text?'Value':'Graphic',leafName,l.binding??l.id);
      }
    }
  }
  return output;
}
/// <summary>詞典僅提供候選。未獲確認的別名不會自動變成交易事件。</summary>
export const vocabularyDigest=sha(JSON.stringify(vocabulary));
