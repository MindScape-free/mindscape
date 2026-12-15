/** @jest-environment node */
jest.mock('server-only',()=>({}),{virtual:true});
jest.mock('@/lib/supabase-server',()=>({getSupabaseAdmin:jest.fn()}));
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { withLegacyQuota } from '@/lib/legacy-agent-quota';

const rpc=jest.fn();
const action=jest.fn(async()=>({usage:{promptTokens:12,completionTokens:5}}));
const previous=process.env.AGENT_LEGACY_QUOTA_ENABLED;

beforeEach(()=>{
  process.env.AGENT_LEGACY_QUOTA_ENABLED='true';
  jest.clearAllMocks();
  rpc.mockReset();
  (getSupabaseAdmin as jest.Mock).mockReturnValue({rpc});
});
afterAll(()=>{
  if(previous===undefined)delete process.env.AGENT_LEGACY_QUOTA_ENABLED;
  else process.env.AGENT_LEGACY_QUOTA_ENABLED=previous;
});
it('blocks execution before contacting a provider when quota is exhausted',async()=>{
  rpc.mockResolvedValueOnce({data:{error:'quota'},error:null});
  await expect(withLegacyQuota('user','quiz',100,action)).rejects.toMatchObject({status:429});
  expect(action).not.toHaveBeenCalled();
});
it('blocks unverified users and duplicate requests',async()=>{
  await expect(withLegacyQuota(undefined,'quiz',100,action)).rejects.toMatchObject({status:401});
  rpc.mockResolvedValueOnce({data:{duplicate:true},error:null});
  await expect(withLegacyQuota('user','quiz',100,action)).rejects.toMatchObject({status:409});
  expect(action).not.toHaveBeenCalled();
});
it('records measured usage only after provider completion',async()=>{
  rpc.mockResolvedValueOnce({data:{id:'execution'},error:null}).mockResolvedValueOnce({data:true,error:null});
  await withLegacyQuota('user','quiz',100,action,result=>result.usage,'request');
  expect(rpc).toHaveBeenNthCalledWith(1,'adk_begin',expect.objectContaining({p_user:'user',p_request:'request',p_reserve:100,p_agent:null}));
  expect(rpc).toHaveBeenNthCalledWith(2,'adk_finish',expect.objectContaining({p_execution:'execution',p_status:'complete',p_input:12,p_output:5}));
});
it('retains conservative usage for failed calls',async()=>{
  rpc.mockResolvedValueOnce({data:{id:'execution'},error:null}).mockResolvedValueOnce({data:true,error:null});
  await expect(withLegacyQuota('user','quiz',100,async()=>{throw new Error('provider failed');})).rejects.toThrow('provider failed');
  expect(rpc).toHaveBeenLastCalledWith('adk_finish',expect.objectContaining({p_status:'failed',p_input:null,p_output:null}));
});
it('preserves existing behavior before rollout',async()=>{
  delete process.env.AGENT_LEGACY_QUOTA_ENABLED;
  await withLegacyQuota(undefined,'quiz',100,action);
  expect(action).toHaveBeenCalledTimes(1);
  expect(rpc).not.toHaveBeenCalled();
});
