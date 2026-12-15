import 'server-only';
import { randomUUID } from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase-server';

export class LegacyQuotaError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message); this.name='LegacyQuotaError';
  }
}
type Usage = {promptTokens?:number;completionTokens?:number};

/**
 * Shared ADK/legacy quota ledger. The caller must supply a verified server-side
 * account ID, never a request-body ID. No content is written to this ledger.
 * Unknown provider usage keeps the conservative reservation rather than
 * inventing measured token counts.
 */
export async function withLegacyQuota<T>(
  userId:string | undefined, task:string, reserved:number, action:()=>Promise<T>,
  usage?:(result:T)=>Usage|undefined,
  requestId:string=randomUUID(),
):Promise<T> {
  if(process.env.AGENT_LEGACY_QUOTA_ENABLED!=='true')return action();
  if(!userId)throw new LegacyQuotaError(401,'Sign in to use AI generation.');
  if(!Number.isSafeInteger(reserved)||reserved<1||reserved>2_000_000_000)throw new LegacyQuotaError(413,'AI request exceeds the usage budget.');
  const db=getSupabaseAdmin();
  const {data,error}=await db.rpc('adk_begin',{
    p_user:userId,p_agent:null,p_request:requestId,p_session:requestId,p_target_type:'feature',
    p_target_id:task.slice(0,80),p_model:'legacy:'+task.slice(0,80),p_prompt:'',
    p_reserve:reserved,p_rpm:10,p_test:false,
  });
  if(error||!data)throw new LegacyQuotaError(503,'Usage verification unavailable. Try again.');
  if(data.duplicate)throw new LegacyQuotaError(409,'This AI request already exists.');
  if(data.error)throw new LegacyQuotaError(data.error==='no_plan'?402:data.error==='busy'?409:429,
    data.error==='no_plan'?'No active usage plan.':data.error==='busy'?'Another AI execution is running.':'AI usage limit reached.');
  const started=Date.now();
  let outcome='failed';
  let measured:Usage|undefined;
  try {
    const result=await action();
    measured=usage?.(result);
    outcome=result instanceof Response && !result.ok?'failed':'complete';
    return result;
  }finally{
    const valid=(value:number|undefined)=>typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=2147483647?value:null;
    const {data:saved,error:saveError}=await db.rpc('adk_finish',{
      p_user:userId,p_execution:data.id,p_status:outcome,p_content:'',
      p_input:valid(measured?.promptTokens),p_output:valid(measured?.completionTokens),
      p_duration:Math.min(Date.now()-started,2147483647),
    });
    if(saveError||saved!==true)throw new LegacyQuotaError(503,'AI usage could not be finalized.');
  }
}

export function estimateLegacyTokens(text:string, maxOutput=8192, imageCount=0):number {
  // Conservative accounting estimate, not an exact tokenizer or model-price quote.
  return Math.max(1,Buffer.byteLength(text,'utf8')+Math.max(8192,maxOutput)+imageCount*8192);
}
