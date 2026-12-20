import pool from './db.js';
import { getCompanyMatches } from './companyService.js';
import { resolveCurrentCompanyId } from './companyService.js';
import { runWithCompanyContext } from './companyRequestContext.js';
import { loadRuntimeConfig } from './runtimeConfig.js';
import { proactivePublicationPolicy } from './proactivePublicationPolicy.js';
import { deliverOpportunityEmailDigests, queueNewOpportunityEmails, type OpportunityEmailItem } from './alertEmailService.js';

type Frequency='hourly'|'daily'|'weekly';
const sqlUtc=(value:Date)=>value.toISOString().slice(0,19).replace('T',' ');
const asDate=(value:unknown):Date|null=>{const date=value instanceof Date?value:new Date(String(value??''));return Number.isNaN(date.getTime())?null:date;};
const jsonList=(value:unknown):string[]=>{try{const parsed=typeof value==='string'?JSON.parse(value):value;return Array.isArray(parsed)?parsed.map(String):[];}catch{return[];}};

function schedulerStatus(){
  const config=loadRuntimeConfig();
  return {processScheduler:['all','alert-worker'].includes(config.processRole)&&config.alertSchedulerEnabled,externalEndpoint:Boolean(process.env.SYNC_API_TOKEN?.trim()),frequencyFloorMinutes:5};
}

export async function getProactiveSearchPreferences(){
  const companyId=await resolveCurrentCompanyId();
  const [[rows],[products],[profiles]]=await Promise.all([
    pool.query<any[]>('SELECT enabled,frequency,last_checked_at lastCheckedAt,last_error_code lastErrorCode FROM company_proactive_search_preferences WHERE company_id=?',[companyId]),
    pool.query<any[]>('SELECT COUNT(*) total FROM company_products WHERE company_id=? AND activo=1',[companyId]),
    pool.query<any[]>('SELECT palabras_clave keywords FROM commercial_profiles WHERE company_id=?',[companyId]),
  ]);
  const productCount=Number(products[0]?.total??0);
  const keywordCount=jsonList(profiles[0]?.keywords).length;
  return {enabled:Boolean(rows[0]?.enabled),frequency:(rows[0]?.frequency??'daily') as Frequency,lastCheckedAt:rows[0]?.lastCheckedAt??null,lastErrorCode:rows[0]?.lastErrorCode??null,configuredProfiles:productCount+keywordCount,scheduler:schedulerStatus()};
}

export async function saveProactiveSearchPreferences(input:{enabled:boolean;frequency:Frequency}){
  const companyId=await resolveCurrentCompanyId();
  await pool.execute(`INSERT INTO company_proactive_search_preferences(company_id,enabled,frequency,last_checked_at,last_error_code)
    VALUES(?,?,?,?,NULL) ON DUPLICATE KEY UPDATE
    last_checked_at=IF(enabled=0 AND VALUES(enabled)=1,UTC_TIMESTAMP(),last_checked_at),
    enabled=VALUES(enabled),frequency=VALUES(frequency),last_error_code=NULL`,[companyId,input.enabled?1:0,input.frequency,input.enabled?sqlUtc(new Date()):null]);
  return getProactiveSearchPreferences();
}

type ProactivePhase='MATCH'|'SAVE'|'QUEUE'|'DELIVERY'|'LOCK'|'LOCK_ACQUIRE'|'DUE'|'CLAIM'|'RECOVERY';
class ProactivePhaseError extends Error {
  readonly code:string;
  constructor(phase:ProactivePhase){super('No se pudo completar una fase de búsqueda proactiva.');this.code='PROACTIVE_'+phase+'_FAILED';}
}
async function phase<T>(name:ProactivePhase,work:()=>Promise<T>):Promise<T>{
  const started=Date.now();
  try{return await work();}
  catch(error){
    const raw=(error as {code?:unknown})?.code;
    const code=typeof raw==='string'&&/^[A-Z0-9_]{1,50}$/.test(raw)?raw:'INTERNAL';
    console.warn(`[proactive-search] phase=${name} failed code=${code} duration_ms=${Date.now()-started}`);
    throw new ProactivePhaseError(name);
  }finally{
    const duration=Date.now()-started;
    if(duration>5000)console.info(`[proactive-search] phase=${name} duration_ms=${duration}`);
  }
}

// Look up existing matches in bounded batches. Only new rows need an INSERT;
// keep individual INSERT IGNORE results to identify exactly which emails to queue.
export async function saveNewProactiveMatches(companyId:number,items:any[],cutoff:Date|null){
  const candidates=items.filter(item=>{
    const code=String(item.codigo_externo??'').trim();
    return Boolean(code)&&proactivePublicationPolicy(item.fecha_publicacion,cutoff).store;
  });
  let created=0;const newMatches:OpportunityEmailItem[]=[];const seen=new Set<string>();
  for(let offset=0;offset<candidates.length;offset+=100){
    const batch=candidates.slice(offset,offset+100);
    const codes=batch.map(item=>String(item.codigo_externo).trim());
    const [existing]=await pool.query<any[]>(`SELECT listing_code FROM company_proactive_matches
      WHERE company_id=? AND listing_code IN (${codes.map(()=>'?').join(',')})`,[companyId,...codes]);
    for(const row of existing)seen.add(String(row.listing_code));
    for(const item of batch){
      const code=String(item.codigo_externo).trim();
      if(seen.has(code))continue;
      const level=item.level==='high'||item.level==='medium'?item.level:'exploratory';
      const reasons=Array.isArray(item.matchReasons)?item.matchReasons.map(String).slice(0,8):[];
      const score=Number.isFinite(Number(item.score))?Math.max(0,Math.min(100,Math.round(Number(item.score)))):null;
      const [inserted]=await pool.execute<any>(`INSERT IGNORE INTO company_proactive_matches
        (company_id,listing_code,listing_name,match_level,match_score,match_reasons)
        SELECT ?,?,nombre,?,?,? FROM licitaciones WHERE codigo_externo=?`,
        [companyId,code,level,score,JSON.stringify(reasons),code]);
      const count=Number(inserted.affectedRows??0);created+=count;
      if(count>0){
        seen.add(code);
        if(level!=='exploratory'&&proactivePublicationPolicy(item.fecha_publicacion,cutoff).notify)newMatches.push({code,name:String(item.nombre??item.Nombre??code),level,score,reasons});
      }
    }
  }
  return {created,newMatches};
}

async function evaluateCompany(companyId:number,cutoff:Date|null){
  const result=await phase('MATCH',()=>runWithCompanyContext({userId:0,companyId,role:'admin',platformRole:'user'},()=>getCompanyMatches({includeAllItems:true})));
  const {created,newMatches}=await phase('SAVE',()=>saveNewProactiveMatches(companyId,result.items??[],cutoff));
  let emailsQueued=0;
  try{emailsQueued=await phase('QUEUE',()=>queueNewOpportunityEmails(companyId,newMatches));}
  catch{console.warn('[alert-email] queue_failed code=QUEUE_UNAVAILABLE');}
  return {evaluated:Number(result.candidatesEvaluated??0),created,emailsQueued};
}

async function releaseLock(connection:Awaited<ReturnType<typeof pool.getConnection>>,locked:boolean){
  // An unsuccessful acquire may have left the connection in an uncertain state.
  if(!locked){connection.destroy();return;}
  try{
    const [rows]=await connection.query<any[]>("SELECT RELEASE_LOCK('oportuna_proactive_search') released");
    if(Number(rows[0]?.released)!==1)throw new Error('release not confirmed');
    connection.release();
  }catch(error){
    // Destroying the session also releases its advisory locks. Preserve the
    // original work result/error instead of masking it with a cleanup error.
    connection.destroy();
    const raw=(error as {code?:unknown})?.code;
    const code=typeof raw==='string'&&/^[A-Z0-9_]{1,50}$/.test(raw)?raw:'INTERNAL';
    console.warn(`[proactive-search] lock_release_failed code=${code}`);
  }
}

/** Runs the active company's local index search on demand, sharing the worker lock. */
export async function runCurrentCompanyProactiveSearch(){
  const companyId=await resolveCurrentCompanyId();
  const preferences=await getProactiveSearchPreferences();
  if(!preferences.configuredProfiles)return {evaluated:0,created:0,configured:false,locked:false,completedAt:new Date().toISOString()};
  const connection=await pool.getConnection();let locked=false;
  try{
    const [lockRows]=await phase('LOCK_ACQUIRE',()=>connection.query<any[]>("SELECT GET_LOCK('oportuna_proactive_search',0) acquired"));
    if(lockRows[0]?.acquired==null)throw new ProactivePhaseError('LOCK_ACQUIRE');
    locked=Number(lockRows[0]?.acquired)===1;
    if(!locked)return {evaluated:0,created:0,configured:true,locked:true,completedAt:null};
    const result=await evaluateCompany(companyId,null);
    void deliverOpportunityEmailDigests(10,companyId).catch(()=>console.warn('[alert-email] delivery_pass_failed code=WORKER_UNAVAILABLE'));
    const completedAt=new Date();
    await pool.execute(`INSERT INTO company_proactive_search_preferences(company_id,enabled,frequency,last_checked_at,last_error_code)
      VALUES(?,0,'daily',?,NULL) ON DUPLICATE KEY UPDATE last_checked_at=VALUES(last_checked_at),last_error_code=NULL`,[companyId,sqlUtc(completedAt)]);
    return {...result,configured:true,locked:false,completedAt:completedAt.toISOString()};
  }finally{
    await releaseLock(connection,locked);
  }
}

/** One MySQL advisory lock prevents overlapping process and cron runs. */
export async function runProactiveSearchPass(now=new Date()){
  const connection=await pool.getConnection();let locked=false;
  const summary={companies:0,evaluated:0,created:0,failed:0,emailsQueued:0,locked:false,failurePhases:{} as Record<string,number>};
  try{
    const [lockRows]=await phase('LOCK_ACQUIRE',()=>connection.query<any[]>("SELECT GET_LOCK('oportuna_proactive_search',0) acquired"));
    if(lockRows[0]?.acquired==null)throw new ProactivePhaseError('LOCK_ACQUIRE');
    locked=Number(lockRows[0]?.acquired)===1;if(!locked){summary.locked=true;return summary;}
    const [companies]=await phase('DUE',()=>pool.query<any[]>(`SELECT company_id companyId,frequency,last_checked_at lastCheckedAt FROM company_proactive_search_preferences
      WHERE enabled=1 AND (last_checked_at IS NULL
        OR (frequency='hourly' AND last_checked_at<DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 HOUR))
        OR (frequency='daily' AND last_checked_at<DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 DAY))
        OR (frequency='weekly' AND last_checked_at<DATE_SUB(UTC_TIMESTAMP(),INTERVAL 7 DAY))) ORDER BY last_checked_at,company_id LIMIT 100`));
    for(const row of companies){
      const companyId=Number(row.companyId);const cutoff=asDate(row.lastCheckedAt);
      const [claimed]=await phase('CLAIM',()=>pool.execute<any>('UPDATE company_proactive_search_preferences SET last_checked_at=?,last_error_code=NULL WHERE company_id=? AND enabled=1 AND (last_checked_at IS NULL OR last_checked_at=?)',[sqlUtc(now),companyId,row.lastCheckedAt??null]));
      if(!claimed.affectedRows)continue;
      summary.companies++;
      try{const result=await evaluateCompany(companyId,cutoff);summary.evaluated+=result.evaluated;summary.created+=result.created;summary.emailsQueued+=result.emailsQueued;}
      catch(error){summary.failed++;const code=error instanceof ProactivePhaseError?error.code:'SEARCH_FAILED';summary.failurePhases[code]=(summary.failurePhases[code]??0)+1;await phase('RECOVERY',()=>pool.execute("UPDATE company_proactive_search_preferences SET last_checked_at=?,last_error_code=? WHERE company_id=?",[row.lastCheckedAt??null,code,companyId]));}
    }
  }finally{await releaseLock(connection,locked);}
  // Outbox delivery has its own atomic claim; SMTP must not hold the search lock.
  await phase('DELIVERY',()=>deliverOpportunityEmailDigests());
  return summary;
}

export async function listProactiveMatches(options:{filter?:'all'|'unread'|'matches'|'pending';limit:number}){
  const companyId=await resolveCurrentCompanyId();const clauses=['company_id=?','dismissed_at IS NULL'];
  if(options.filter==='unread'||options.filter==='pending')clauses.push('read_at IS NULL');
  const [rows]=await pool.query<any[]>(`SELECT id,listing_code code,listing_name listingName,match_level matchLevel,match_score matchScore,match_reasons matchReasons,read_at readAt,created_at createdAt FROM company_proactive_matches WHERE ${clauses.join(' AND ')} ORDER BY read_at IS NULL DESC,created_at DESC LIMIT ?`,[companyId,Math.max(1,Math.min(200,options.limit))]);
  return rows.map(row=>({id:-Number(row.id),opportunityId:0,type:'new_match',title:`Nueva coincidencia: ${row.listingName??row.code}`,message:jsonList(row.matchReasons).join(' '),dueAt:row.createdAt,readAt:row.readAt,createdAt:row.createdAt,code:row.code,listingName:row.listingName,matchLevel:row.matchLevel,matchScore:row.matchScore==null?null:Number(row.matchScore)}));
}

export async function proactiveMatchCounts(){
  const companyId=await resolveCurrentCompanyId();const [[row]]=await pool.query<any[]>('SELECT COUNT(*) total,SUM(read_at IS NULL) unread FROM company_proactive_matches WHERE company_id=? AND dismissed_at IS NULL',[companyId]);
  return {total:Number(row?.total??0),unread:Number(row?.unread??0)};
}
export async function setProactiveMatchRead(id:number){const companyId=await resolveCurrentCompanyId();const [result]=await pool.execute<any>('UPDATE company_proactive_matches SET read_at=COALESCE(read_at,UTC_TIMESTAMP()) WHERE id=? AND company_id=? AND dismissed_at IS NULL',[id,companyId]);return Number(result.affectedRows)>0;}
export async function dismissProactiveMatch(id:number){const companyId=await resolveCurrentCompanyId();const [result]=await pool.execute<any>('UPDATE company_proactive_matches SET dismissed_at=UTC_TIMESTAMP() WHERE id=? AND company_id=? AND dismissed_at IS NULL',[id,companyId]);return Number(result.affectedRows)>0;}
