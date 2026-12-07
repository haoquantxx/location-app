const { randomUUID } = require('node:crypto');
const queue = require('./db/repositories/jobs');
const { handle } = require('./jobs/handlers/location');
const logger = require('./lib/logger');
const pause = milliseconds => new Promise(resolve => setTimeout(resolve,milliseconds));
const workerId = randomUUID();
let stopping = false;
process.on('SIGINT',()=>{stopping=true;});
process.on('SIGTERM',()=>{stopping=true;});

async function run() {
  logger.info('GeoTeleport worker started',{workerId});
  while(!stopping){
    try{
      const job=await queue.claim(workerId);
      if(!job){await pause(1000);continue;}
      try{await handle(job);await queue.complete(job.id,workerId);logger.info('Location job completed',{jobId:job.id,type:job.job_type});}
      catch(error){await queue.fail(job.id,workerId,error);logger.error('Location job attempt failed',{jobId:job.id,error:error.message});}
    }catch(error){logger.error('Worker queue poll failed',{error:error.message});await pause(3000);}
  }
  logger.info('GeoTeleport worker stopped',{workerId});
}
run();
