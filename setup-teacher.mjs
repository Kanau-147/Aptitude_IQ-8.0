import {existsSync,readFileSync,appendFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {parse} from 'dotenv';
const file=new URL('./.env',import.meta.url);
const config=existsSync(file)?parse(readFileSync(file)):{};
if(config.TEACHER_VERIFICATION_CODE){
  console.log('A teacher code already exists in .env. No change made. Use a private value of at least 20 characters.');
}else{
  const code=randomBytes(24).toString('hex');
  appendFileSync(file,'\nTEACHER_VERIFICATION_CODE='+code+'\n',{mode:0o600});
  console.log('Private teacher verification code (saved in .env)\n'+code+'\nShare only with authorized teachers. Restart the server.');
}
