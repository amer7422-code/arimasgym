import { BadRequestException, NotFoundException } from '@nestjs/common';
export type CapabilityScopeType='ORGANIZATION'|'BRANCH';
export type CapabilityEffectiveState='NOT_IMPLEMENTED'|'DISABLED'|'CONFIGURATION_REQUIRED'|'BLOCKED_BY_DEPENDENCY'|'ENABLED';
type Field={type:'boolean'}|{type:'integer';min:number;max:number}|{type:'enum';values:readonly string[]};
export interface CapabilityDefinition{key:string;title:string;description:string;schemaVersion:number;allowedScopes:readonly CapabilityScopeType[];implemented:boolean;dependencies:readonly string[];fields:Readonly<Record<string,Field>>;}
export const MEMBERSHIP_POLICY_CAPABILITIES:readonly CapabilityDefinition[]=[
{key:'approval.separation_of_duties',title:'Separation of duties',description:'Owner choice for separating policy creation and approval.',schemaVersion:1,allowedScopes:['ORGANIZATION','BRANCH'],implemented:false,dependencies:[],fields:{preventSelfApproval:{type:'boolean'}}},
{key:'approval.routing',title:'Approval routing',description:'Owner-selected approval route mode.',schemaVersion:1,allowedScopes:['ORGANIZATION','BRANCH'],implemented:false,dependencies:[],fields:{mode:{type:'enum',values:['SEQUENTIAL','PARALLEL']}}},
{key:'approval.quorum',title:'Approval quorum',description:'Required number of approvers.',schemaVersion:1,allowedScopes:['ORGANIZATION','BRANCH'],implemented:false,dependencies:[],fields:{requiredApproverCount:{type:'integer',min:1,max:20}}},
{key:'approval.delegation',title:'Approval delegation',description:'Maximum permitted delegation duration.',schemaVersion:1,allowedScopes:['ORGANIZATION','BRANCH'],implemented:false,dependencies:[],fields:{maxDurationHours:{type:'integer',min:1,max:720}}},
{key:'approval.escalation',title:'Approval escalation',description:'Escalation timing and maximum levels.',schemaVersion:1,allowedScopes:['ORGANIZATION','BRANCH'],implemented:false,dependencies:[],fields:{afterMinutes:{type:'integer',min:1,max:10080},maxLevels:{type:'integer',min:1,max:10}}},
{key:'scheduling.timezone',title:'Scheduling timezone source',description:'Explicit timezone source for future policy scheduling.',schemaVersion:1,allowedScopes:['ORGANIZATION','BRANCH'],implemented:false,dependencies:[],fields:{source:{type:'enum',values:['ORGANIZATION','BRANCH']}}},
{key:'scheduling.pause_resume',title:'Scheduling pause and resume',description:'Owner choices for pause and resume transitions.',schemaVersion:1,allowedScopes:['ORGANIZATION','BRANCH'],implemented:false,dependencies:[],fields:{allowPause:{type:'boolean'},allowResume:{type:'boolean'}}},
{key:'scheduling.overlap',title:'Schedule overlap handling',description:'Explicit strategy for conflicting policy schedules.',schemaVersion:1,allowedScopes:['ORGANIZATION','BRANCH'],implemented:false,dependencies:[],fields:{strategy:{type:'enum',values:['REJECT','MANUAL_RESOLUTION','PRIORITY']}}}
];
export function getCapability(key:string):CapabilityDefinition{const c=MEMBERSHIP_POLICY_CAPABILITIES.find(x=>x.key===key);if(!c)throw new NotFoundException('Unknown Membership Policy capability');return c;}
export function validateConfig(c:CapabilityDefinition,input:unknown):Record<string,boolean|number|string>{
if(!input||typeof input!=='object'||Array.isArray(input))throw new BadRequestException('config must be an object');
const v=input as Record<string,unknown>,keys=Object.keys(c.fields),extra=Object.keys(v).filter(k=>!keys.includes(k)),missing=keys.filter(k=>v[k]===undefined);
if(extra.length)throw new BadRequestException('Unsupported config fields: '+extra.join(', '));
if(missing.length)throw new BadRequestException('Missing config fields: '+missing.join(', '));
for(const[k,f]of Object.entries(c.fields)){const x=v[k];if(f.type==='boolean'&&typeof x!=='boolean')throw new BadRequestException(k+' must be boolean');if(f.type==='integer'&&(!Number.isInteger(x)||(x as number)<f.min||(x as number)>f.max))throw new BadRequestException(k+' must be an integer between '+f.min+' and '+f.max);if(f.type==='enum'&&(typeof x!=='string'||!f.values.includes(x)))throw new BadRequestException(k+' has an unsupported value');}
return Object.fromEntries(keys.map(k=>[k,v[k] as boolean|number|string]));
}