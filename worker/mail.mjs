import {formatNotification} from './notification.mjs';

// A new registration owns one row in approval_mail. Only a due row may be
// claimed, regardless of overlapping fetches, retries or cron invocations.
const delays=[300,900,3600,21600];
const knownErrors=new Set(['E_RECIPIENT_NOT_ALLOWED','E_RECIPIENT_PLAN_RESTRICTED','E_RECIPIENT_SUPPRESSED',
  'E_SENDER_NOT_VERIFIED','E_SENDER_DOMAIN_NOT_AVAILABLE','E_SENDER_DOMAIN_NOT_CONFIGURED',
  'E_EMAIL_SENDING_NOT_READY','E_RATE_LIMIT_EXCEEDED','E_VALIDATION_ERROR','E_ACCOUNT_SUSPENDED']);
function configured(env){
  return !!(env.MAILER?.send&&env.ALERT_FROM&&env.ALERT_TO&&
    /^https:\/\/[a-z0-9.-]+\/admin$/.test(env.ADMIN_URL));
}

export async function notifyNewDevice(env,id){
  if(!configured(env)||!Number.isSafeInteger(id)||id<1)return;
  const db=env.DB;
  // The claim's deadline also makes a job available again if a Worker stops.
  const row=await db.prepare(`
    UPDATE approval_mail SET due=unixepoch()+300, attempts=attempts+1
    WHERE device_id=? AND due<=unixepoch() RETURNING attempts
  `).bind(id).first();
  if(!row)return;
  const {attempts}=row;
  const device=await db.prepare(`
    SELECT code,name,platform,created FROM devices WHERE id=? AND status='pending'
  `).bind(id).first();
  if(device){
    try{
      // Only deployment configuration supplies addresses and the admin URL.
      const content=formatNotification(device,env.ADMIN_URL);
      await env.MAILER.send({from:env.ALERT_FROM,to:env.ALERT_TO,...content});
    }catch(error){
      // Never persist error messages, which may contain addresses or content.
      const reason=knownErrors.has(error?.code)?error.code:'SEND_FAILED';
      const delay=delays[attempts-1]??null;
      await db.prepare(`
        UPDATE approval_mail SET due=unixepoch()+?, last_error=?
        WHERE device_id=? AND attempts=?
      `).bind(delay,reason,id,attempts).run();
      return;
    }
  }
  // A decision cancels pending retries. Successful sends also leave no email
  // copy or address in the database. Replays cannot recreate this job.
  await db.prepare('DELETE FROM approval_mail WHERE device_id=? AND attempts=?').bind(id,attempts).run();
}

export async function retryMail(env){
  if(!configured(env))return;
  // Keep a scheduled invocation bounded, even with a large backlog.
  const {results}=await env.DB.prepare(
    'SELECT device_id FROM approval_mail WHERE due<=unixepoch() ORDER BY due,device_id LIMIT 8'
  ).all();
  for(const {device_id:id} of results)await notifyNewDevice(env,id);
}
